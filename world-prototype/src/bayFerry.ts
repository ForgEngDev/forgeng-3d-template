import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {Road,V3,World,XZ} from "./contracts.ts";
import {clamp,segment} from "./math.ts";
import type {Terrain} from "./terrain.ts";
import {localPoint} from "./townPlan.ts";

export interface FerryTerminal {
  name:string;
  roadId:string;
  /** From the public street to the landward end of the boarding pier. */
  access:V3[];
  quay:V3;
  berth:V3;
  market?:{side:-1|1;start:number;end:number};
}
export interface BayFerry {terminals:[FerryTerminal,FerryTerminal];water:number}
const berthClearance=13.5, deckWidth=10, deckHeight=1.65;
const span=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const between=(a:V3,b:V3,f:number):V3=>[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1]),a[2]+f*(b[2]-a[2])];
const shift=(p:V3,dx:number,dz:number,d:number):V3=>[p[0]+dx*d,p[1],p[2]+dz*d];

interface Bank {land:V3;quay:V3;berth:V3}
function findBank(t:Terrain,wet:V3,landward:XZ):Bank|undefined {
  const [dx,dz]=landward,sea=t.settings.water;
  const point=(d:number)=>shift(wet,dx,dz,d);
  let land:V3|undefined,quay:V3|undefined;
  for(let d=0;d<=120;d+=3){
    const p=point(d),h=t.surface(p[0],p[2]);
    if(h>=sea+deckHeight){land=[p[0],h+.052,p[2]];break;}
  }
  for(let d=0;d>=-120;d-=3){
    const p=point(d);
    if(t.surface(p[0],p[2])<=sea-2.3){quay=[p[0],sea+deckHeight,p[2]];break;}
  }
  if(!land||!quay||span(land,quay)<4||span(land,quay)>150)return;
  const berth=shift(quay,-dx,-dz,berthClearance);
  berth[1]=sea;
  return {land,quay,berth};
}

function clearSailing(t:Terrain,a:Bank,b:Bank,bridges:[V3,V3,number][]) {
  const n=Math.ceil(span(a.berth,b.berth)/12),s=span(a.berth,b.berth);
  if(s<90||s>3000)return false;
  const nx=(b.berth[2]-a.berth[2])/s,nz=(a.berth[0]-b.berth[0])/s;
  for(let i=0;i<=n;i++){
    const p=between(a.berth,b.berth,i/n);
    for(const side of [-5,0,5]){
      const x=p[0]+side*nx,z=p[2]+side*nz;
      if(t.surface(x,z)>t.settings.water-1.8 || t.landscape.waterAt(x,z)>t.settings.water+.2)return false;
    }
    if(bridges.some(([from,to,width])=>segment(p[0],p[2],from,to).distance<width/2+10))return false;
  }
  return true;
}

function streetTies(roads:Road[],land:V3) {
  return roads.flatMap(r=>{
    const ties:{point:V3;roadId:string;distance:number}[]=[];
    for(let i=1;i<r.points.length;i++){
      if(r.bridges?.some(([a,b])=>i>a&&i<=b) || r.tunnels?.some(([a,b])=>i>a&&i<=b))continue;
      const a=r.points[i-1],b=r.points[i],nearest=segment(land[0],land[2],a,b);
      if(nearest.distance>850)continue;
      for(const f of new Set([nearest.t,0,1])){
        const point=between(a,b,f);
        ties.push({point,roadId:r.id,distance:span(land,point)});
      }
    }
    return ties;
  }).sort((a,b)=>a.distance-b.distance);
}

/** Survey the entire pedestrian connection, including the grading under the
 * public street. Several approaches around a block can reach the same quay. */
