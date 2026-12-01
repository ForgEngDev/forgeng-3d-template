import type {TransitBlock} from "./urbanTransit.ts";
import {whiteCityName} from "./whiteCityNames.ts";
import {growDistrict,inDistrict,type DistrictFootprint} from "./districtFootprint.ts";
import type {World,V3,XZ,Earthwork,Road} from "./contracts.ts";
import type {TownModel} from "./townArchitecture.ts";
import type {TownSite} from "./townPlan.ts";
import {residentialCourt,streetFrontage} from "./urbanFrontage.ts";
import {peninsulaFrontagePlan} from "./peninsulaFrontage.ts";
import {metroCentre,terminalRailReserve} from "./metroZoning.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import type {PeninsulaBlock} from "./peninsulaPlan.ts";
import {Terrain,CORE_WEST,CORE_NORTH,CORE_SIZE,NORTH,SOUTH,WEST,EAST} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";
import {grade,random,seedOf,noise} from "./math.ts";
import {reserveWaterfront} from "./waterfront.ts";
import {cityWalkWidth,isCityStreet,type CivicBlock} from "./cityPavement.ts";
import {urbanBlocks,blockCenter} from "./urbanBlocks.ts";
import {onPeninsula,peninsulaStreetWidths} from "./peninsulaStreets.ts";
import {gradeCityStreets} from "./cityStreetGrade.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {islandRoad,type RoadNode} from "./islandRoads.ts";
import {oppositeBank,terraceProfile} from "./bayTerraces.ts";
import {addNorthernRoad} from "./northernRoad.ts";
import {planPublicGardens} from "./publicGardens.ts";

export interface Settlement extends DistrictFootprint {id:string;name:string;center:V3;focus:V3;yaw:number;halfWidth:number;halfDepth:number;count:number;gate:RoadNode;neighborhoods?:{id:string;name:string;focus:V3}[]}
export function perimeterJunctions(city:Settlement,roads:Road[]):RoadNode[]{
  const points=new Set(city.boundary?.flatMap(([x,z,bx,bz])=>[x+","+z,bx+","+bz]));
  const entrances=new Map<string,RoadNode>();
  for(const road of roads)if(road.id.startsWith(city.id+"-")){
    for(const [id,p] of [[road.from,road.points[0]],[road.to,road.points.at(-1)!]] as [string,V3][]){
      if(points.has(p[0]+","+p[2]))entrances.set(id,{id,point:p});
    }
  }
  return [...entrances.values()];
}
interface Location {x:number;z:number;h:number;yaw:number;gradient:XZ;score:number}
interface District {id:string;name:string;cols:number;rows:number;spacing:number;target:XZ}
const districts:District[]=[
  {id:"cape",name:whiteCityName,cols:14,rows:16,spacing:92,target:[5796,-156]},
  {id:"gardens",name:"Vrtno predgrađe",cols:4,rows:3,spacing:82,target:[0,0]},
  {id:"south",name:"Južna luka",cols:5,rows:4,spacing:78,target:[1240,2420]},
  {id:"east",name:"Istočni grad",cols:5,rows:5,spacing:80,target:[4932,1284]},
  {id:"bay",name:"Zaliv",cols:3,rows:3,spacing:74,target:[4560,2610]},
  {id:"north",name:"Severni breg",cols:3,rows:3,spacing:74,target:[790,-2070]},
];
function locations(t:Terrain,d:District,prior:Settlement[],clear:(x:number,z:number)=>number){
  const city=d.id==="cape",terraced=d.id.startsWith("terraces"),w=d.cols*d.spacing/2,l=d.rows*d.spacing/2,options:Location[]=[];
  const rear=d.id==="terraces-inland"||d.id==="terraces-saddle"||d.id==="terraces-works",stride=rear?112:144;
  const x0=rear?Math.max(WEST+500,d.target[0]-1792):CORE_WEST+500,x1=rear?Math.min(EAST-450,d.target[0]+1793):CORE_WEST+CORE_SIZE-450;
  const z0=rear?Math.max(NORTH+500,d.target[1]-1792):CORE_NORTH+500,z1=rear?Math.min(SOUTH-450,d.target[1]+1793):CORE_NORTH+CORE_SIZE-450;
  for(let z=z0;z<z1;z+=stride)for(let x=x0;x<x1;x+=stride){
    const target=Math.hypot(x-d.target[0],z-d.target[1]);
    if(target>(city?9000:rear?1840:terraced?1100:1550)||Math.hypot(x,z)<1200||prior.some(p=>Math.hypot(x-p.center[0],z-p.center[2])<(p.id.startsWith("terraces")?300:d.id==="gardens"?760:1000)))continue;
    const h=t.base(x,z);if(h<t.settings.water+3||h>(city?95:155))continue;
    let sea=0,ax=0,az=0;
    for(let i=0;i<8;i++){
      const a=Math.PI*i/4,dx=Math.cos(a),dz=Math.sin(a);
      for(const r of [360,620,930,1280])if(t.base(x+dx*r,z+dz*r)<t.settings.water){
        const weight=360/r;sea+=weight;ax+=dx*weight;az+=dz*weight;break;
      }
    }
    if((city||d.id==="terraces")&&sea<1.1)continue;
    const yaw=Math.hypot(ax,az)>.1?Math.atan2(ax,-az):.25,c=Math.cos(yaw),s=Math.sin(yaw);
    // Fit the grade from the dry centre. The block survey can then follow a narrowing shore.
    const core=city?100:65;
    const probe=(dx:number,dz:number)=>t.base(x+dx,z+dz);
    if(clear(x,z)<100 || t.landscape.wetAt(x,z)>.12)continue;
    const gx=(probe(core,0)-probe(-core,0))/(2*core),gz=(probe(0,core)-probe(0,-core))/(2*core);
    const slope=Math.hypot(gx,gz),scale=Math.min(1,.032/(slope||1));
    let usable=0,wet=0,relief=0;
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      const u=i*w/2,v=j*l/2,dx=c*u-s*v,dz=s*u+c*v,y=probe(dx,dz);
      if(y<t.settings.water+2){wet++;continue;}
      if(rear&&clear(x+dx,z+dz)<10)continue;
      const error=Math.abs(y-h-scale*(dx*gx+dz*gz));
      if(error<(rear?30:16)){usable++;relief+=error;}
    }
    if(usable<(city?12:terraced?8:10))continue;
    options.push({x,z,h,yaw,gradient:[gx*scale,gz*scale],
      score:relief/usable+target*(city?.005:rear?.011:.032)+slope*45-(rear?0:city?13:2)*sea-(city?2:0)*Math.min(7,wet)-(rear?usable*1.1:0)});
  }
  // Start at the established harbour when it is buildable on this island.
  const shoreDistance=(p:Location)=>Math.hypot(p.x-d.target[0],p.z-d.target[1]);
  const established=city||d.id==="gardens"||d.id==="east";
  return options.sort((a,b)=>(established?shoreDistance(a)-shoreDistance(b):0)||a.score-b.score);
}

