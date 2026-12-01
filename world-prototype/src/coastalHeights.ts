import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {coastalVillas} from "./coastalVillas.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {clamp,mix,segment} from "./math.ts";
import {ribbonPolygons} from "./roadRibbon.ts";
import {Terrain} from "./terrain.ts";
import {localPoint,sitePoint,type TownSite} from "./townPlan.ts";
import {corridorDistance} from "./woodland.ts";

export interface CoastalHeights {
  roadId:string;
  outlook:V3;
  sign:V3;
  signYaw:number;
  downhill:XZ;
  terraces:{street:V3;span:[number,number];lots:TownSite[]}[];
  hardscape:{site:TownSite;halfWidth:number;back:number;front:number;access:V3[]}[];
  trail:V3[];
  publicPaving:XZ[][];
  maxCutFill:number;
  minRadius:number;
}
export const coastalViews={
  "coastal-heights":"Vile iznad zaliva",
  "coastal-villa":"Vila · terasa i bazen",
  "coastal-lookout":"Vidikovac Obala",
};

// Surveyed from north to south along the exposed bay cliff. The first section
// connects to Terase, then the two hairpins climb back across the coastal ledges.
const startSurvey:V3=[5219.73,60.30,-1894.65];
const stakes:V3[]=[
  [5241.67,57.31,-1835.60],[5269.19,52.37,-1785.97],[5247.71,44.10,-1702.11],
  [5206.11,35.46,-1622.17],[5191.34,29.02,-1547.48],[5127.81,30.13,-1469.16],[5025.39,30.19,-1421.19],
  [4938.27,28.31,-1384.67],[4871.34,24.22,-1353.21],[4841.90,21.62,-1302.34],[4807.23,25.43,-1247.50],
  [4745.58,21.51,-1198.14],[4693.39,20.84,-1152.61],[4651.26,20.30,-1099.05],[4650.32,20.74,-1013.90],
  [4656.78,22.54,-995.00],[4632.68,29.18,-936.00],[4617.46,30.58,-935.93],[4604.54,32.00,-942.61],
  [4616.04,38.69,-1044.00],[4591.81,39.00,-1083.53],[4599.88,43.09,-1134.17],[4650.93,44.80,-1181.84],
  [4693.31,42.60,-1233.17],[4751.00,46.98,-1260.33],[4779.22,51.55,-1301.23],[4762.58,55.13,-1341.65],
  [4744.00,55.93,-1349.00],[4673.18,53.15,-1270.00],[4651.14,57.38,-1227.28],[4557.60,67.65,-1160.00],
  [4548.65,69.74,-1137.93],[4493.71,74.66,-1065.55],[4529.36,81.38,-1005.66],[4535.17,83.27,-986.78],
  [4487.49,85.54,-925.00],
];
const ranges:[number,number][]=[[410,1190],[1330,1730],[1870,2335]];
const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const lerp=(a:V3,b:V3,s:number):V3=>[mix(a[0],b[0],s),mix(a[1],b[1],s),mix(a[2],b[2],s)];
function hermite(a:number,b:number,m:number,n:number,t:number){
  return mix(a,b,t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n);
}
function curve(knots:V3[]){
  const length=knots.slice(1).map((p,i)=>run(p,knots[i]));
  const tangents=knots.map((p,i):V3=>{
    const a=knots[i-1]??p,b=knots[i+1]??p,u=length[i-1]??0,v=length[i]??0;
    if(!u||!v)return b.map((value,k)=>(value-a[k])/(u+v)) as V3;
    return [0,1,2].map(k=>((p[k]-a[k])*v/u+(b[k]-p[k])*u/v)/(u+v)) as V3;
  });
  const points:V3[]=[knots[0]];
  for(let i=0;i<length.length;i++){
    const a=knots[i],b=knots[i+1],d=length[i],count=Math.ceil(d/2.5);
    for(let k=1;k<=count;k++){
      const at=(axis:number)=>hermite(a[axis],b[axis],tangents[i][axis]*d,tangents[i+1][axis]*d,k/count);
      points.push([at(0),at(1),at(2)]);
    }
  }
  return points;
}
function radius(a:V3,b:V3,c:V3){
  const cross=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
  return cross?run(a,b)*run(b,c)*run(c,a)/(2*cross):Infinity;
}
function pad(id:string,p:V3,yaw:number,w:number,d:number,blend:number):Earthwork{
  return {id,kind:"pad",points:[p],halfWidth:w,halfDepth:d,yaw:-yaw,blend,gradient:[0,0],operation:"cut-fill"};
}