function landAccess(t:Terrain,roads:Road[],bank:Bank,world:World) {
  const sites=world.region!.sites.filter(site=>span(bank.land,site.origin)<1000).map(site=>({
    site,model:world.region!.models[site.model],
  }));
  const tried=new Set<string>(),ties=streetTies(roads,bank.land);
  const pierLength=span(bank.land,bank.quay);
  // Line up with the open landward end. A lateral approach to the landing can
  // otherwise run directly into the handrail even when the ground is clear.
  const approach=shift(bank.land,(bank.quay[0]-bank.land[0])/pierLength,(bank.quay[2]-bank.land[2])/pierLength,-7);
  for(const tie of ties){
    if(tried.size>=24)break;
    const {point,roadId,distance}=tie,k=Math.round(point[0]/10)+','+Math.round(point[2]/10);
    if(distance<2||distance>800||tried.has(k))continue;
    tried.add(k);
    const approachLength=span(point,approach);
    if(approachLength<1)continue;
    const dx=(approach[0]-point[0])/approachLength,dz=(approach[2]-point[2])/approachLength;
    const nearby=sites.filter(({site,model})=>segment(site.origin[0],site.origin[2],point,bank.land).distance<100+Math.hypot(model.width,model.depth)/2);
    for(const lateral of [0,25,-25,55,-55,90,-90]){
      const mid=shift(between(point,approach,.48),-dz,dx,lateral);
      const path:V3[]=[];
      let valid=true;
      for(const [a,b] of [[point,mid],[mid,approach],[approach,bank.land]]){
        const steps=Math.max(1,Math.ceil(span(a,b)/5));
        for(let i=path.length?1:0;i<=steps;i++){
          const p=between(a,b,i/steps),x=p[0],z=p[2];p[1]=t.surface(x,z)+.052;
          const prev=path.at(-1);
          if(p[1]<t.waterLevel(x,z)+.38 || prev && Math.abs(prev[1]-p[1])>.235*span(prev,p)+.02 ||
             nearby.some(({site,model})=>{
               if(Math.abs(x-site.origin[0])+Math.abs(z-site.origin[2])>model.width+model.depth+6)return false;
               const [u,v]=localPoint(site,x,z);
               return Math.abs(u)<model.width/2+2.1 && Math.abs(v)<model.depth/2+2.1;
             })){valid=false;break;}
          path.push(p);
        }
        if(!valid)break;
      }
      if(valid)return {roadId,access:path};
    }
  }
}

export function planBayFerry(world:World,t:Terrain):BayFerry|undefined {
  const region=world.region,cape=region?.settlements?.find(s=>s.id==="cape"),terraces=region?.settlements?.find(s=>s.id==="terraces");
  if(!region||!cape||!terraces)return;
  const first=cape.focus,last=terraces.center,len=span(first,last);
  if(len<150||len>6000)return;
  const dx=(last[0]-first[0])/len,dz=(last[2]-first[2])/len;
  const localRoads=[cape,terraces].map(city=>region.roads.filter(r=>r.id.startsWith(city.id+"-")));
  if(localRoads.some(roads=>!roads.length))return;
  const bridges:[V3,V3,number][]=[];
  for(const road of region.roads)for(const [start,end] of road.bridges??[])for(let i=start+1;i<=end;i++)
    bridges.push([road.points[i-1],road.points[i],road.width]);
  const candidates:[Bank[],Bank[]]=[[],[]];
  for(let offset=-768;offset<=768;offset+=32){
    const start=shift(first,-dz,dx,offset);let near:V3|undefined,lastWet:V3|undefined;
    for(let run=-180;run<=len+220;run+=16){
      const p=shift(start,dx,dz,run);
      if(t.surface(p[0],p[2])<=t.settings.water){
        near??=p;lastWet=p;continue;
      }
      if(near && lastWet && span(near,lastWet)>125){
        const a=findBank(t,near,[-dx,-dz]),b=findBank(t,lastWet,[dx,dz]);
        if(a&&b){candidates[0].push(a);candidates[1].push(b);}
      }
      near=lastWet=undefined;
    }
  }
  // Each landfall has its own street frontage. Pairing them independently lets
  // the line cross obliquely where a cliff blocks the road on one side.
  const reachable=candidates.map((banks,i)=>banks.flatMap(bank=>{
    const link=landAccess(t,localRoads[i],bank,world);
    return link?[{bank,stop:{name:i===0?"Kej na rtu":"Terasni kej",quay:bank.quay,berth:bank.berth,...link}}]:[];
  }));
  const routes=reachable[0].flatMap(a=>reachable[1].map(b=>({a,b,cost:span(a.bank.quay,b.bank.quay)
    +.55*span(a.bank.land,first)+.4*span(b.bank.land,last)+span(a.stop.access[0],a.bank.land)+span(b.stop.access[0],b.bank.land)})));
  for(const {a,b} of routes.sort((one,two)=>one.cost-two.cost)){
    const len=span(a.bank.quay,b.bank.quay),ux=(b.bank.quay[0]-a.bank.quay[0])/len,uz=(b.bank.quay[2]-a.bank.quay[2])/len;
    if(dx*ux+dz*uz<.82)continue;
    const bow=(bank:Bank,sign:number):Bank=>({...bank,berth:[bank.quay[0]+sign*ux*berthClearance,t.settings.water,bank.quay[2]+sign*uz*berthClearance]});
    const from=bow(a.bank,1),to=bow(b.bank,-1);
    if(clearSailing(t,from,to,bridges)){
      const terminal:FerryTerminal={...b.stop,berth:to.berth};
      terminal.market=marketCourt(terminal,t);
      return {water:t.settings.water,terminals:[{...a.stop,berth:from.berth},terminal]};
    }
  }
}