function layout(d:District,s:Location,models:TownModel[],seed:number,t:Terrain,clear:(x:number,z:number)=>boolean,allowCrossing=true,metro?:XZ){
  const {cols,rows,spacing}=d,capital=d.id==="cape",terraced=d.id.startsWith("terraces"),urban=isCityStreet(d.id+"-");
  const rng=random(seed),c=Math.cos(s.yaw),sn=Math.sin(s.yaw);
  const profile=terraced?terraceProfile(s.x,s.z,s.yaw,spacing,cols,rows,t):undefined;
  const surveyElevation=(x:number,z:number)=>profile?profile((x-s.x)*c+(z-s.z)*sn,(z-s.z)*c-(x-s.x)*sn):
    s.h+s.gradient[0]*(x-s.x)+s.gradient[1]*(z-s.z);
  const at=(u:number,v:number):V3=>{
    const dx=c*u-sn*v,dz=sn*u+c*v;
    return [s.x+dx,profile?profile(u,v):s.h+s.gradient[0]*dx+s.gradient[1]*dz,s.z+dz];
  };
  const shape=growDistrict(cols,rows,spacing,capital,at,t,clear,terraced?.46:undefined);
  if(!shape)return;
  const corridor=capital?shape.runs.filter(r=>r.row!==2&&r.row!==3&&r.last-r.first>=3)
    .sort((a,b)=>b.last-b.first-(a.last-a.first)||Math.abs(a.row-4)-Math.abs(b.row-4))[0]:undefined;
  const network=urbanBlocks(d.id,cols,rows,spacing,shape.blocks,shape.gate,seed,at,t,clear,corridor);
  const peninsulaWidths=onPeninsula(d.id)?peninsulaStreetWidths(d.id,network.blocks,network.gate,corridor,t):undefined;
  const roads:Road[]=[],sites:TownSite[]=[],walks:V3[][]=[],plazas:XZ[][]=[],gardens:XZ[][]=[],trees:XZ[]=[];
  const civicBlocks:CivicBlock[]=[];
  const markings:XZ[][]=[],furniture:BuildingPart[]=[],foundations:Earthwork[]=[];
  const middle=Math.floor(cols/2),cross=Math.floor(rows*.44),streetByNodes=new Map<string,Road>();
  const wards=network.blocks.map(block=>{
    const {corners}=block,center=blockCenter(corners);
    const streets=corners.map((a,k)=>{
      const b=corners[(k+1)%corners.length],key=[a.id,b.id].sort().join("_");
      let road=streetByNodes.get(key);if(road)return road;
      const avenue=a.id.startsWith(d.id+"-"+middle+"-") && b.id.startsWith(d.id+"-"+middle+"-");
      const collector=a.id.endsWith("-"+cross) && b.id.endsWith("-"+cross);
      const secondary=urban && (a.i===b.i && (a.i-middle)%4===0 || a.j===b.j && (a.j-cross)%4===0);
      const width=peninsulaWidths?(peninsulaWidths.get(key)??7.0):urban?(avenue?19.2:collector?17.6:secondary?(a.i===b.i?12.4:10.4):7.0):
        avenue?14:collector?10.8:d.id==="gardens"?5.2:6.3;
      const mainStreet=peninsulaWidths?width>=10:avenue||collector||secondary;
      road={id:key+(mainStreet?"-avenue":""),from:a.id,to:b.id,points:[a.point,b.point],width,maxGrade:grade(a.point,b.point)};
      roads.push(road);streetByNodes.set(key,road);
      if(mainStreet){
        const dx=b.point[0]-a.point[0],dz=b.point[2]-a.point[2],len=Math.hypot(dx,dz);
        const pos=(u:number,v:number):XZ=>[a.point[0]+(u*dx-v*dz)/len,a.point[2]+(u*dz+v*dx)/len];
        const stripe=(u:number,v:number,du:number,dv:number)=>markings.push([pos(u,v),pos(u+du,v),pos(u+du,v+dv),pos(u,v+dv)]);
        if(!urban)for(let u=16;u<len-14;u+=12)stripe(u,-.08,3,.16);
        if(!urban)for(const u of [8,len-10])for(let v=-width/2+1;v<width/2-1;v+=1.2)stripe(u,v,2,.50);
        for(let u=17;u<len-10;u+=19)for(const side of [-1,1])trees.push(pos(u,side*(width/2+1.7)));
      }
      return road;
    });
    return {...block,center,streets,polygon:corners.map(({point:p}):XZ=>[p[0],p[2]])};
  });
  const formations=urban?gradeCityStreets(roads,(x,z)=>t.base(x,z),t.settings.maxRoadGrade):[];
  const streetGround=urban?new Terrain(t.settings,formations,t.originalSurvey).enableCache():undefined;
  const elevation=streetGround?(x:number,z:number)=>streetGround.height(x,z):surveyElevation;
  const rightOfWay=wards.filter(b=>corridor && b.j===corridor.row && b.i>=corridor.first && b.i<=corridor.last).sort((a,b)=>a.i-b.i);
  const reserved=new Set(rightOfWay);
  const terminal=rightOfWay.at(-1),railReserve=terminal?terminalRailReserve(terminal):undefined;
  function protectInterchange(frontage:ReturnType<typeof streetFrontage>){
    if(railReserve)frontage.reserve(railReserve);
    return frontage;
  }
  const stationBlock=rightOfWay[Math.floor(rightOfWay.length/2)];
  const landmarkWard=wards.find(b=>b.landmark);
  const civicTarget=landmarkWard?.center ?? [s.x,s.z];
  const square=wards.filter(b=>!reserved.has(b)&&!b.landmark&&b.area===1).sort((a,b)=>
    Math.hypot(a.center[0]-civicTarget[0],a.center[1]-civicTarget[1])-Math.hypot(b.center[0]-civicTarget[0],b.center[1]-civicTarget[1]))[0];
  const streetClearance=corridorDistance(roads,4);
  const naturalGround=urban?(x:number,z:number)=>t.base(x,z):undefined;
  const centre=capital?landmarkWard?.center:metro;
  const peninsulaPlan=peninsulaFrontagePlan(d.id,wards,stationBlock,square,models,centre);
  const civicSites=new Map<typeof wards[number],{model:number;edge:number;along:number;point?:XZ}>();
  const institutions=capital?["university","assembly"]:d.id==="terraces"?["university"]:d.id==="east"?["theater"]:[];
  const publicEntryGrade=peninsulaPlan ? .05 : .15;
  for(const family of institutions){
    const publicModel=models.findIndex(m=>m.family===family);
    if(publicModel<0)continue;
    // Reserve public land after surveying the complete building and an
    // accessible door-to-sidewalk connection. On the peninsula the parcel
    // must also be within walking distance of the station or civic square.
    const fromSquare=(w:typeof wards[number])=>Math.hypot(w.center[0]-civicTarget[0],w.center[1]-civicTarget[1]);
    const candidates=wards.filter(w=>w!==square && !w.landmark && !reserved.has(w)&&!civicSites.has(w) &&
      (!peninsulaPlan || peninsulaPlan.institutionWalk(w)<=600)).sort((a,b)=>
      (capital&&family==="assembly"?Number(!!peninsulaPlan?.towerParcel(a))-Number(!!peninsulaPlan?.towerParcel(b)):0) ||
      (capital?fromSquare(a)-fromSquare(b):peninsulaPlan?peninsulaPlan.institutionWalk(a)-peninsulaPlan.institutionWalk(b):0) ||
      b.area-a.area || Math.hypot(a.center[0]-s.x,a.center[1]-s.z)-Math.hypot(b.center[0]-s.x,b.center[1]-s.z));
    search:for(const w of candidates){
      const trial=protectInterchange(streetFrontage(d.id,true,false,w.corners,w.streets,models,elevation,
        {sites:[],walks:[],foundations:[]},streetClearance,naturalGround,publicEntryGrade));
      for(let k=0;k<w.streets.length;k++)for(const [along,point] of [[.5,w.center],[.5,undefined],[.3,undefined],[.7,undefined]] as const){
        if(trial.place(publicModel,k,along,4,point)){
          civicSites.set(w,{model:publicModel,edge:k,along,point});break search;
        }
      }
    }
  }
  // Put marine trades on lower ground with a collector for deliveries.
  const employment=new Set(d.id==="terraces"||d.id==="terraces-works"?wards.filter(w=>w!==square&&!civicSites.has(w)&&w.streets.some(r=>r.width>=10))
    .sort((a,b)=>elevation(...a.center)-elevation(...b.center)).slice(0,Math.max(3,Math.round(wards.length*(d.id==="terraces-works"?.49:.17)))):[]);
  const publicPlans=urban?planPublicGardens(d.id,wards,square,new Set([...reserved,...civicSites.keys()]),elevation,allowCrossing):undefined;
  const zoning:PeninsulaBlock[]=peninsulaPlan?wards.map(w=>({district:d.id,polygon:w.polygon,
    use:reserved.has(w)?"station":w===square||civicSites.has(w)?"civic":w.landmark?"business":publicPlans?.blocks.has(w)?"park":peninsulaPlan.zone(w)})):[];
  for(const ward of wards){
    if(reserved.has(ward))continue;
    const {center,corners,streets,polygon}=ward;
    const inset=(fraction:number):XZ[]=>polygon.map(([x,z])=>[center[0]+(x-center[0])*fraction,center[1]+(z-center[1])*fraction]);
    if(publicPlans?.blocks.has(ward))continue;
    if(ward===square){
      if(!urban)plazas.push(inset(.77));
      const beds:XZ[][]=[];
      const outer=inset(.56),inner=inset(.37);
      for(let k=0;k<corners.length;k+=2){
        const n=(k+1)%corners.length;
        const bed=[outer[k],outer[n],inner[n],inner[k]];
        beds.push(bed);gardens.push(bed);
        const dx=outer[n][0]-outer[k][0],dz=outer[n][1]-outer[k][1],yaw=Math.atan2(dz,dx);
        for(const f of [.20,.50,.80]){
          const x=outer[k][0]+dx*f,z=outer[k][1]+dz*f;
          trees.push([x,z]);
          const bx=x*.75+center[0]*.25,bz=z*.75+center[1]*.25;
          furniture.push({id:d.id+"-square-seat-"+k+"-"+f,kind:"paving",variant:0,
            center:[bx,elevation(bx,bz)+.24,bz],size:[2.8,.48,.62],yaw,tint:"#b3aa98"});
        }
      }
      if(urban)civicBlocks.push({corners:polygon,roads:streets.map(r=>r.id),beds});
      continue;
    }

    const publicSite=civicSites.get(ward);
    if(publicSite){
      const entry=protectInterchange(streetFrontage(d.id,true,false,corners,streets,models,elevation,
        {sites,walks,foundations},streetClearance,naturalGround,publicEntryGrade));
      if(entry.place(publicSite.model,publicSite.edge,publicSite.along,4,publicSite.point)){
        if(peninsulaPlan)civicBlocks.push({corners:polygon,roads:streets.map(r=>r.id),beds:[]});
        continue;
      }
    }
    if(peninsulaPlan&&!ward.landmark){
      const use=peninsulaPlan.zone(ward);
      const frontage=protectInterchange(streetFrontage(d.id,true,use==="garden",corners,streets,models,elevation,{sites,walks,foundations},streetClearance,naturalGround,.05));
      peninsulaPlan.build(ward,frontage);
      if(!frontage.occupied.length){gardens.push(inset(.68));trees.push(center);}
      else if(use!=="garden")residentialCourt(center,corners,streets,frontage.occupied,gardens,plazas,trees);
      continue;
    }
    const radial=Math.hypot(center[0]-civicTarget[0],center[1]-civicTarget[1]);
    const onBoulevard=streets.some(r=>r.width>=17);
    const collectorBlock=streets.some(r=>r.width>=10);
    const centrality=Math.hypot((ward.i-middle)*.86,(ward.j-cross)*.85);
    const suburb=urban?!onBoulevard && centrality>(capital?8.2:6.5)+(collectorBlock?2:0):d.id==="gardens"||radial>spacing*2.2;
    const downtown=urban&&(radial<spacing*(terraced?2.1:3.8)||onBoulevard&&radial<spacing*(terraced?3.8:5.8));
    const frontageOrder=streets.map((r,k)=>({k,rank:r.width+rng()*3})).sort((a,b)=>b.rank-a.rank);
    const contiguous=urban&&!suburb || d.id==="east";
    const target=ward.landmark?1:(urban?(suburb?4:onBoulevard?8:6):suburb?3:contiguous?5:4)*ward.area;
    const {occupied,place}=protectInterchange(streetFrontage(d.id,urban,suburb,corners,streets,models,elevation,{sites,walks,foundations},streetClearance,
      naturalGround));
    if(ward.landmark){
      let found=false;
      for(const {k} of frontageOrder){
        const p=corners[k].point,q=corners[(k+1)%corners.length].point;
        for(const blend of [0,.07,.14]){
          const corner:XZ=[center[0]+((p[0]+q[0])/2-center[0])*blend,center[1]+((p[2]+q[2])/2-center[1])*blend];
          if(place(13,k,.5,5,corner)){found=true;break;}
        }
        if(found)break;
      }
      // A wider boulevard can make the usable part of an asymmetric square
      // sit several metres off its centroid. Survey the interior in both axes.
      if(!found)for(const {k} of frontageOrder){
        for(const du of [-6,0,6,-12,12])for(const dv of [-6,0,6,-12,12]){
          if(!found)found=place(13,k,.5,5,[center[0]+du*c-dv*sn,center[1]+du*sn+dv*c]);
        }
        if(found)break;
      }
      // On a rugged headland a compact tower can fit the civic square while
      // the large three-wing foundation would demand a deep cut.
      if(!found)for(const {k} of frontageOrder){
        if(place(5,k,.5,5,center)||place(6,k,.5,5,center)){found=true;break;}
      }
      if(!found){gardens.push(inset(.7));trees.push(center);continue;}
      if(capital)civicBlocks.push({corners:polygon,roads:streets.map(r=>r.id),beds:[]});
      else plazas.push(inset(.87));
      continue;
    }
    if(urban){
      const character=noise(ward.i*.35,ward.j*.35,seed);
      const perimeter=frontageOrder.map(({k})=>{
        const a=corners[k].point,b=corners[(k+1)%corners.length].point,len=Math.hypot(a[0]-b[0],a[2]-b[2]);
        const tower=downtown && (streets[k].width>=17 || capital&&radial<spacing*2.1) && character>.06;
        const pool=employment.has(ward)?[14,14,4,14]:suburb?[9,10,2,10]:tower?(capital?[5,6,3,7,11,4,12]:[6,3,7,4,1]):
          onBoulevard&&character>.0?[3,0,4,1,7]:collectorBlock||character<.12?[0,1,2,1,4]:[2,1,2,9,0];
        const cornerWidth=streets[(k+streets.length-1)%streets.length].width;
        return {k,len,pool,station:cornerWidth/2+cityWalkWidth(streets[k])+2+rng()*3};
      });
      // Subdivide the actual frontage in metres. Successive buildings share
      // a street alignment, with alleys into the courtyard between entries.
      for(let pass=0;pass<12&&occupied.length<target;pass++)for(const edge of perimeter){
        if(edge.station>=edge.len-8||occupied.length>=target)continue;
        const offset=suburb?4.6+rng()*2.6:cityWalkWidth(streets[edge.k])+1.2;
        const sample=Math.floor(rng()*edge.pool.length);
        let placed=false;
        for(let attempt=0;attempt<Math.min(3,edge.pool.length);attempt++){
          const id=edge.pool[(sample+attempt)%edge.pool.length],m=models[id];
          const frontage=Math.abs(m.exit[1])*m.width+Math.abs(m.exit[0])*m.depth;
          if(place(id,edge.k,(edge.station+frontage/2)/edge.len,offset)){
            edge.station+=frontage+(suburb?5.4:2.8)+rng()*(suburb?4:1.4);placed=true;break;
          }
        }
        if(!placed)edge.station+=6;
      }
      // In walking distance of the central station and on the northern civic
      // boulevard, fit smaller apartment frontages into gaps in longer blocks.
      const stationDistrict=stationBlock && Math.hypot(center[0]-stationBlock.center[0],center[1]-stationBlock.center[1])<310;
      if(!suburb && !employment.has(ward) && (stationDistrict || d.id==="terraces" && onBoulevard && radial<310)){
        for(const {k,len} of perimeter){
          for(let station=17;station<len-12 && occupied.length<target+2*ward.area;station+=13){
            const setback=cityWalkWidth(streets[k])+1.2;
            if(!place(1,k,station/len,setback))place(2,k,station/len,setback);
          }
        }
      }
    }else for(const {k} of frontageOrder){
      const mix=rng(),pool=employment.has(ward)?[14,14,4,14]:suburb?[9,10,10,2]:downtown&&mix>.48?(terraced?[3,6,4,7]:[5,6,11,12,3,7]):
        mix<.35?[0,1,2,1]:mix>.72?[3,4,7]:[2,4,7,1];
      const fractions=contiguous?[.26,.55,.80,.41,.68]:[.27,.72,.48];
      const shift=(rng()-.5)*.09;
      for(const fraction of fractions){
        if(occupied.length>=target)break;
        const offset=suburb?4.8+rng()*5:2.6+rng()*1.7;
        const sample=Math.floor(rng()*pool.length);
        for(let attempt=0;attempt<Math.min(pool.length,3);attempt++){
          if(place(pool[(sample+attempt)%pool.length],k,fraction+shift,offset))break;
        }
      }
      if(occupied.length>=target)break;
    }
    if(occupied.length===0){gardens.push(inset(.68));trees.push(center);}
    else if(urban&&!suburb&&!employment.has(ward))residentialCourt(center,corners,streets,occupied,gardens,plazas,trees);
  }
  if(publicPlans){gardens.push(...publicPlans.beds);trees.push(...publicPlans.trees);furniture.push(...publicPlans.furniture);civicBlocks.push(...publicPlans.civic);}
  // Only streets with a single built frontage delimit the settlement.
  const frontageCounts=new Map<Road,number>();
  for(const ward of wards)for(const r of ward.streets)frontageCounts.set(r,(frontageCounts.get(r)??0)+1);
  const outerRoads=roads.filter(r=>frontageCounts.get(r)===1);
  const waterfrontReserves:XZ[][]=[];
  if(urban)reserveWaterfront(outerRoads,roads,t,waterfrontReserves,trees);
  const boundary=outerRoads.map((r):[number,number,number,number]=>{
    const [a,b]=r.points;return [a[0],a[2],b[0],b[2]];
  });
  const focal=square?.center??civicTarget;
  const halfWidth=Math.max(...shape.blocks.map(b=>Math.max(Math.abs(b.i-cols/2),Math.abs(b.i+1-cols/2))*spacing));
  const halfDepth=Math.max(...shape.blocks.map(b=>Math.max(Math.abs(b.j-rows/2),Math.abs(b.j+1-rows/2))*spacing));
  const city:Settlement={id:d.id,name:d.name,center:[s.x,elevation(s.x,s.z),s.z],focus:[focal[0],elevation(focal[0],focal[1]),focal[1]],yaw:s.yaw,
    cols,rows,spacing,runs:shape.runs,boundary,halfWidth,halfDepth,count:sites.length,gate:network.gate};
  const terraces:Earthwork[]=urban?formations:shape.runs.map(({first,last,row})=>{
    const p=at(((first+last+1)/2-cols/2)*spacing,(row+.5-rows/2)*spacing);
    return {id:"terrace-"+d.id+"-"+row+"-"+first,kind:"pad",points:[p],
      halfWidth:(last-first+1)*spacing/2+8,halfDepth:spacing/2+8,gradient:s.gradient,yaw:-s.yaw,blend:14,operation:"cut-fill"};
  });
  // Curves on the outer frontage sometimes extend beyond the row terrace.
  // Carry the graded cross-section around each bend including its sidewalk.
  if(!urban)for(const road of outerRoads){
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2];
    terraces.push({id:road.id+"-verge",kind:"pad",points:[[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]],
      halfWidth:Math.hypot(dx,dz)/2+9,halfDepth:road.width/2+8,yaw:-Math.atan2(dz,dx),
      gradient:s.gradient,blend:12,operation:"cut-fill"});
  }
  const gradingBlocks=urban&&!peninsulaPlan?wards.filter(w=>!reserved.has(w)&&w!==square&&!publicPlans?.blocks.has(w)).map(w=>w.polygon):[];
  return {city,rightOfWay,sites,roads,walks,plazas,gardens,trees,markings,terraces,foundations,furniture,civicBlocks,zoning,gradingBlocks,waterfrontReserves};
}