function approachPad(id:string,a:V3,b:V3,halfWidth:number,back:number,front:number,blend:number):Earthwork{
  const length=run(a,b),x=(b[0]-a[0])/length,z=(b[2]-a[2])/length;
  const slope=(b[1]-a[1])/length;
  const corner=(p:V3,u:number,v:number):XZ=>[p[0]+x*u-z*v,p[2]+z*u+x*v];
  return {...pad(id,lerp(a,b,.5),Math.atan2(z,x),length/2+Math.max(back,front),halfWidth,blend),
    footprint:[corner(a,-back,-halfWidth),corner(b,front,-halfWidth),corner(b,front,halfWidth),corner(a,-back,halfWidth)],
    gradient:[x*slope,z*slope],surfaceStep:1};
}

export function villaApproachGrades(id:string,road:Road,access:V3[],pavementHalfWidth:number){
  const [door,apron,edge]=access;
  const grade=(p:V3)=>{
    let best={distance:Infinity,height:0,t:0};
    for(let i=1;i<road.points.length;i++){
      const q=segment(p[0],p[2],road.points[i-1],road.points[i]);
      if(q.distance<best.distance)best=q;
    }
    return best;
  };
  // Meet the road where asphalt begins. The wider earthwork shoulder can
  // then ease into the drive without creating a second, raised approach.
  let outside=0,inside=1;
  for(let step=0;step<18;step++){
    const t=(outside+inside)*.5;
    if(grade(lerp(apron,edge,t)).distance>pavementHalfWidth)outside=t;else inside=t;
  }
  const joint=lerp(apron,edge,outside);
  const slope=(grade(joint).height-apron[1])/Math.max(3,run(apron,joint));
  const profile:[V3,V3]=[apron,[edge[0],apron[1]+slope*run(apron,edge),edge[2]]];
  return [approachPad(id,...profile,3.25,1.45,1.45,2.4),
    approachPad(id+"-landing",door,apron,3.05,1.2,.12,1.6)];
}

