import {capeCoreLocal,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import {CAPE_WALK_LIFT,cityWalkWidth,subtract} from "./cityPavement.ts";
import type {Road,V3,World,XZ} from "./contracts.ts";
import {clamp,mix} from "./math.ts";
import {terraceGrade} from "./capeCoreTerraces.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

export const capeGardenCourtsView="cape-garden-courts";
const prefix="cape-garden-courts-";
export const capeGardenCourtSite=(site:TownSite)=>site.civicParcel?.startsWith(prefix)??false;
export type CapeCourtDriveEdge=[a:V3,b:V3,inward:XZ];
const at=capeCorePoint;
const xz=([x,,z]:V3):XZ=>[x,z];
const local=(p:V3)=>capeCoreLocal(xz(p));
const garageBackGap=.14,driveWidth=5.8,turningDepth=9.4;
const mouthHalfWidth=3.75;
const buildingGap=4.5;
const tread=.30,maxRiser=.155,stairWidth=2.10;
const stairSteps=(a:number,b:number)=>Math.ceil(Math.abs(b-a)/maxRiser);
const stairRun=(a:number,b:number)=>stairSteps(a,b)*tread;

type Grade=(u:number,v:number)=>number;
type Strip=(u0:number,u1:number,v0:number,v1:number,y:Grade)=>void;
type Terrace={lo:number;hi:number;y:number};
type Flight={lo:number;hi:number;start:number;end:number;from:number;to:number};

/** Emit horizontal treads with enough room for a landing at each end. */
function flight(start:number,end:number,from:number,to:number,emit:(lo:number,hi:number,y:number)=>void){
  const count=stairSteps(from,to);
  if(!count){emit(Math.min(start,end),Math.max(start,end),from);return;}
  const direction=Math.sign(end-start),run=Math.abs(end-start);
  const approach=Math.max(0,(run-count*tread)/2);
  let u=start;
  for(let i=0;i<=count;i++){
    const v=i===count?end:start+direction*(approach+i*tread);
    if(Math.abs(v-u)>.001)emit(Math.min(u,v),Math.max(u,v),mix(from,to,i/count));
    u=v;
  }
}

/** Street entrances, two continuous vehicle lanes, and separately terraced footpaths. */
export function addCapeGardenCourt(world:World,index:number,garageIndex:number,west:number,east:number,outer:Road,inner:Road,
  access:Road,accessWest:boolean,height:Grade,other?:Road,residenceModels?:number[],parkEdge?:Road){
  const region=world.region!,models=region.models,id=prefix+index;
  const residences=residenceModels??models.flatMap((m,i)=>m.family==="residential"&&m.exit[1]===-1?[i]:[]);
  const garage=models[garageIndex];
  if(!residences.length||!garage)throw Error("Garden Courts need residential and garage catalog models");
  const fronts=[local(outer.points[0])[1]+outer.width/2+cityWalkWidth(outer)+.30,
    local(inner.points[0])[1]-inner.width/2-cityWalkWidth(inner)-.30];
  const middle=(fronts[0]+fronts[1])/2;
  const aprons=region.capeCoreAprons??=[],drives=region.capeCourtDrives??=[];
  const markings=region.capeCourtMarkings??=[];
  const mark=(points:XZ[])=>markings.push(points.map(([u,v])=>xz(at(u,v))));
  const stripe=(u:number,v:number,length:number,width:number,alongU:boolean)=>{
    const du=(alongU?length:width)/2,dv=(alongU?width:length)/2;
    mark([[u-du,v-dv],[u+du,v-dv],[u+du,v+dv],[u-du,v+dv]]);
  };
  function arrow(u:number,v:number,du:number,dv:number){
    const stamp=(points:XZ[])=>mark(points.map(([along,across])=>[u+du*along-dv*across,v+dv*along+du*across]));
    stamp([[-.86,-.10],[.26,-.10],[.26,.10],[-.86,.10]]);
    stamp([[.26,-.40],[.95,0],[.26,.40]]);
  }
  const protectedEdges=region.capeCourtDriveEdges??=[];
  const origin=at(0,0);
  const guard=(a:V3,b:V3,du:number,dv:number)=>{
    const [x,,z]=at(du,dv);
    protectedEdges.push([a,b,[x-origin[0],z-origin[2]]]);
  };
  let serial=0;
  const pave=(target:V3[][],outline:V3[],streetTie:boolean)=>{
    target.push(outline);
    for(let i=1;i<outline.length-1;i++){
      const [a,b,c]=[outline[0],outline[i],outline[i+1]];
      if(Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))>1e-7)
        world.earthworks.push(terraceGrade(id+(streetTie?"-street-paving-":"-slab-")+serial++,a,b,c,.12));
    }
  };
  const strip=(target:V3[][],streetTie=false):Strip=>(u0,u1,v0,v1,y)=>{
    if(u1-u0<.010||v1-v0<.010)return;
    const [a,b,c,d]=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]].map(([u,v])=>at(u,v,y(u,v)));
    pave(target,[a,b,c,d],streetTie);
  };
  const walk=strip(aprons),streetPaving=strip(aprons,true),drive=strip(drives);
  const pad=(site:TownSite,w:number,d:number,floor:number)=>{
    const footprint=([[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]] as XZ[]).map(([u,v])=>sitePoint(site,u,v));
    world.earthworks.push({id:site.civicParcel!,kind:"pad",footprint,points:[[site.origin[0],floor-.11,site.origin[2]]],
      halfWidth:(w+d)/2,halfDepth:(w+d)/2,blend:.22,surfaceStep:1,pavementCeiling:true,buildingPlinth:true,operation:"cut-fill"});
  };
  function street(r:Road,side:number){
    const [u,v0]=local(r.points[0]),[,v1]=local(r.points[1]);
    return {road:r,mouth:u+side*r.width/2,
      y:(v:number)=>mix(r.points[0][1],r.points[1][1],(v-v0)/(v1-v0))};
  }
  const westStreet=accessWest?street(access,1):other?street(other,1):undefined;
  const eastStreet=accessWest?(other?street(other,-1):undefined):street(access,-1);
  const parkStations=(parkEdge?.points??[]).map(p=>({v:local(p)[1],y:p[1]})).sort((a,b)=>a.v-b.v);
  function perimeterPaving(u0:number,u1:number,v0:number,v1:number,side:number){
    const plan=side===1?westStreet:eastStreet,edge=side===1?west:east;
    const a=Math.min(v0,v1),b=Math.max(v0,v1);
    if(side<0&&parkStations.length>=2){
      const knots=[a,...parkStations.map(p=>p.v).filter(v=>v>a+.01&&v<b-.01),b];
      const y=(_u:number,v:number)=>{
        const i=parkStations.findIndex(p=>p.v>=v);
        const end=Math.max(1,i<0?parkStations.length-1:i),[a,b]=parkStations.slice(end-1,end+1);
        return mix(a.y,b.y,clamp((v-a.v)/(b.v-a.v),0,1))+CAPE_WALK_LIFT;
      };
      for(let i=1;i<knots.length;i++)streetPaving(u0,u1,knots[i-1],knots[i],y);
    }else streetPaving(u0,u1,a,b,(_u,v)=>(plan?plan.y(v):height(edge,v))+CAPE_WALK_LIFT);
  }
  const low=westStreet?.y(middle)??height(west,middle),high=eastStreet?.y(middle)??height(east,middle);
  const span=(eastStreet?.mouth??east)-(westStreet?.mouth??west);
  const grade=clamp((high-low)/span,-.112,.112);
  // Both real street thresholds take precedence over a free turning pad.
  const westY=westStreet?low+(west-westStreet.mouth)*(eastStreet?(high-low)/span:grade):high-(eastStreet!.mouth-west)*grade;
  const eastY=eastStreet?high-(eastStreet.mouth-east)*(westStreet?(high-low)/span:grade):low+(east-westStreet!.mouth)*grade;
  const roadway=(u:number)=>mix(westY,eastY,(u-west)/(east-west));
  const bank=garage.depth+garageBackGap/2;
  const threshold=bank+.65;
  const dockWidth=Math.max(5.5,Math.abs(eastY-westY)/(east-west)*(garage.width/2)/.115);
  const lane=bank+dockWidth,edge=lane+driveWidth;
  const gWest=west+turningDepth,gEast=east-turningDepth;
  const garageCount=Math.max(1,Math.floor((gEast-gWest+.55)/(garage.width+.8)));
  const bayLength=(gEast-gWest)/garageCount;
  if(bayLength<garage.width+.18)throw Error("Court is too narrow for a turning pad and a garage row");
  const garages=[];
  for(let i=0;i<garageCount;i++){
    const u=gWest+(i+.5)*bayLength,y=roadway(u);
    garages.push({lo:u-garage.width/2,hi:u+garage.width/2,u,y});
    for(const side of [-1,1]){
      const v=middle+side*(garage.depth/2+garageBackGap/2),yaw=capeCoreYaw+(side===1?Math.PI:0);
      const site:TownSite={origin:at(u,v,y-garage.entryHeight),yaw,model:garageIndex,civicParcel:id+"-garage-"+side+"-"+i};
      region.sites.push(site);
      const door=sitePoint(site,...garage.entry);
      region.walks.push([[door[0],y,door[1]],at(u,middle+side*lane,roadway(u))]);
      pad(site,garage.width+.08,garage.depth+.035,y);
    }
  }
  const gaps:{lo:number;hi:number;westY:number;eastY:number}[]=[];
  for(let i=1;i<garages.length;i++){
    const a=garages[i-1],b=garages[i];
    gaps.push({lo:a.hi,hi:b.lo,westY:a.y,eastY:b.y});
  }
  const recess=bank-1.6;
  // Taper the retaining joint to zero inside the recess, before it meets the asphalt.
  for(const {lo,hi,westY,eastY} of gaps){
    const joint=(lo+hi)/2;
    for(const [a,b,y] of [[lo,joint,westY],[joint,hi,eastY]]){
      walk(a,b,middle-recess,middle+recess,()=>y);
      const tie=(u:number,v:number)=>mix(y,mix(westY,eastY,(u-lo)/(hi-lo)),(Math.abs(v-middle)-recess)/(bank-recess));
      walk(a,b,middle-bank,middle-recess,tie);
      walk(a,b,middle+recess,middle+bank,tie);
    }
  }
  const first=garages[0],last=garages.at(-1)!;
  const before=(u:number)=>mix(roadway(gWest),first.y,(u-gWest)/(first.lo-gWest));
  const after=(u:number)=>mix(last.y,roadway(gEast),(u-last.hi)/(gEast-last.hi));
  drive(gWest,first.lo,middle-bank,middle+bank,before);
  drive(last.hi,gEast,middle-bank,middle+bank,after);
  drive(west,gWest,middle-edge,middle+edge,roadway);
  drive(gEast,east,middle-edge,middle+edge,roadway);
  for(const side of [-1,1]){
    const outer=middle+side*edge;
    guard(at(west,outer,westY),at(east,outer,eastY),0,-side);
    const band=(u0:number,u1:number,d0:number,d1:number,y:Grade)=>
      drive(u0,u1,Math.min(middle+side*d0,middle+side*d1),Math.max(middle+side*d0,middle+side*d1),y);
    band(gWest,gEast,lane,edge,roadway);
    const approach=(from:number,to:number,front:Grade)=>{
      band(from,to,bank,threshold,front);
      band(from,to,threshold,lane,(u,v)=>mix(front(u,v),roadway(u),(Math.abs(v-middle)-threshold)/(lane-threshold)));
    };
    approach(gWest,first.lo,before);
    approach(last.hi,gEast,after);
    for(const {lo,hi,westY,eastY} of gaps)approach(lo,hi,u=>mix(westY,eastY,(u-lo)/(hi-lo)));
    for(const dock of garages){
      // The level threshold and approach are parts of the same asphalt surface.
      const pieces=Math.ceil((dock.hi-dock.lo)/3.3);
      band(dock.lo,dock.hi,bank-.13,bank,()=>dock.y);
      for(let j=0;j<pieces;j++)approach(mix(dock.lo,dock.hi,j/pieces),mix(dock.lo,dock.hi,(j+1)/pieces),()=>dock.y);
      const bays=Math.round(garage.width/3.3);
      for(let j=0;j<=bays;j++){
        const u=clamp(mix(dock.lo,dock.hi,j/bays),dock.lo+.14,dock.hi-.14);
        stripe(u,middle+side*(bank+1.68),1.90,.11,false);
      }
      arrow(dock.u,middle+side*(lane-.98),0,-side);
    }
  }
  for(const [side,plan,turn] of [[1,westStreet,west],[-1,eastStreet,east]] as const){
    const y=roadway(turn),clear=plan?mouthHalfWidth:0;
    const yardEdge=plan?plan.mouth+side*(cityWalkWidth(plan.road)-.05):turn-side*1.75;
    const outerWalk=fronts[0]-.30,innerWalk=fronts[1]+.30;
    perimeterPaving(Math.min(yardEdge,turn),Math.max(yardEdge,turn),outerWalk,middle-clear,side);
    perimeterPaving(Math.min(yardEdge,turn),Math.max(yardEdge,turn),middle+clear,innerWalk,side);
    if(side<0&&parkEdge){
      const curb=local(parkEdge.points[0])[0]-parkEdge.width/2;
      perimeterPaving(yardEdge,curb,parkStations[0].v,parkStations.at(-1)!.v,side);
    }
    // Protect the exposed perimeter, leaving the connection to the street and every bay clear.
    for(const end of [-1,1])guard(at(turn,middle+end*edge,y),at(turn,middle+end*clear,y),side,0);
    if(!plan)continue;
    const half=mouthHalfWidth,join=plan.mouth-.12*side;
    const grade=(u:number,v:number)=>mix(plan.y(v),roadway(turn),(u-plan.mouth)/(turn-plan.mouth));
    drive(Math.min(plan.mouth,turn),Math.max(plan.mouth,turn),middle-half,middle+half,grade);
    drive(Math.min(join,plan.mouth),Math.max(join,plan.mouth),middle-half,middle+half,(_u,v)=>plan.y(v));
    const length=Math.abs(turn-plan.mouth),markU=(turn+plan.mouth)/2;
    stripe(markU,middle,.65*length,.11,true);
    for(const direction of [-1,1])arrow(markU,middle+direction*side*1.72,direction*side,0);
    for(const end of [-1,1]){
      const v=middle+end*half;
      guard(at(plan.mouth,v,plan.y(v)),at(turn,v,y),0,-end);
    }
    const mouth=at(plan.mouth,middle);
    (plan.road.driveways??=[]).push({mouth:xz(mouth),width:half*2,
      shoulders:[[at(plan.mouth,middle-half,plan.y(middle-half)),at(turn,middle-half,y)],
        [at(plan.mouth,middle+half,plan.y(middle+half)),at(turn,middle+half,y)]],
      footprints:[[at(join,middle-half),at(turn,middle-half),at(turn,middle+half),at(join,middle+half)].map(xz)]});
  }

  const mid=(west+east)/2,lower=height(mid,fronts[0])<=height(mid,fronts[1])?0:1;
  for(const [row,side] of [-1,1].entries()){
    const street=row===0?outer:inner,front=fronts[row];
    const modelIndex=residences[(index+row)%residences.length],model=models[modelIndex];
    const entryWest=west+(accessWest?6.6:1.9),entryEast=east-(accessWest?1.9:6.6);
    const reach=entryEast-entryWest,count=Math.floor((reach-.4)/(model.width+buildingGap)),spacing=reach/count;
    const face=front-side*model.depth,edgeV=middle+side*edge,stairV=edgeV+side*stairWidth;
    const stripWalk=(lo:number,hi:number,near:number,far:number,y:Grade)=>walk(lo,hi,Math.min(near,far),Math.max(near,far),y);
    const frontRoadV=local(street.points[0])[1],streetLevel=(u:number)=>height(u,frontRoadV)+CAPE_WALK_LIFT;
    const streetEdge=front+side*.30;
    streetPaving(west,east,Math.min(streetEdge,front),Math.max(streetEdge,front),streetLevel);
    const terrace:Terrace[]=[],entrances:{u:number;y:number}[]=[];
    const passages:[number,number][]=[];
    const homeY=(u:number)=>height(u,front)+CAPE_WALK_LIFT;
    let lo=entryWest,buildingEnd=entryWest;
    for(let i=0;i<count;i++){
      const u=entryWest+(i+.5)*spacing,y=homeY(u);
      const next=i===count-1?y:homeY(u+spacing);
      const boundary=u+spacing/2,run=stairRun(y,next),hi=boundary-run/2;
      if(hi>lo)terrace.push({lo,hi,y});
      flight(hi,boundary+run/2,y,next,(lo,hi,y)=>terrace.push({lo,hi,y}));
      lo=boundary+run/2;
      const site:TownSite={origin:at(u,(face+front)/2,y-model.entryHeight),yaw:capeCoreYaw+(side===1?0:Math.PI),
        model:modelIndex,frontStreet:street.id,civicParcel:id+"-home-"+row+"-"+i};
      region.sites.push(site);
      const [doorU,doorV]=capeCoreLocal(sitePoint(site,...model.entry));
      const door=at(doorU,doorV,y);
      region.walks.push([door,at(doorU,stairV,y)]);
      entrances.push({u:doorU,y});
      pad(site,model.width+.19,model.depth+.25,y);
      if(model.envelope){
        const w=model.width/2,d=model.depth/2;
        let patios:XZ[][]=[[[-w,-d],[w,-d],[w,d],[-w,d]]];
        for(const plate of model.envelope.plates)patios=patios.flatMap(p=>subtract(p,plate));
        // Recesses open straight onto the inner terrace at the threshold level.
        for(const patio of patios)pave(aprons,patio.map(p=>{const [x,z]=sitePoint(site,...p);return [x,y,z];}),false);
      }
      if(Math.abs(doorV-face)<.40)stripWalk(doorU-.87,doorU+.87,face,doorV+side*.04,()=>y);
      passages.push([buildingEnd,u-model.width/2]);
      buildingEnd=u+model.width/2;
    }
    passages.push([buildingEnd,entryEast]);
    // Carry the street grade through each gap to the adjacent courtyard
    // landing. The two sides of a designed stair keep their own heights.
    for(const [start,end] of passages)for(const {lo,hi,y} of terrace){
      streetPaving(Math.max(lo,start),Math.min(hi,end),Math.min(front,face),Math.max(front,face),
        (u,v)=>mix(streetLevel(u),y,(v-front)/(face-front)));
    }

    const flights:Flight[]=[];
    const fit=(end:number,y:number,direction:number,min:number,max:number):Flight|undefined=>{
      let start=end;
      for(let i=0;i<8;i++)start=end-direction*(stairRun(roadway(start),y)+2.8);
      const lo=Math.min(start,end),hi=Math.max(start,end);
      if(lo>=min&&hi<=max&&!flights.some(f=>lo<f.hi&&hi>f.lo))return {lo,hi,start,end,from:roadway(start),to:y};
    };
    if(row===lower){
      for(const [i,dock] of garages.entries()){
        const min=Math.max(entryWest+.12,gWest+i*bayLength+.16);
        const max=Math.min(entryEast-.12,gWest+(i+1)*bayLength-.16);
        const choices=terrace.flatMap(({lo,hi,y})=>{
          if(hi-lo<1.6)return [];
          const a=Math.max(min,lo+.60),b=Math.min(max,hi-.60);
          if(a>b)return [];
          return [fit(b,y,1,min,max),fit(a,y,-1,min,max)].filter((f):f is Flight=>!!f);
        });
        const cost=(f:Flight)=>Math.abs((f.lo+f.hi)/2-dock.u)+.12*(f.hi-f.lo);
        const selected=choices.sort((a,b)=>cost(a)-cost(b))[0];
        if(!selected)throw Error("No lower stair for garage set "+id+"-"+i);
        flights.push(selected);
      }
    }else{
      // The upper row keeps its connections at the ends of the block.
      for(const direction of [1,-1]){
        const options=direction===1?entrances:[...entrances].reverse();
        for(const to of options){
          const selected=fit(to.u,to.y,direction,entryWest+.12,entryEast-.12);
          if(!selected)continue;
          flights.push(selected);
          break;
        }
      }
    }
    if(!flights.length)throw Error("No pedestrian connection between a court and garage lane");
    for(const p of terrace){
      stripWalk(p.lo,p.hi,stairV,face,()=>p.y);
      let pieces=[[p.lo,p.hi]];
      for(const f of flights)pieces=pieces.flatMap(([lo,hi])=>hi<=f.lo||lo>=f.hi?[[lo,hi]]:
        [[lo,Math.min(hi,f.lo)],[Math.max(lo,f.hi),hi]].filter(([lo,hi])=>hi-lo>.01));
      for(const [lo,hi] of pieces)stripWalk(lo,hi,edgeV,stairV,()=>p.y);
    }
    for(const f of flights){
      const d=Math.sign(f.end-f.start),landing=f.start+d*1.35;
      stripWalk(Math.min(f.start,landing),Math.max(f.start,landing),edgeV,stairV,
        (u,v)=>mix(roadway(u),f.from,Math.abs(v-edgeV)/stairWidth));
      flight(landing,f.end,f.from,f.to,(lo,hi,y)=>stripWalk(lo,hi,edgeV,stairV,()=>y));
    }
    // A flat landing and short flight at the ends tie each apartment row
    // directly to its public sidewalk as well as to the courtyard.
    perimeterPaving(west,entryWest-1.85,edgeV,front,1);
    perimeterPaving(entryEast+1.85,east,edgeV,front,-1);
    for(const [lo,hi,y] of [[entryWest-1.85,entryWest,entrances[0].y],
      [entryEast,entryEast+1.85,entrances.at(-1)!.y]]){
      const from=streetLevel((lo+hi)/2),d=Math.sign(stairV-streetEdge);
      const start=stairV-d*Math.min(Math.abs(stairV-streetEdge)*.6,stairRun(from,y)+2.6);
      stripWalk(lo,hi,front,start,streetLevel);
      flight(start,stairV,from,y,(v0,v1,y)=>walk(lo,hi,v0,v1,()=>y));
      stripWalk(lo,hi,stairV,edgeV,()=>y);
    }
  }
}