export function populateIsland(world:World,oppositeCoast=false){
  const region=world.region!,settlements:Settlement[]=oppositeCoast?region.settlements!:[];
  const waterfrontReserves:XZ[][]=[];
  let transitBlocks:TransitBlock[]=[];
  const terrain=new Terrain(world.settings,world.earthworks,!oppositeCoast).enableCache();
  const heritage=corridorDistance([...region.trails.map(points=>({points,width:3})),
    ...region.rocks.map(r=>({points:[r.origin,r.origin],width:2*r.length}))],76);
  const existingRoad=corridorDistance(world.roads,50);
  const approaches=world.roads.filter(r=>r.id.startsWith('approach') && Math.abs(r.points.at(-1)![2])>220)
    .map(r=>({id:r.to,point:r.points.at(-1)!}));
  const starts:RoadNode[]=[...approaches];
  for(const r of region.roads.filter(r=>r.id!=="regional-link"))
    for(const [id,p] of [[r.from,r.points[0]],[r.to,r.points.at(-1)!]] as [string,V3][]){
      if(!starts.some(n=>n.id===id)&&(id.startsWith("town-0-")||id.startsWith("town-3-")||id.endsWith("-0")||id.endsWith("-3")))starts.push({id,point:p});
    }
  const oldSites=region.sites.slice();
  let templates=districts;
  if(oppositeCoast){
    const capital=settlements.find(s=>s.id==="cape");
    const bank=capital&&oppositeBank(region.roads,capital.center,terrain);
    if(!bank){world.warnings.push("Nema suprotnog mostobrana za Grad na terasama.");return {settlements,transitBlocks,waterfrontReserves};}
    const dx=bank[0]-capital!.center[0],dz=bank[1]-capital!.center[2],len=Math.hypot(dx,dz);
    const ux=dx/len,uz=dz/len;
    // Follow the bank in the direction with more dry hinterland.
    const sides=[-1,1].map(sign=>{
      let dry=0;
      for(const along of [450,800,1150])for(const back of [150,440,700]){
        const px=bank[0]+back*ux-sign*along*uz,pz=bank[1]+back*uz+sign*along*ux;
        const h=terrain.base(px,pz);
        if(h>terrain.settings.water+4 && h<terrain.settings.water+160)dry++;
      }
      return {sign,dry};
    }).sort((a,b)=>b.dry-a.dry);
    const alongX=-uz*sides[0].sign,alongZ=ux*sides[0].sign;
    const rear=(along:number,back:number):XZ=>[bank[0]+along*alongX+back*ux,bank[1]+along*alongZ+back*uz];
    templates=[{id:"terraces",name:"Grad na terasama",cols:14,rows:15,spacing:82,target:bank},
      {id:"terraces-heights",name:"Gornji kvart",cols:10,rows:11,spacing:84,target:rear(470,460)},
      {id:"terraces-inland",name:"Severna kapija",cols:13,rows:15,spacing:88,target:rear(1150,470)},
      {id:"terraces-saddle",name:"Naselje uz regionalni put",cols:11,rows:12,spacing:86,target:bank},
      {id:"terraces-works",name:"Severna kapija · privredni kvart",cols:12,rows:14,spacing:88,target:bank}];
  }
  for(const template of templates){
    const cape=settlements.find(p=>p.id==="cape");
    const upper=oppositeCoast&&template.id!=="terraces",port=settlements.find(p=>p.id==="terraces");
    if(upper&&!port)continue;
    const rear=template.id==="terraces-inland";
    const saddle=template.id==="terraces-saddle";
    const works=template.id==="terraces-works";
    if(saddle){
      const heights=settlements.find(c=>c.id==="terraces-heights"),inland=settlements.find(c=>c.id==="terraces-inland");
      if(!heights||!inland)continue;
      // Grow the upper residential streets along the road between the two
      // established centres. The hilltop and arterial rights-of-way stay open.
      const midpoint:XZ=[(heights.center[0]+inland.center[0])/2,(heights.center[2]+inland.center[2])/2];
      const corridor=region.roads.filter(r=>r.id.startsWith("island-link-northern-shore")).flatMap(r=>r.points);
      const station=corridor.reduce<V3|undefined>((nearest,p)=>!nearest||Math.hypot(p[0]-midpoint[0],p[2]-midpoint[1])<
        Math.hypot(nearest[0]-midpoint[0],nearest[2]-midpoint[1])?p:nearest,undefined);
      if(!station)continue;
      template.target=[station[0],station[2]];
    }
    if(works){
      const inland=settlements.find(c=>c.id==="terraces-inland");if(!inland)continue;
      const corridor=region.roads.filter(r=>r.id.startsWith("island-link-northern-shore")).flatMap(r=>r.points);
      const landward=inland.focus[2]-1450;
      const station=corridor.filter(p=>p[2]<inland.focus[2]-800).sort((a,b)=>Math.abs(a[2]-landward)-Math.abs(b[2]-landward))[0];
      if(!station)continue;
      template.target=[station[0],station[2]];
    }
    if(rear){
      const cities=settlements.filter(s=>s.id.startsWith("terraces"));
      addNorthernRoad(world,cities.flatMap(city=>perimeterJunctions(city,region.roads)));
      const trunk=region.roads.find(r=>r.to==="northern-shore");
      if(trunk){
        // Start the rear district at the first broad reach beyond the old watershed.
        const station=trunk.points.find(([x,,z])=>z<CORE_NORTH-250&&
          [-180,180].some(dx=>terrain.base(x+dx,z)>terrain.settings.water+5 && terrain.gridNormal(x+dx,z)[1]>.985));
        if(station)template.target=[station[0],station[2]];
      }
    }
    if(template.id==="gardens"&&!cape)continue;
    const district=template.id==="gardens"&&cape?{...template,target:[
      cape.center[0]+740*Math.cos(cape.yaw)-1150*Math.sin(cape.yaw),
      cape.center[2]+740*Math.sin(cape.yaw)+1150*Math.cos(cape.yaw)] as XZ}:template;
    const highways=region.roads.filter(r=>r.id.startsWith("island-link-")||oppositeCoast&&(r.motorway||r.id.startsWith("ring-ramp")));
    // Land reserved by an earlier interurban corridor stays outside the blocks.
    function* candidates(){
      const sizes=district.id==="cape"?[district,{...district,cols:11,rows:13},{...district,cols:9,rows:10},{...district,cols:7,rows:9,spacing:86}]:
        upper?[district,{...district,cols:9,rows:10},{...district,cols:7,rows:8},{...district,cols:6,rows:6},...(saddle||works?[{...district,cols:5,rows:5}]:[])]:
        oppositeCoast?[district,{...district,cols:11,rows:12},{...district,cols:8,rows:9},{...district,cols:6,rows:7}]:[district];
      for(const size of sizes){
        const usable=(x:number,z:number)=>buildable(x,z)?Infinity:0;
        const options=locations(terrain,size,settlements,rear||saddle||works?usable:heritage)
          .filter(p=>!works||Math.abs(p.z-template.target[1])<730).slice(0,size.id==="cape"?120:saddle||works?85:45);
        for(const site of options)yield {size,site};
      }
    }
    const linkDistance=corridorDistance(highways,45);
    const buildable=(x:number,z:number)=>!lakeReserveAt(region.peninsulaLake,x,z) && heritage(x,z)>42 && existingRoad(x,z)>40 && linkDistance(x,z)>37 &&
      !settlements.some(p=>inDistrict(p,x,z,55)) && Math.hypot(x-region.center[0],z-region.center[2])>275;
    const branches=new Map<string,{road:Road;index:number}>();
    const origins:RoadNode[]=oppositeCoast?[]:starts.slice();
    if(upper)for(const city of settlements.filter(s=>s.id.startsWith("terraces")))origins.push(...perimeterJunctions(city,region.roads));
    for(const road of highways)for(let i=9;i<road.points.length-9;i+=10){
      if(oppositeCoast&&(!(road.motorway||rear&&road.to==="northern-shore"||(saddle||works)&&road.id.startsWith("island-link-northern-shore"))||Math.hypot(road.points[i][0]-district.target[0],road.points[i][2]-district.target[1])>1900))continue;
      if(road.bridges?.some(([a,b])=>i>a-4&&i<b+4)||road.tunnels?.some(([a,b])=>i>a-4&&i<b+4))continue;
      const id=road.id+"-junction-"+i;
      branches.set(id,{road,index:i});origins.push({id,point:road.points[i]});
    }
    for(const {size,site:s} of candidates()){
      const allowCrossing=district.id==="cape"||!(region.civicBlocks??[]).some(b=>b.publicView?.district.startsWith("terraces") && b.publicView.kind==="passage");
      const plan=layout(size,s,region.models,seedOf(world.settings.seed,district.id),terrain,buildable,allowCrossing,metroCentre(region));
      if(!plan)continue;
      const t=new Terrain(world.settings,[...world.earthworks,...plan.terraces],!oppositeCoast).enableCache();
      const cities=[...settlements,plan.city];
      const clear=(x:number,z:number)=>{
        if(oppositeCoast&&linkDistance(x,z)<6&&!available.some(n=>Math.hypot(n.point[0]-x,n.point[2]-z)<27))return false;
        if(existingRoad(x,z)<32 && !approaches.some(p=>Math.hypot(x-p.point[0],z-p.point[2])<54))return false;
        if(heritage(x,z)<36||Math.abs(x)<148&&Math.abs(z)<155)return false;
        if(Math.abs(x-region.center[0])<200&&Math.abs(z-region.center[2])<175&&
          oldSites.some(site=>Math.hypot(x-site.origin[0],z-site.origin[2])<26))return false;
        for(const p of cities){
          if(inDistrict(p,x,z,10)&&
            Math.hypot(x-p.gate.point[0],z-p.gate.point[2])>24 &&
            !(upper&&p.id.startsWith("terraces")&&available.some(n=>Math.hypot(n.point[0]-x,n.point[2]-z)<17)))return false;
        }
        return true;
      };
      const sortStarts=(a:RoadNode,b:RoadNode)=>Math.hypot(a.point[0]-s.x,a.point[2]-s.z)-Math.hypot(b.point[0]-s.x,b.point[2]-s.z);
      const dryOrigins=oppositeCoast?origins.filter(p=>!inDistrict(plan.city,p.point[0],p.point[2],15)).sort(sortStarts):origins;
      const available=oppositeCoast?[...dryOrigins.filter(n=>branches.has(n.id)).slice(0,12),...dryOrigins.filter(n=>!branches.has(n.id)).slice(0,12)]:origins;
      if(!available.length)continue;
      const linkId="island-link-"+district.id;
      let link=islandRoad(linkId,available,plan.city.gate,t,clear);
      if(!link && Math.hypot(s.x-district.target[0],s.z-district.target[1])<150){
        // A new street grade can change which side is accessible. Try another
        // existing perimeter junction before moving an established settlement.
        const accessCost=(n:RoadNode)=>Math.min(...available.map(({point:p})=>Math.hypot(p[0]-n.point[0],p[2]-n.point[2])));
        const gates=perimeterJunctions(plan.city,plan.roads).filter(g=>g.id!==plan.city.gate.id)
          .map(g=>({g,cost:accessCost(g)})).sort((a,b)=>a.cost-b.cost);
        for(const {g} of gates){
          plan.city.gate=g;
          link=islandRoad(linkId,available,g,t,clear);
          if(link)break;
        }
      }
      if(!link)continue;
      const branch=branches.get(link.from);
      if(branch){
        const r=branch.road,i=branch.index,spans=r.bridges??[],at=region.roads.indexOf(r);
        region.roads.splice(at,1,{...r,to:link.from,points:r.points.slice(0,i+1),bridges:spans.filter(([,b])=>b<=i),tunnels:r.tunnels?.filter(([,b])=>b<=i)},
          {...r,id:r.id+"-b"+i,from:link.from,points:r.points.slice(i),bridges:spans.filter(([a])=>a>=i).map(([a,b])=>[a-i,b-i]),tunnels:r.tunnels?.filter(([a])=>a>=i).map(([a,b])=>[a-i,b-i])});
        starts.push({id:link.from,point:r.points[i]});
      }
      region.roads.push(...plan.roads,link);region.sites.push(...plan.sites);region.walks.push(...plan.walks);
      if(plan.zoning.length)(region.peninsulaBlocks??=[]).push(...plan.zoning);
      if(plan.gradingBlocks.length)(region.gradingBlocks??=[]).push(...plan.gradingBlocks);
      if(plan.rightOfWay.length)transitBlocks=plan.rightOfWay;
      if(plan.civicBlocks.length)(region.civicBlocks??=[]).push(...plan.civicBlocks);
      region.furniture.push(...plan.furniture);region.markings.push(...plan.markings);region.plazas.push(...plan.plazas);region.gardens.push(...plan.gardens);region.trees.push(...plan.trees);
      waterfrontReserves.push(...plan.waterfrontReserves);
      world.earthworks.push(...plan.terraces,...plan.foundations);
      let begin=0;
      for(const [a,b] of [...(link.bridges??[]),[link.points.length-1,link.points.length-1]]){
        if(a>begin)world.earthworks.push({id:link.id,kind:"road",points:link.points.slice(begin,a+1),halfWidth:link.width/2+16,blend:20,operation:"cut-fill"});
        if(b>a){
          const points=link.points.slice(a,b+1).map(([x,y,z],i):V3=>[x,y-.55*Math.min(1,i,b-a-i),z]);
          world.earthworks.push({id:link.id+"-abutment",kind:"road",points,halfWidth:13,blend:10,cutOnly:true,operation:"cut-fill"});
        }
        begin=b;
      }
      settlements.push(plan.city);starts.push(plan.city.gate);break;
    }
    if(!settlements.some(p=>p.id===district.id))world.warnings.push("Nema suve povezane lokacije za "+district.name+".");
  }
  if(oppositeCoast){
    const city=settlements.find(s=>s.id==="terraces");
    if(city)for(const upper of settlements.filter(s=>s.id.startsWith("terraces-"))){
      if(upper.id!=="terraces-saddle"&&upper.id!=="terraces-works")
        (city.neighborhoods??=[{id:city.id,name:"Lučka terasa",focus:city.focus}]).push({id:upper.id,name:upper.name,focus:upper.focus});
      city.count+=upper.count;city.boundary!.push(...upper.boundary!);
      const c=Math.cos(city.yaw),s=Math.sin(city.yaw);
      for(const [x,z] of upper.boundary!){
        const dx=x-city.center[0],dz=z-city.center[2];
        city.halfWidth=Math.max(city.halfWidth,Math.abs(dx*c+dz*s));
        city.halfDepth=Math.max(city.halfDepth,Math.abs(dz*c-dx*s));
      }
      settlements.splice(settlements.indexOf(upper),1);
    }
  }
  return {settlements,transitBlocks,waterfrontReserves};
}