export function addCoastalHeights(world:World){
  const region=world.region!;
  const align="vip-bay-road";
  const node="terraces-heights-10-11";
  const street=region.roads.find(r=>r.from===node||r.to===node);
  if(!street)return;
  const start=street.from===node?street.points[0]:street.points.at(-1)!;
  if(run(start,startSurvey)>60)return;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const shift:XZ=[start[0]-startSurvey[0],start[2]-startSurvey[2]];
  const points=curve([start,...stakes.map(([x,y,z]):V3=>[x+shift[0],y+start[1]-startSurvey[1],z+shift[1]])]);
  const stations=[0];
  for(let i=1;i<points.length;i++)stations.push(stations[i-1]+run(points[i-1],points[i]));
  const length=stations.at(-1)!;
  let maxGrade=0,minRadius=Infinity,maxCutFill=0;
  const clearRoad=corridorDistance([...world.roads,...region.roads],32);
  const clearRail=corridorDistance(region.islandRail?.lines.map(l=>({points:l.points,width:10}))??[],24);
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    const d=run(a,b),nx=(b[2]-a[2])/d,nz=(a[0]-b[0])/d;
    if(i)maxGrade=Math.max(maxGrade,Math.abs(p[1]-a[1])/run(p,a));
    if(i>0&&i<points.length-1)minRadius=Math.min(minRadius,radius(a,p,b));
    for(const off of [-4.8,0,4.8]){
      const x=p[0]+off*nx,z=p[2]+off*nz,y=terrain.surface(x,z);
      if(y<terrain.waterLevel(x,z)+8||clearRail(x,z)<6||stations[i]>21&&clearRoad(x,z)<6)return;
      maxCutFill=Math.max(maxCutFill,Math.abs(y-p[1]));
    }
  }
  if(maxGrade>Math.min(.116,world.settings.maxRoadGrade)||minRadius<15||maxCutFill>19)return;
  const road:Road={id:align,from:node,to:"vip-lookout-parking",width:7.2,points,maxGrade};
  // One extra verge protects the asphalt from interpolation across the
  // one-metre driveway cells on either side of a curved road edge.
  const pavementHalfWidth=road.width/2+.85;
  const works:Earthwork[]=[{id:align,kind:"road",points,halfWidth:8.35,pavementHalfWidth,blend:6.3,operation:"cut-fill"}];
  const parts:BuildingPart[]=[],plazas:XZ[][]=[],markings:XZ[][]=[];
  const models=coastalVillas(),modelOffset=region.models.length;
  const downhill:XZ=[.94,.342],yaw=Math.atan2(-downhill[0],downhill[1]);
  const hardscape:CoastalHeights["hardscape"]=[];
  const clearVIP=corridorDistance([road],85);
  const spot=(s:number)=>{
    const i=stations.findIndex(n=>n>=s),k=Math.max(1,i<0?points.length-1:i);
    return lerp(points[k-1],points[k],clamp((s-stations[k-1])/(stations[k]-stations[k-1]),0,1));
  };
  const put=(id:string,center:V3,size:V3,tint:string,rotation:number,kind:BuildingPart["kind"]="paving")=>{
    parts.push({id:"vip-"+id,center,size,tint,yaw:rotation,variant:0,kind});
  };
  const rect=(site:TownSite,u:number,v:number,a:number,b:number)=>[
    sitePoint(site,u,v),sitePoint(site,a,v),sitePoint(site,a,b),sitePoint(site,u,b)];
  const built=new Terrain(world.settings,[...world.earthworks,...works]).enableCache();
  const structures=region.sites.filter(s=>Math.hypot(s.origin[0]-start[0],s.origin[2]-start[2])<540);
  const terrainNear=(p:XZ)=>built.surface(...p);
  const occupied=(p:XZ)=>structures.some(s=>{
    const m=region.models[s.model];
    return Math.hypot(p[0]-s.origin[0],p[1]-s.origin[2])<Math.hypot(m.width,m.depth)/2+3;
  });
  const terraces=ranges.map((span,level)=>{
    const lots:TownSite[]=[];
    for(let s=span[0];s<span[1];s+=9){
      const street=spot(s);
      if(lots.some(l=>run(l.origin,street)<31))continue;
      const model=(lots.length+level)%models.length;
      const width=models[model].width/2+2.3;
      const a=spot(s-4),b=spot(s+4),d=run(a,b);
      const side=Math.sign((b[2]-a[2])*downhill[0]-(b[0]-a[0])*downhill[1]);
      const dx=side*(b[2]-a[2])/d,dz=side*(a[0]-b[0])/d;
      for(const offset of [26,31,36,22,-29,-35,-24]){
        const x=street[0]+offset*dx,z=street[2]+offset*dz,groundY=terrainNear([x,z]);
        const y=clamp(groundY,street[1]-3.25,street[1]+3.25);
        if(hardscape.some(l=>{
          const dx=x-l.site.origin[0],dz=z-l.site.origin[2],c=Math.cos(yaw),sn=Math.sin(yaw);
          return Math.abs(dx*c+dz*sn)<width+l.halfWidth+3&&Math.abs(dz*c-dx*sn)<30;
        }))continue;
        const site:TownSite={model:modelOffset+model,origin:[x,y,z],yaw,frontStreet:align,suburban:true};
        const corners=rect(site,-width,-10,width,17);
        if([...corners,...rect(site,-width,-1,width,11),[x,z] as XZ].some(p=>
          clearRoad(...p)<5||clearRail(...p)<4||clearVIP(...p)<2.8||occupied(p)))continue;
        const relief=[...corners,[x,z] as XZ].map(terrainNear);
        if(relief.some(h=>Math.abs(h-y)>(level===2?12.5:11.2))||
          corners.some((p,i)=>relief[i]<terrain.waterLevel(...p)+4||terrain.landscape.coreCoastDistance(...p)<21))continue;
        const rear=offset>0?-1:1;
        const entry=sitePoint(site,0,rear<0?-8.96:15.25),lead=sitePoint(site,0,rear<0?-10.2:17.55);
        const apron:V3=[lead[0],y,lead[1]];
        const edge=[0,-14,14,-24,24].map(shift=>{
          const q=spot(s+shift);
          return [q[0]-rear*dx*3.3,q[1],q[2]-rear*dz*3.3] as V3;
        }).find(e=>{
          const length=run(apron,e);
          if(length<5||Math.abs(y-e[1])/length>.145)return false;
          if(rear>0&&localPoint(site,e[0],e[2])[1]<17.15)return false;
          return [.18,.36,.55,.75].every(f=>{
            const mid=lerp(apron,e,f),x=mid[0],z=mid[2];
            return clearVIP(x,z)>Math.min(2,f<.7?1.35:.65)&&clearRoad(x,z)>4&&
              !hardscape.some(l=>run(l.site.origin,mid)<16)&&Math.abs(built.surface(x,z)-mid[1])<8;
          });
        });
        if(!edge)continue;
        const id="villa-"+level+"-"+lots.length;
        const access:V3[]=[[entry[0],y,entry[1]],apron,edge];
        const platform:V3=[...site.origin],centre=sitePoint(site,0,3.5);
        platform[0]=centre[0];platform[2]=centre[1];
        works.push(pad("vip-"+id,platform,yaw,width,13.5,4.5),
          ...villaApproachGrades("vip-drive-"+level+"-"+lots.length,road,access,pavementHalfWidth));
        ribbonPolygons([apron,edge],4.8,false,0,p=>plazas.push(p));
        if(rear<0)plazas.push(rect(site,-width,-10,width,-8.04));
        for(const u of [-width,width]){
          const [wx,wz]=sitePoint(site,u,3.5),[fx,fz]=sitePoint(site,u,17);
          const base=Math.min(y-.3,built.surface(wx,wz)-.3,built.surface(fx,fz)-.3);
          put(id+"-return-"+u,[wx,(y+base)/2,wz],[.37,y-base,27.1],"#a39b8c",yaw,"foundation");
        }
        const toe=Math.min(y-.4,...corners.slice(2).map(terrainNear))-.26;
        const wallSpans=rear<0?[[-width,width]]:[[-width,-4.1],[4.1,width]];
        for(const [left,right] of wallSpans){
          const [fx,fz]=sitePoint(site,(left+right)/2,17);
          put(id+"-retaining-"+left,[fx,(toe+y)/2,fz],[right-left,y-toe,.47],"#a39b8c",yaw,"foundation");
        }
        if(rear>0)plazas.push(rect(site,-2.34,15.25,2.34,17.55));
        hardscape.push({site,halfWidth:width,back:10,front:17,access});
        lots.push(site);break;
      }
    }
    return {span,street:spot((span[0]+span[1])/2),lots};
  });
  if(terraces.some(t=>!t.lots.length))return;
  const last=points.at(-1)!;
  const lookX=4446+shift[0],lookZ=-902+shift[1];
  const view:[number,number,number]=[lookX,terrain.surface(lookX,lookZ),lookZ];
  const sign:V3=[4427+shift[0],0,-911+shift[1]];
  const signYaw=-.72;
  const signGround=Array.from({length:22},(_,i)=>{
    const u=i*2-21;
    const x=sign[0]+Math.cos(signYaw)*u,z=sign[2]+Math.sin(signYaw)*u;
    // Also survey the lip directly in front of each letter, toward the bay.
    return Math.max(...[0,2,4,6].map(d=>terrain.surface(x-Math.sin(signYaw)*d,z+Math.cos(signYaw)*d)));
  });
  sign[1]=Math.max(view[1]+1,...signGround)+2.15;
  if(view[1]<last[1]+12||view[1]>last[1]+55||clearRoad(lookX,lookZ)<25)return;
  const viewingSite:TownSite={origin:view,yaw,model:0};
  const approach:V3[]=[last,...([[4484,-913],[4476,-902],[4458,-894],[4448,-890],[4440,-892],[4444,-895.4]] as XZ[]).map(([x,z]):V3=>
    [x+shift[0],terrain.surface(x+shift[0],z+shift[1]),z+shift[1]]),view];
  const trail:V3[]=[last];
  for(let i=1;i<approach.length;i++){
    const a=approach[i-1],b=approach[i],count=Math.ceil(run(a,b)/2);
    if((b[1]-a[1])/run(a,b)>.85||b[1]<=a[1])return;
    for(let j=1;j<=count;j++){
      const p=lerp(a,b,j/count);
      if(Math.abs(p[1]-terrain.surface(p[0],p[2]))>5.5)return;
      trail.push(p);
    }
  }
  works.push({id:"vip-lookout-path",kind:"access",points:trail,halfWidth:1.45,blend:3.6,operation:"cut-fill"});
  const parking:TownSite={origin:last,yaw:Math.atan2(last[2]-points.at(-2)![2],last[0]-points.at(-2)![0]),model:0};
  works.push(pad("vip-lookout-parking",last,parking.yaw,10.5,6.9,6),
    pad("vip-lookout-platform",view,yaw,11,4.5,4));
  const publicPaving=[rect(parking,-8.1,-6.4,10,6.4),rect(viewingSite,-10.7,-4.3,10.7,4.3)];
  for(let s=-6.9;s<=7;s+=2.65)markings.push(rect(parking,s,2.3,s+.075,6.15));
  ribbonPolygons(trail,2.15,true,0,p=>publicPaving.push(p));
  plazas.push(...publicPaving);
  for(let i=1;i<approach.length;i++){
    const a=approach[i-1],b=approach[i],length=run(a,b),rise=b[1]-a[1];
    const steps=Math.ceil(rise/.155),tread=length/steps;
    const heading=Math.atan2(b[2]-a[2],b[0]-a[0]);
    for(let j=0;j<steps;j++){
      const p=lerp(a,b,(j+.5)/steps),top=a[1]+rise*(j+1)/steps+.065;
      put("lookout-tread-"+i+"-"+j,[p[0],top-.13,p[2]],[tread+.018,.26,2.15],"#aaa89a",heading,"stairs");
    }
  }
  const seats=[-6,6];
  for(const u of seats){
    const [x,z]=sitePoint(viewingSite,u,-1.35);
    put("bench-"+u,[x,view[1]+.51,z],[3.2,.23,.64],"#89654b",yaw);
    put("bench-feet-"+u,[x,view[1]+.22,z],[2.6,.42,.27],"#555450",yaw);
  }
  for(const u of [-10,-7.5,-5,-2.5,0,2.5,5,7.5,10]){
    const [x,z]=sitePoint(viewingSite,u,4.1);
    put("lookout-post-"+u,[x,view[1]+.56,z],[.10,1.12,.1],"#333c3a",yaw,"railing");
  }
  for(const y of [.52,1.03]){
    const [x,z]=sitePoint(viewingSite,0,4.1);
    put("lookout-rail-"+y,[x,view[1]+y,z],[20.2,.07,.09],"#333c3a",yaw,"railing");
  }
  const withPads=new Terrain(world.settings,[...world.earthworks,...works]).enableCache();
  for(const p of trail)p[1]=withPads.surface(p[0],p[2]);
  // Letter outlines as solid strokes in the plane of the ridge.
  const glyphs=[
    [[.12,.1,.12,.9],[.88,.1,.88,.9],[.12,.1,.88,.1],[.12,.9,.88,.9]],
    [[.12,.1,.12,.9],[.12,.9,.87,.9],[.12,.5,.81,.5],[.12,.1,.88,.1],[.87,.58,.87,.8],[.88,.18,.88,.42]],
    [[.12,.1,.5,.92],[.88,.1,.5,.92],[.28,.43,.72,.43]],
    [[.14,.9,.14,.1],[.14,.1,.9,.1]],
    [[.12,.1,.5,.92],[.88,.1,.5,.92],[.28,.43,.72,.43]],
  ];
  const signFrame:TownSite={origin:sign,yaw:signYaw,model:0};
  glyphs.forEach((glyph,i)=>{
    const offset=(i-2)*8.3;
    const feet=[offset-2.1,offset+2.1];
    for(const u of feet){
      const [x,z]=sitePoint(signFrame,u,-.36),base=withPads.surface(x,z)-.35;
      const top=sign[1]+2.2;
      if(base<top)put("sign-support-"+i+"-"+u,[x,(base+top)/2,z],[.47,top-base,.49],"#595851",signYaw,"column");
    }
    // Diagonal strokes use the same affine solid representation as sloped stair treads,
    // with thin horizontal slices through a constant-width silhouette.
    for(let row=0;row<52;row++){
      const y=(row+.5)/52,columns:boolean[]=[];
      for(let col=0;col<61;col++){
        const x=(col+.5)/61;
        columns.push(glyph.some(([a,b,c,d])=>segment(x,y,[a,0,b],[c,0,d]).distance<.077));
      }
      for(let col=0;col<columns.length;){
        if(!columns[col]){col++;continue;}
        const first=col;
        while(columns[col])col++;
        const u=offset+7.9*((first+col)/122-.5),[x,z]=sitePoint(signFrame,u,0);
        put("sign-"+i+"-"+row+"-"+first,[x,sign[1]+7.1*y,z],[7.9*(col-first)/61,7.1/52,.50],"#fbf6e9",signYaw,"wall");
      }
    }
  });
  const finalGround=new Terrain(world.settings,[...world.earthworks,...works]).enableCache();
  const edge=(p:V3,nx:number,nz:number,off:number):V3=>{
    const x=p[0]+nx*off,z=p[2]+nz*off;
    return [x,finalGround.surface(x,z),z];
  };
  for(let i=1;i<points.length-1;i+=2){
    if(stations[i]<18||stations[i]>length-13)continue;
    const a=points[i-1],b=points[i+1],d=run(a,b),nx=(b[2]-a[2])/d,nz=(a[0]-b[0])/d;
    const p=points[i],id="road-"+i,turn=radius(a,p,b)<65;
    for(const side of [-1,1]){
      const u=edge(a,nx,nz,side*4.14),v=edge(b,nx,nz,side*4.14),m=lerp(u,v,.5);
      const shoulder=edge(p,nx,nz,side*6.1);
      if(hardscape.some(({access:[,drive,handoff]})=>segment(m[0],m[2],drive,handoff).distance<3.9))continue;
      const rotation=Math.atan2(v[2]-u[2],v[0]-u[0]);
      if(shoulder[1]<m[1]-.75||turn){
        const box:BuildingPart={id:"vip-"+id+"-rail-"+side,kind:"railing",variant:0,center:[m[0],m[1]+.65,m[2]],
          size:[run(u,v)+.045,.25,.22],yaw:rotation,tint:"#a5aaa7",slopeXZ:[(v[1]-u[1])*(v[0]-u[0])/run(u,v)**2,(v[1]-u[1])*(v[2]-u[2])/run(u,v)**2]};
        parts.push(box);
        const pier=edge(p,nx,nz,side*4.15);
        put(id+"-rail-post-"+side,[pier[0],pier[1]+.31,pier[2]],[.13,.67,.13],"#777d79",rotation,"railing");
      }
    }
    if(i%12===1){
      const lamp=edge(p,nx,nz,5.3),rotation=Math.atan2(b[2]-a[2],b[0]-a[0]);
      if(hardscape.some(({access:[,drive,handoff]})=>segment(lamp[0],lamp[2],drive,handoff).distance<4.1))continue;
      put(id+"-lamp-pole",[lamp[0],lamp[1]+2.8,lamp[2]],[.15,5.6,.15],"#3b423f",rotation,"column");
      put(id+"-lamp-head",[lamp[0]-.48*nx,lamp[1]+5.63,lamp[2]-.48*nz],[.28,.13,1.12],"#3b423f",rotation);
      put(id+"-lamp-lens",[lamp[0]-.66*nx,lamp[1]+5.55,lamp[2]-.66*nz],[.23,.04,.55],"#f7dfb0",rotation);
    }
  }
  world.earthworks.push(...works);
  region.roads.push(road);region.models.push(...models);
  // Non-building routes such as the ferry approaches follow the site-indexed walks.
  region.walks.splice(region.sites.length,0,...hardscape.map(l=>l.access));
  region.sites.push(...hardscape.map(l=>l.site));
  region.plazas.push(...plazas);region.furniture.push(...parts);region.markings.push(...markings);
  const paths=corridorDistance([...hardscape.map(l=>({points:l.access,width:5})),{points:trail,width:3}],24);
  region.rocks=region.rocks.filter(rock=>{
    const [x,,z]=rock.origin,buffer=rock.length+1;
    return clearVIP(x,z)>buffer&&paths(x,z)>buffer&&run(view,rock.origin)>13+buffer&&
      hardscape.every(({site,halfWidth})=>run(site.origin,rock.origin)>Math.hypot(halfWidth,15)+buffer);
  });
  region.vipCoast={roadId:align,outlook:view,sign,signYaw,downhill,terraces,hardscape,trail,publicPaving,maxCutFill,minRadius};
}
