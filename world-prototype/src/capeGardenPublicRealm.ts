import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {capeCoreLocal,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import {gardenHeightsId} from "./capeGardenHeights.ts";
import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {clamp,inside,polygonsOverlap} from "./math.ts";
import {parkBenches} from "./publicGardens.ts";
import {Terrain} from "./terrain.ts";
import {sitePoint} from "./townPlan.ts";

type Planting={point:XZ;kind:"hornbeam"|"alderB"|"boxwood"|"daisies";size:number};
export interface GardenPublicRealm {
  parks:{boundary:XZ[];paths:XZ[][];beds:XZ[][];square?:XZ[];playground?:XZ[];gates:XZ[]}[];
  planting:Planting[];
}

const courts=[
  {u:-703,v:575,w:21,d:23,use:"play"},
  {u:-529,v:507,w:7,d:8,use:"garden"},
  {u:-432,v:528,w:19,d:21,use:"play"},
  {u:-318,v:553,w:22,d:24,use:"square"},
  {u:-196,v:548,w:22,d:23,use:"play"},
  {u:-73,v:548,w:20,d:18,use:"square"},
  {u:54,v:529,w:21,d:21,use:"play"},
  {u:152,v:340,w:13,d:14,use:"square"},
  {u:149,v:426,w:7,d:9,use:"garden"},
] as const;

const prefix=gardenHeightsId+"-";
const xz=([x,,z]:V3):XZ=>[x,z];
const local=(p:V3):XZ=>capeCoreLocal(xz(p));
const worldPoint=([u,v]:XZ):XZ=>xz(capeCorePoint(u,v,0));
const distance=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const mixPoint=(a:XZ,b:XZ,f:number):XZ=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const rect=(u:number,v:number,w:number,d:number):XZ[]=>[[u-w,v-d],[u+w,v-d],[u+w,v+d],[u-w,v+d]];
const lengthwise=(a:XZ,b:XZ,half:number,cap=0):XZ[]=>{
  const len=distance(a,b),x=(b[0]-a[0])/len,z=(b[1]-a[1])/len;
  return [[-cap,-half],[len+cap,-half],[len+cap,half],[-cap,half]].map(([u,v])=>
    [a[0]+x*u-z*v,a[1]+z*u+x*v]);
};

function box(polygon:XZ[]){
  const x=polygon.map(p=>p[0]),z=polygon.map(p=>p[1]);
  return {polygon,west:Math.min(...x),east:Math.max(...x),north:Math.min(...z),south:Math.max(...z)};
}
type Occupied=ReturnType<typeof box>;
function hits(polygon:XZ[],obstacles:Occupied[],gap=0){
  const a=box(polygon);
  return obstacles.some(b=>a.west<b.east+gap&&a.east>b.west-gap&&a.north<b.south+gap&&a.south>b.north-gap&&
    polygonsOverlap(polygon,b.polygon,gap));
}
const near=([u,v]:XZ)=>u> -840&&u<290&&v>135&&v<800;
const residentialSide=([u,v]:XZ)=>u> -770&&u<247&&v>177&&v<758&&(v>469||u>113);
const frontage=(id:string)=>id.startsWith(prefix)||id.startsWith("cape-core-south-avenue-extension-outer-")||
  ["cape-core-2-3_2-4","cape-core-south-avenue-cross-7","cape-core-south-avenue-extension-cross-7"].includes(id);

export function applyCapeGardenPublicRealm(world:World){
  const r=world.region, district=r?.capeGardenHeights;
  if(!r||!district||district.publicRealm)return;
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  const height=(p:XZ)=>ground.surface(...worldPoint(p));
  const blocked:Occupied[]=[],streets:Occupied[]=[],paved:Occupied[]=[];
  for(const site of r.sites)if(near(local(site.origin))){
    const model=r.models[site.model],outline=rect(0,0,model.width/2+2,model.depth/2+2);
    blocked.push(box(outline.map(([x,z])=>capeCoreLocal(sitePoint(site,x,z)))));
  }
  for(const walk of r.walks)for(const [i,b] of walk.slice(1).entries()){
    const start=local(walk[i]),end=local(b);
    if(near(start)&&distance(start,end)>.01)blocked.push(box(lengthwise(start,end,1.65,.45)));
  }
  const accessible:{start:XZ;end:XZ;edge:number}[]=[];
  for(const road of [...world.roads,...r.roads])for(const [i,b] of road.points.slice(1).entries()){
    const a=local(road.points[i]),end=local(b);
    if(!near(mixPoint(a,end,.5))||distance(a,end)<.05)continue;
    const edge=road.width/2+(road.motorway?20:isCityStreet(road.id)?cityWalkWidth(road):2.5);
    streets.push(box(lengthwise(a,end,edge,.55)));
    if(frontage(road.id)&&road.points.length===2)accessible.push({start:a,end,edge});
  }
  const gates=accessible.flatMap(({start,end,edge})=>{
    const length=distance(start,end);
    const n:XZ=[-(end[1]-start[1])/length,(end[0]-start[0])/length];
    const entrances=[];
    for(let d=8;d<length-8;d+=3.7)for(const side of [-1,1]){
      const mid=mixPoint(start,end,d/length);
      const out=(offset:number):XZ=>[mid[0]+n[0]*side*(edge+offset),mid[1]+n[1]*side*(edge+offset)];
      if(residentialSide(out(2)))entrances.push({edge:out(-.03),inside:out(2.0)});
    }
    return entrances;
  });
  const realm:GardenPublicRealm={parks:[],planting:[]};
  const accepted:Occupied[]=[],staged:((t:Terrain)=>void)[]=[];
  const hardscape=(p:XZ[])=>{paved.push(box(p));return p.map(worldPoint);};
  const walkWidth=2.8;
  for(const [i,spec] of courts.entries()){
    const alternatives=[[0,0],[3,0],[-3,0],[0,3],[0,-3],[6,3],[-6,3],[0,-6],[0,6]];
    const fit=alternatives.flatMap(([du,dv])=>[1,.90,.81].map(scale=>{
      const w=spec.w*scale,d=spec.d*scale,u=spec.u+du,v=spec.v+dv;
      return {u,v,w,d,boundary:rect(u,v,w,d)};
    })).find(({boundary})=>!hits(boundary,streets,1.25)&&!hits(boundary,blocked,.65)&&!hits(boundary,accepted,1));
    if(!fit)continue;
    const {u,v,w,d,boundary}=fit;
    // The perimeter loop is set back from the trimmed planting edge. Connect
    // it to sidewalks where the entire width of the entrance is clear.
    const at=(x:number,z:number):XZ=>[u+x,v+z];
    const a=w-3.1,b=d-3.1,chamfer=Math.min(3.0,a*.24,b*.24);
    const loop=[at(-a+chamfer,-b),at(a-chamfer,-b),at(a,-b+chamfer),at(a,b-chamfer),
      at(a-chamfer,b),at(-a+chamfer,b),at(-a,b-chamfer),at(-a,-b+chamfer)];
    const edges=loop.map((p,j)=>[p,loop[(j+1)%loop.length]] as const);
    const choices=gates.flatMap(gate=>{
      if(distance(gate.inside,[u,v])>77)return [];
      const entry=edges.map(([p,q])=>{
        const x=q[0]-p[0],z=q[1]-p[1];
        return mixPoint(p,q,clamp(((gate.inside[0]-p[0])*x+(gate.inside[1]-p[1])*z)/(x*x+z*z),.08,.92));
      }).sort((p,q)=>distance(p,gate.inside)-distance(q,gate.inside))[0];
      return [{gate,entry,length:distance(gate.inside,entry)}];
    }).sort((p,q)=>p.length-q.length);
    const walks:XZ[][]=[],used:XZ[]=[],exits:XZ[]=[];
    for(const {gate,entry,length} of choices){
      if(length<2||length>51||used.some(p=>distance(p,entry)<9)||
        exits.some(p=>distance(p,gate.edge)<13))continue;
      const route=lengthwise(gate.inside,entry,walkWidth/2);
      const mouth=lengthwise(gate.edge,gate.inside,walkWidth/2);
      if(hits(route,blocked,.2)||hits(mouth,blocked,.2)||hits(route,streets,.08)||hits(route,accepted,.15))continue;
      const profile=[0,.2,.4,.6,.8,1].map(t=>height(mixPoint(gate.inside,entry,t)));
      if(profile.some((y,j)=>j>0&&Math.abs(y-profile[j-1])>length*.047))continue;
      walks.push(mouth,route);used.push(entry);exits.push(gate.edge);
      if(exits.length===3)break;
    }
    if(!exits.length)continue;
    accepted.push(box(boundary));
    const paths=[...edges.map(([p,q])=>lengthwise(p,q,1.28,.77)),...walks];
    const play=spec.use==="play"?rect(u,v,Math.min(10.5,w-6),Math.min(8.5,d-6)):undefined;
    const square=spec.use==="square"?rect(u,v,Math.min(7.5,w-5.1),Math.min(6.3,d-5.1)):undefined;
    if(play||square){
      const field=play??square!,outline=field.map(worldPoint),centre=worldPoint([u,v]),level=height([u,v]);
      const shape=box(outline);
      world.earthworks.push({id:prefix+"park-pad-"+i,kind:"pad",points:[[centre[0],level,centre[1]]],
        footprint:outline,halfWidth:(shape.east-shape.west)/2,halfDepth:(shape.south-shape.north)/2,
        blend:2.7,surfaceStep:1,operation:"cut-fill"});
      paths.push(lengthwise(at(0,-b),at(0,b),1.38));
    }else paths.push(lengthwise(at(-a,0),at(a,0),1.28));
    const beds=[...[-1,1].map(side=>rect(u,v+side*(d-.72),w-1.75,.66)),
      ...[-1,1].map(side=>rect(u+side*(w-.72),v,.66,d-1.75))];
    realm.parks.push({boundary:boundary.map(worldPoint),paths:paths.map(hardscape),beds:beds.map(p=>p.map(worldPoint)),gates:exits.map(worldPoint),
      playground:play&&hardscape(play),square:square&&hardscape(square)});

    const plant=(p:XZ,kind:Planting["kind"],size:number)=>{
      const clearance=kind==="hornbeam"||kind==="alderB"?1.28:.57;
      if(hits(rect(p[0],p[1],clearance,clearance),paved)||hits(rect(p[0],p[1],clearance,clearance),blocked,.15))return;
      realm.planting.push({point:worldPoint(p),kind,size});
    };
    for(const side of [-1,1]){
      for(let x=-w+2.3;x<=w-2.3;x+=1.65){
        plant(at(x,side*(d-.74)),"boxwood",1.12);
        if(Math.abs(x)>3)plant(at(x,side*(b-2.25)),"daisies",.85);
      }
      for(let z=-d+2.3;z<=d-2.3;z+=1.65)plant(at(side*(w-.74),z),"boxwood",1.12);
      if(w>=12&&d>=13)for(const [x,z] of [[w-6.7,d-7.1],[w-6.7,-d+7.1],[-w+6.7,d-7.1],[-w+6.7,-d+7.1]]){
        if(z*side>0)plant(at(x,z),"hornbeam",7.0);
      }
    }
    staged.push(t=>{
      const grade=(x:number,z:number)=>t.surface(x,z);
      const name=prefix+"park-"+i,seat=parkBenches(name,r.furniture,grade);
      const yaw=capeCoreYaw;
      for(const side of [-1,1])for(const fraction of [-.46,.46])
        seat(worldPoint(at(a*fraction,side*(b-.56))),[Math.cos(yaw)*side,Math.sin(yaw)*side]);
      const part=(namePart:string,x:number,z:number,h:number,size:V3,tint:string,extra:Partial<BuildingPart>={})=>{
        const [px,pz]=worldPoint(at(x,z));
        r.furniture.push({id:name+"-"+namePart,kind:"paving",variant:0,size,center:[px,grade(px,pz)+h,pz],yaw,tint,...extra});
      };
      for(const side of [-1,1]){
        part("light-post",side*(a-1.45),-side*(b-2.6),1.46,[.12,2.92,.12],"#4d5750",{shape:"roundColumn"});
        part("light-cap",side*(a-1.45),-side*(b-2.6),2.99,[.25,.14,.25],"#e2d8aa",{shape:"hexSolid"});
      }
      if(square){
        part("monument-base",0,0,.16,[3.1,.30,2.7],"#d9d0b9",{shape:"hexSolid"});
        part("monument-plinth",0,0,.53,[1.63,.48,1.38],"#a89d85",{shape:"hexSolid"});
        for(const [j,x] of [-.48,0,.48].entries()){
          const tall=[1.34,2.03,1.66][j];
          part("monument-fin-"+j,x,0,.78+tall/2,[.26,tall,.69],j===1?"#557c73":"#caba96",{yaw:yaw-.28+j*.22});
        }
      }
      if(play){
        for(const side of [-1,1])for(const z of [-1.42,1.42])
          part("swing-frame",side*3.75-3.2,z,1.49,[.14,2.94,.14],"#516662",{shape:"roundColumn"});
        for(const side of [-1,1])part("swing-end-beam",side*3.75-3.2,0,2.87,[.16,.17,2.97],"#526b63");
        part("swing-crossbar",-3.2,0,2.79,[7.6,.17,.17],"#526b63");
        for(const x of [-5.2,-3.2,-1.2]){
          for(const side of [-1,1])part("swing-chain",x+side*.26,0,1.72,[.045,1.98,.045],"#a1a29a");
          part("swing-seat",x,0,.71,[.65,.11,.34],"#d8b26d");
        }
        for(const x of [2.5,5.2])for(const z of [-3.2,-.74])
          part("climber-post",x,z,1.66,[.17,3.26,.17],"#447a88");
        part("climber-deck",3.85,-1.97,1.23,[2.8,.19,2.56],"#c49659");
        part("climber-roof",3.85,-1.97,3.24,[3.27,.34,2.88],"#447a88",{shape:"gable"});
        part("climber-slide",3.83,.88,.65,[2.95,.11,.84],"#d5aa64",{yaw:yaw+Math.PI/2,shearYx:-.39});
        for(let step=0;step<5;step++)part("climber-step",4.97,-4.47+step*.27,.18+step*.22,[.72,.10,.30],"#bf995f");
      }
    });
  }
  const individualTrees:Occupied[]=[];
  for(const {start,end,edge} of accessible){
    const len=distance(start,end),nx=-(end[1]-start[1])/len,nz=(end[0]-start[0])/len;
    const count=Math.max(0,Math.floor((len-14)/10.5)+1);
    for(let i=0;i<count;i++)for(const side of [-1,1]){
      const s=len/2+(i-(count-1)/2)*10.5,mid=mixPoint(start,end,s/len);
      const p:XZ=[mid[0]+nx*side*(edge+1.75),mid[1]+nz*side*(edge+1.75)];
      const trunk=rect(p[0],p[1],.78,.78),clearing=rect(p[0],p[1],3.8,3.8);
      if(!residentialSide(p)||hits(trunk,streets,.3)||hits(trunk,blocked,1)||hits(trunk,paved,.40)||
        hits(trunk,accepted,.2)||hits(clearing,individualTrees))continue;
      individualTrees.push(box(clearing));
      realm.planting.push({point:worldPoint(p),kind:"alderB",size:7.8});
    }
  }
  // Replace scattering inside designed courts and near the new rows, while
  // keeping the wider woodland on the outside of Orchard Crescent.
  district.trees=district.trees.filter(({point})=>{
    const p=capeCoreLocal(point),shape=rect(p[0],p[1],1.65,1.65);
    return !hits(shape,accepted)&&!hits(shape,paved)&&!hits(shape,individualTrees);
  });
  const grade=new Terrain(world.settings,world.earthworks).enableCache();
  for(const put of staged)put(grade);
  district.publicRealm=realm;
}
