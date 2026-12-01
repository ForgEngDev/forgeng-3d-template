import {capeCoreLocal,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import type {Road,V3,World} from "./contracts.ts";
import {formations,roadCrossings,split} from "./islandRing.ts";
import {grade} from "./math.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import {furnishMotorway,motorwayRoute,type MotorwayRoute} from "./motorwayNetwork.ts";
import {Terrain} from "./terrain.ts";
import {capeDirectCrossover,capeSportsCrossover,capeSportsLandEntryJoin,capeSportsLandExitJoin,
  capeSportsRampPrefix as prefix,capeSportsSeawardFork} from "./capeSportsRoads.ts";

const lead=70,width=3.75;
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const local=([x,,z]:V3)=>capeCoreLocal([x,z]);

type LandTurn={handle:number;tail:number;weld:number;height:(u:number)=>number};

function slip(route:MotorwayRoute,station:number,exit:boolean,end:V3,terminal:string,nose:string,side=1,coastRadius=0,land?:LandTurn){
  const direction=side*(exit?1:-1),points:V3[]=[];
  for(let d=0;d<=lead;d+=3.5){
    const f=route.frame(station+d*direction),off=side*(f.halfWidth-1+8*(d/lead)**2);
    points.push([f.p[0]-f.dz*off,f.p[1]+motorwayCrossfall(off),f.p[2]+f.dx*off]);
  }
  const a=points.at(-1)!,prior=points.at(-2)!,run=distance(a,prior);
  const [u,v]=local(end),bendSide=exit?1:-1;
  const join=coastRadius?capeCorePoint(u+coastRadius,v+bendSide*coastRadius,0):end;
  const reach=distance(a,join),tail=land?.tail??(coastRadius ? .30*reach : Math.min(42,.50*reach));
  const [cx,,cz]=land?capeCorePoint(u+tail,v,0):coastRadius?capeCorePoint(u+coastRadius,v+bendSide*(coastRadius+tail),0):
    capeCorePoint(u+tail*side*.77,v-tail*direction*.64,0);
  const handle=land?.handle??(coastRadius ? tail : Math.min(44,.47*reach));
  const bx=a[0]+(a[0]-prior[0])/run*handle,bz=a[2]+(a[2]-prior[2])/run*handle;
  const stations=[0],finish:V3[]=[a],count=Math.max(2,Math.ceil(reach/(coastRadius?1.8:2.4)));
  function append(p:V3){
    stations.push(stations.at(-1)!+distance(finish.at(-1)!,p));
    finish.push(p);
  }
  for(let i=1;i<=count;i++){
    const t=i/count,s=1-t;
    append([s**3*a[0]+3*s*s*t*bx+3*s*t*t*cx+t**3*join[0],0,
      s**3*a[2]+3*s*s*t*bz+3*s*t*t*cz+t**3*join[2]]);
  }
  if(coastRadius){
    // Turn into the bridge on a quarter circle so the approach remains
    // tangent without extending the road into a loop beyond the shoreline.
    const steps=Math.ceil(Math.PI*coastRadius/3.6);
    for(let i=1;i<=steps;i++){
      const angle=Math.PI*.5*i/steps;
      append(capeCorePoint(u+coastRadius*Math.cos(angle),v+bendSide*coastRadius*(1-Math.sin(angle)),0));
    }
  }
  const last=finish.length-1;
  const landStart=land?stations.findIndex(s=>stations[last]-s<land.weld):last;
  const length=stations[landStart],rampIn=18,rampOut=17,startGrade=(a[1]-prior[1])/run;
  const endHeight=land?land.height(local(finish[landStart])[0]):end[1];
  const endGrade=land?(land.height(local(finish[landStart+1])[0])-endHeight)/(stations[landStart+1]-stations[landStart]):0;
  const slope=(endHeight-a[1]-startGrade*rampIn/2-endGrade*rampOut/2)/(length-(rampIn+rampOut)/2);
  for(let i=1;i<finish.length;i++){
    if(land&&i>=landStart){
      finish[i][1]=land.height(local(finish[i])[0]);
      continue;
    }
    const d=stations[i],rise=Math.min(rampIn,d),fall=Math.max(0,d-length+rampOut);
    finish[i][1]=a[1]+slope*d+(startGrade-slope)*rise*(1-rise/(2*rampIn))+(endGrade-slope)*fall*fall/(2*rampOut);
  }
  points.push(...finish.slice(1,-1),end);
  if(!exit)points.reverse();
  const maxGrade=Math.max(...points.slice(1).map((b,i)=>grade(points[i],b)));
  const bridgeStart=lead/3.5+2;
  const bridges:[number,number][]|undefined=side<0?[exit?[bridgeStart,points.length-1]:[0,points.length-1-bridgeStart]]:undefined;
  return {id:prefix+(side<0?"-sea":"")+(exit?"-off":"-on"),from:exit?nose:terminal,to:exit?terminal:nose,points,width,maxGrade,bridges,
    motorwayRamp:{side,entering:exit,destination:{code:"A1",label:"CAPE SPORTS DISTRICT"}}} satisfies Road;
}

function minimumRadius(points:V3[]){
  return Math.min(...points.slice(2).map((c,j)=>{
    const a=points[j],b=points[j+1],area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
    return area>1e-6?distance(a,b)*distance(b,c)*distance(a,c)/(2*area):Infinity;
  }));
}

function commitAccess(world:World,ramps:Road[],links:Road[]=[]){
  const region=world.region!;
  for(const road of [...ramps,...links])world.earthworks.push(...formations(road).map(e=>road.motorwayRamp
    ?{...e,motorway:true,halfWidth:width/2+1.5,blend:12}:e));
  region.roads.push(...ramps,...links);
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  const ids=ramps.map(r=>r.id);
  region.furniture.push(...furnishMotorway(region.roads,region.settlements??[],ground,region.regionalRoutes)
    .filter(p=>ids.some(id=>p.id.includes(id))));
}

export const capeSportsRampTerminals={exit:{id:"cape-sports-exit-terminal",point:capeCorePoint(640,-832,10.35)},
  entry:{id:"cape-sports-entry-terminal",point:capeCorePoint(640,-788,10.8)}};

/** Fit the land-side pair without taking the beach or crossing A1 at grade. */
export function addCapeSportsInterchange(world:World){
  const region=world.region!;
  if(region.roads.some(r=>r.id.startsWith(prefix)))return true;
  const route=motorwayRoute(region.roads);
  if(!route)return false;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const roads=region.roads;
  for(const [host,offset] of route.offsets){
    let chain=offset;
    const stations=host.points.map((p,i)=>i?(chain+=distance(host.points[i-1],p)):chain);
    function arm(exit:boolean){
      const direction=exit?1:-1,target=exit?-980:-660,terminal=capeSportsRampTerminals[exit?"exit":"entry"];
      const nose=prefix+(exit?"-exit-nose":"-entry-nose");
      const candidates=host.points.map((p,i)=>({i,station:stations[i],delta:Math.abs(local(p)[1]-target)}))
        .filter(({i,station,delta})=>i>0&&i<stations.length-1&&delta<43&&local(host.points[i])[0]>645&&
          [-65,0,lead,100].every(d=>!route!.frame(station+direction*d).elevated));
      for(const {i,station} of candidates.sort((a,b)=>a.delta-b.delta)){
        const road=slip(route!,station,exit,terminal.point,terminal.id,nose);
        const radius=minimumRadius(road.points);
        const mismatch=Math.max(...road.points.map(([x,y,z])=>Math.abs(terrain.surface(x,z)-y)));
        if(road.maxGrade>.065||radius<24||mismatch>7||road.points.some(([x,y,z])=>y<terrain.waterLevel(x,z)+1))continue;
        if(roadCrossings(road.points,roads.filter(r=>!r.motorway),false).some(c=>
          distance(road.points[c.station],terminal.point)>3&&Math.abs(c.height-road.points[c.station][1])<6))continue;
        return {road,i,nose};
      }
    }
    const exit=arm(true),entry=arm(false);
    if(!exit||!entry||exit.i>=entry.i||roadCrossings(exit.road.points,[entry.road],false).length)continue;
    const ramps=[exit,entry],parts=split(host,new Map(ramps.map(({i,nose})=>[i,nose])));
    roads.splice(roads.indexOf(host),1,...parts);
    commitAccess(world,ramps.map(r=>r.road));
    return true;
  }
  return false;
}

function removeSeaNose(roads:Road[],nose:string){
  const before=roads.find(r=>r.motorway&&r.to===nose),after=roads.find(r=>r.motorway&&r.from===nose);
  if(!before&&!after)return true;
  if(!before||!after||before===after||roads.some(r=>r!==before&&r!==after&&(r.from===nose||r.to===nose)))return false;
  const offset=before.points.length-1;
  const spans=(a:[number,number][]|undefined,b:[number,number][]|undefined):[number,number][]=>[
    ...a??[],...(b??[]).map(([i,j]):[number,number]=>[i+offset,j+offset]),
  ];
  // Restore the old mainline alignment before resurveying the two mouths.
  roads.splice(roads.indexOf(before),1,{...before,to:after.to,points:[...before.points,...after.points.slice(1)],
    bridges:spans(before.bridges,after.bridges),tunnels:spans(before.tunnels,after.tunnels)});
  roads.splice(roads.indexOf(after),1);
  return true;
}

/** The coastal carriageway has separate access lanes that meet at the overpass. */
export function addCapeSportsSeawardAccess(world:World){
  const region=world.region;
  if(!region?.capeSportsDistrict?.stadium||region.roads.some(capeDirectCrossover))return;
  const legacy=(id:string)=>id===capeSportsCrossover||id.startsWith("sports-ramp-sea-")||
    id===prefix+"-sea-off"||id===prefix+"-sea-on";
  const roads=region.roads.filter(r=>!legacy(r.id));
  if(!removeSeaNose(roads,prefix+"-sea-exit-nose")||!removeSeaNose(roads,prefix+"-sea-entry-nose"))return;
  const inland=roads.find(r=>r.id==="cape-sports-highway-access");
  const route=motorwayRoute(roads);
  if(!inland||!route)return;
  const point=capeCorePoint;
  const axis=-810,fork=708,deck=13.95,turnRadius=32;
  function arm(exit:boolean){
    const key=exit?"exit":"entry",direction=exit?-1:1,target=exit?-632:-995;
    const nose=prefix+"-sea-"+key+"-nose";
    const candidates=[...route!.offsets].flatMap(([host,offset])=>{
      let chain=offset;
      return host.points.flatMap((p,i)=>{
        if(i)chain+=distance(host.points[i-1],p);
        const [u,v]=local(p),delta=Math.abs(v-target);
        return i>0&&i<host.points.length-1&&u>635&&delta<45&&
          [-68,0,lead,94].every(d=>!route!.frame(chain+d*direction).elevated)?[{host,i,chain,delta}]:[];
      });
    }).sort((a,b)=>a.delta-b.delta);
    for(const {host,i,chain} of candidates){
      const terminal=point(fork,axis+(exit?1:-1)*width/2,deck);
      const road=slip(route!,chain,exit,terminal,capeSportsSeawardFork,nose,-1,turnRadius);
      const radius=minimumRadius(road.points);
      if(road.maxGrade>.065||radius<24||roadCrossings(road.points,roads!.filter(r=>!r.motorway),false).some(c=>
        Math.abs(c.height-road.points[c.station][1])<6))continue;
      return {host,i,nose,road};
    }
  }
  const exit=arm(true),entry=arm(false);
  if(!exit||!entry||roadCrossings(exit.road.points,[entry.road],false).length)return;
  const approach:V3[]=[];
  for(let i=0;i<=37;i++){
    const u=640+(fork-640)*i/37,rise=Math.min(1,(u-640)/37);
    approach.push(point(u,axis,10.6+(deck-10.6)*rise));
  }
  approach[0]=inland.points.at(-1)!;
  const crossover:Road={id:capeSportsCrossover,from:inland.to,to:capeSportsSeawardFork,
    points:approach,width:2*width,maxGrade:Math.max(...approach.slice(1).map((p,i)=>grade(p,approach[i]))),
    bridges:[[8,approach.length-1]]};
  const ringCross=roadCrossings(approach,roads.filter(r=>r.motorway),false);
  if(!ringCross.length||ringCross.some(c=>approach[c.station][1]-c.height<6.45))return;
  for(const host of new Set([exit.host,entry.host])){
    const cuts=new Map([exit,entry].filter(a=>a.host===host).map(a=>[a.i,a.nose]));
    const parts=split(host,cuts);
    // The inland survey may have split this section before the seaward arms.
    for(let i=1;i<parts.length;i++)parts[i].id=host.id+"-sports-sea-"+i;
    roads.splice(roads.indexOf(host),1,...parts);
  }
  region.roads=roads;
  world.earthworks=world.earthworks.filter(earth=>!legacy(earth.id));
  region.furniture=region.furniture.filter(part=>!part.id.startsWith("cape-sports-crossover-pier-")&&
    !part.id.includes(prefix+"-sea-off")&&!part.id.includes(prefix+"-sea-on"));
  commitAccess(world,[exit.road,entry.road],[crossover]);
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  for(const u of [660,fork])for(const v of [-812.15,-807.85]){
    const top=10.6+(deck-10.6)*Math.min(1,(u-640)/37)-.82,[x,,z]=point(u,v,0),base=ground.surface(x,z)-.55;
    region.furniture.push({id:`cape-sports-crossover-pier-${u}-${v}`,kind:"column",variant:0,center:[x,(top+base)/2,z],
      size:[1.05,top-base,1.25],yaw:capeCoreYaw,tint:"#b8b9b0"});
  }
}

/** Replace the two perpendicular landing strips with folds along the same approach. */
export function addCapeSportsLandwardAccess(world:World){
  const region=world.region;
  if(!region)return;
  const crossover=region.roads.find(capeDirectCrossover);
  if(!crossover||crossover.from===capeSportsLandEntryJoin)return;
  const city=region.roads.find(r=>r.id==="cape-sports-highway-access"),route=motorwayRoute(region.roads);
  if(!city||!route)return;
  const axis=-810,cityU=498,approachU=600,exitU=620,entryU=630;
  const baseU=640,mergeY=11.65,transition=entryU-approachU,cityY=city.points[0][1];
  const cityGrade=(cityY-mergeY)/(approachU-cityU+transition/2);
  const tieIndex=crossover.points.findIndex(p=>local(p)[0]>=660);
  if(tieIndex<1)return;
  const tie=crossover.points[tieIndex],prior=crossover.points[tieIndex-1],tieU=local(tie)[0];
  const tieGrade=(tie[1]-prior[1])/(tieU-local(prior)[0]),riseStart=650,riseRun=tieU-riseStart;
  function height(u:number){
    if(u<=approachU)return cityY-(u-cityU)*cityGrade;
    if(u<entryU)return mergeY+cityGrade*(entryU-u)**2/(2*transition);
    if(u<=riseStart)return mergeY;
    // Join the existing bridge grade without leaving a dip and a sharp
    // grade break where the transverse landing used to be.
    const f=(u-riseStart)/riseRun,f2=f*f,f3=f2*f;
    return (2*f3-3*f2+1)*mergeY+
      (-2*f3+3*f2)*tie[1]+(f3-f2)*riseRun*tieGrade;
  }
  const point=(u:number)=>capeCorePoint(u,axis,height(u));
  const obsolete=(id:string)=>id.startsWith("sports-ramp-terminal-")||id===prefix+"-off"||id===prefix+"-on";
  const oldRoads=region.roads.filter(r=>!obsolete(r.id)&&r!==city&&r!==crossover);
  const oldLandRamps=route.exits.filter(e=>e.road.id===prefix+"-off"||e.road.id===prefix+"-on");
  if(oldLandRamps.length!==2)return;
  const ramps=oldLandRamps.map(({road,station,node})=>{
    const exit=!!road.motorwayRamp?.entering,u=exit?exitU:entryU;
    const terminal=capeCorePoint(u,axis+(exit?-1:1)*width/2,height(u));
    const geometry=exit?{handle:44,tail:54,weld:20}:{handle:48,tail:48,weld:23};
    return slip(route,station,exit,terminal,exit?capeSportsLandExitJoin:capeSportsLandEntryJoin,node,1,0,
      {...geometry,height});
  });
  if(ramps.some(r=>r.maxGrade>.065||minimumRadius(r.points)<24||
    roadCrossings(r.points,oldRoads.filter(p=>!p.motorway),false).some(c=>Math.abs(c.height-r.points[c.station][1])<6))||
    roadCrossings(ramps[0].points,[ramps[1]],false).length)return;
  const surveyed=(from:number,to:number)=>{
    const steps=Math.ceil((to-from)/2);
    return Array.from({length:steps+1},(_,i)=>point(from+(to-from)*i/steps));
  };
  const link=(id:string,from:string,to:string,points:V3[]):Road=>({id,from,to,points,width:2*width,
    maxGrade:Math.max(...points.slice(1).map((p,i)=>grade(points[i],p)))});
  const approachNode="cape-sports-land-approach";
  const cityEnd=point(approachU);
  const atCity={...city,to:approachNode,points:[city.points[0],cityEnd],maxGrade:grade(city.points[0],cityEnd)};
  const approach=link("sports-a1-land-approach",approachNode,capeSportsLandExitJoin,surveyed(approachU,exitU));
  const middle=link("sports-a1-land-link",capeSportsLandExitJoin,capeSportsLandEntryJoin,surveyed(exitU,entryU));
  const prepend=surveyed(entryU,baseU).slice(0,-1);
  const raised=crossover.points.map((p,i)=>i<tieIndex?point(local(p)[0]):p);
  const overpass={...crossover,...link(crossover.id,capeSportsLandEntryJoin,crossover.to,[...prepend,...raised]),
    bridges:crossover.bridges?.map(([a,b]):[number,number]=>[a+prepend.length,b+prepend.length])};
  const crossings=roadCrossings(overpass.points,oldRoads.filter(r=>r.motorway),false);
  if(!crossings.length||crossings.some(c=>overpass.points[c.station][1]-c.height<6.45))return;
  region.roads=[...oldRoads,atCity,approach,middle,overpass,...ramps];
  world.earthworks=world.earthworks.filter(e=>!obsolete(e.id)&&e.id!==city.id&&e.id!==crossover.id);
  for(const road of [atCity,approach,middle,overpass,...ramps]){
    for(const earthwork of formations(road)){
      const half=road.width/2;
      const bed=road===atCity?earthwork.points:earthwork.points.map(([x,y,z]):V3=>[x,y-.065,z]);
      world.earthworks.push({...earthwork,points:bed,halfWidth:half+(road===atCity?2.65:1.1),
        pavementHalfWidth:half+.18,pavementPriority:half+.18,blend:road.motorwayRamp?11:14,surfaceStep:1});
    }
  }
  region.furniture=region.furniture.filter(p=>!ramps.some(r=>p.id.includes(r.id)));
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  region.furniture.push(...furnishMotorway(region.roads,region.settlements??[],terrain,region.regionalRoutes)
    .filter(p=>ramps.some(r=>p.id.includes(r.id))));
}