// A wider pier apron holds the morning market and leaves a continuous
// boarding aisle. Use the side with enough clearance above the sloping bank.
function marketCourt(terminal:FerryTerminal,t:Terrain):FerryTerminal["market"] {
  const land=terminal.access.at(-1)!,quay=terminal.quay,len=span(land,quay);
  const start=Math.max(1,len-31),end=len-2,dx=(quay[0]-land[0])/len,dz=(quay[2]-land[2])/len;
  if(end-start<12)return;
  for(const side of [-1,1] as const){
    let clear=true;
    for(let u=start;u<end+2;u+=2)for(const v of [5,9,13]){
      const p=shift(shift(land,dx,dz,Math.min(u,end)),-dz,dx,v*side);
      if(t.surface(p[0],p[2])>land[1]+(quay[1]-land[1])*u/len-.2)clear=false;
    }
    if(clear)return {side,start,end};
  }
}

export function ferryFloor(ferry:BayFerry|undefined,x:number,z:number) {
  for(const terminal of ferry?.terminals??[]){
    const a=terminal.access.at(-1)!,b=terminal.quay;
    const bounds=terminal.market?14:deckWidth;
    if(x<Math.min(a[0],b[0])-bounds||x>Math.max(a[0],b[0])+bounds||z<Math.min(a[2],b[2])-bounds||z>Math.max(a[2],b[2])+bounds)continue;
    const run=span(a,b),dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run;
    const along=(x-a[0])*dx+(z-a[2])*dz,across=(z-a[2])*dx-(x-a[0])*dz;
    const court=terminal.market;
    const onCourt=court && along>=court.start && along<=court.end && across*court.side>=deckWidth/2 && across*court.side<=13;
    if(along>=0 && along<=run && (Math.abs(across)<=deckWidth/2||onCourt))return a[1]+(b[1]-a[1])*along/run;
  }
  return -Infinity;
}

export function furnishTerminals(ferry:BayFerry,parts:BuildingPart[],t:Terrain) {
  for(const [idx,terminal] of ferry.terminals.entries()){
    const a=terminal.access.at(-1)!,b=terminal.quay,len=span(a,b),dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
    const yaw=Math.atan2(dz,dx),slope=(b[1]-a[1])/len;
    const box=(id:string,u:number,h:number,v:number,size:V3,tint:string,shear=0)=>{
      parts.push({id:"ferry-"+idx+"-"+id,kind:"paving",variant:0,tint,yaw,shearYx:shear,size,
        center:[a[0]+u*dx-v*dz,a[1]+u*slope+h,a[2]+u*dz+v*dx]});
    };
    box("pier",len/2,-.24,0,[len,.48,deckWidth],"#b5a487",slope);
    const frames=Math.max(1,Math.ceil(len/7)),court=terminal.market;
    for(let i=0;i<=frames;i++){
      const u=.4+i*(len-.8)/frames;
      for(const sign of [-1,1]){
        const v=(deckWidth/2-.33)*sign,x=a[0]+u*dx-v*dz,z=a[2]+u*dz+v*dx;
        const pile=Math.max(.8,a[1]+u*slope-t.surface(x,z)+.35);
        box("pile",u,-pile/2,v,[.46,pile,.46],"#535652");
        if(!court||sign!==court.side||u<court.start||u>court.end)box("stanchion",u,.54,v,[.13,1.08,.13],"#43666b");
      }
    }
    for(const sign of [-1,1])for(const h of [.56,1.09]){
      const runs=court&&sign===court.side?[[.35,court.start],[court.end,len-.35]]:[[.35,len-.35]];
      for(const [from,to] of runs)box("rail",(from+to)/2,h,(deckWidth/2-.33)*sign,[to-from,.085,.085],"#6a7577",slope);
    }
    const shelter=Math.min(9,len*.65),u=len-shelter/2-1.3;
    box("shelter-roof",u,3.45,2.1,[shelter,.27,4.15],"#286873",slope);
    for(const o of [-1,1])for(const v of [.55,3.67])box("column",u+o*(shelter/2-.35),1.66,v,[.16,3.32,.16],"#d1cec0");
    box("bench",u,.46,3.18,[shelter*.7,.19,.56],"#966c4a");
    box("bench-back",u,.76,3.40,[shelter*.7,.6,.11],"#966c4a");
    for(const side of [-1,1])box("bollard",len-.9,.23,side*3.65,[.48,.46,.48],"#bb8441");
    if(court){
      const {start,end,side}=court,mid=(start+end)/2,length=end-start;
      box("market-apron",mid,-.24,side*9,[length,.48,8],"#b5a487",slope);
      const rows=Math.max(2,Math.ceil(length/7));
      for(let i=0;i<=rows;i++){
        const at=start+.25+i*(length-.5)/rows,v=side*12.65,x=a[0]+at*dx-v*dz,z=a[2]+at*dz+v*dx;
        const pile=Math.max(.8,a[1]+at*slope-t.surface(x,z)+.35);
        box("market-pile",at,-pile/2,v,[.42,pile,.42],"#535652");
        box("market-post",at,.53,v,[.13,1.06,.13],"#43666b");
      }
      for(const h of [.55,1.08]){
        box("market-rail",mid,h,side*12.65,[length,.09,.09],"#6a7577",slope);
        for(const at of [start+.15,end-.15])box("market-end-rail",at,h,side*9,[.09,.09,7.6],"#6a7577");
      }
      const stands=Math.min(3,Math.floor(length/6));
      for(let i=0;i<stands;i++){
        const at=start+(i+.5)*length/stands,accent=["#b35540","#428879","#bc8733"][i];
        for(const offset of [-1.57,1.57])for(const v of [8.85,11.75])box("stall-post",at+offset,1.32,v*side,[.09,2.64,.09],"#795d40");
        for(let strip=0;strip<7;strip++){
          const center=at+(strip-3)*.54,cloth=strip%2===0?accent:"#e8dbc2";
          box("awning",center,2.70,side*10.26,[.54,.12,3.55],cloth);
          box("awning-valance",center,2.54,side*8.51,[.54,.26,.07],cloth);
        }
        box("stall-counter",at,.49,side*9.15,[3.10,.98,.76],"#876443");
        for(let crate=-1;crate<=1;crate++){
          box("crate",at+crate*.88,1.08,side*9.15,[.78,.20,.57],"#ae865a");
          box("produce",at+crate*.88,1.19,side*9.15,[.65,.09,.45],["#a4aa52","#b15e42","#bb9851"][crate+1]);
        }
      }
    }
  }
}

/** The double-ended boat keeps its heading at both docks. A short acceleration
 * and braking phase bracket a constant-speed passage. */
export function ferryPose(ferry:BayFerry,seconds:number) {
  const [a,b]=ferry.terminals.map(t=>t.berth),distance=span(a,b),speed=7.2;
  const ramp=Math.min(13,distance/(2*speed)),cross=distance/speed+ramp,dwell=22,half=dwell+cross,period=2*half;
  const clock=((seconds%period)+period)%period,reverse=clock>=half,phase=clock-(reverse?half:0),moving=phase-dwell;
  const run=moving<=0?0:moving<ramp?speed*moving*moving/(2*ramp):
    moving<=cross-ramp?speed*(moving-ramp/2):distance-speed*(cross-moving)**2/(2*ramp);
  const f=clamp(run/distance,0,1),point=between(a,b,reverse?1-f:f);
  const underway=clamp(Math.min(moving,cross-moving)/ramp,0,1);
  point[1]=ferry.water+.09+.10*underway*Math.sin(seconds*1.6);
  const dockedAt:0|1|undefined=moving<=0?(reverse?1:0):undefined;
  return {point,yaw:Math.atan2(b[2]-a[2],b[0]-a[0]),dockedAt,boarding:dockedAt!==undefined,period,half};
}
