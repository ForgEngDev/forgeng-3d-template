import type {V3} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {Plant} from "./planting.ts";
import type {QuayBox} from "./quayVista.ts";
import type {GardenSoil} from "./quayGardens.ts";
import {frontage,type Plaque} from "./quayFrontage.ts";

// These two surveyed plots share their footprints and entrances with the
// lower Cape buildings. Change the site binding so all distance tiers agree.
const tenants=[["G2","M2"],["D3","O2"]] as const;
const rearBuildings=[["G4","I1"],["D1","H1"]] as const;
export function fitAvenueCorners(region?:Region){
  if(!region)return false;
  let fitted=false;
  for(const [parcel,source] of [...tenants,...rearBuildings]){
    const site=region.sites.find(s=>s.civicParcel===parcel);
    const donor=region.sites.find(s=>s.civicParcel===source);
    if(!site||!donor)continue;
    const a=region.models[site.model],b=region.models[donor.model];
    if(!a||!b||a.width!==b.width||a.depth!==b.depth||a.entryHeight!==b.entryHeight||
      Math.hypot(a.entry[0]-b.entry[0],a.entry[1]-b.entry[1])>.15)continue;
    site.model=donor.model;
    fitted=true;
  }
  return fitted;
}

function avenue(region?:Region){
  const road=region?.roads.find(r=>r.id==="cape-core-1-1_2-1");
  if(!road)return;
  const [a,b]=road.points,yaw=Math.atan2(b[2]-a[2],b[0]-a[0]);
  return {...frontage(a,yaw),origin:a,grade:(b[1]-a[1])/Math.hypot(b[2]-a[2],b[0]-a[0])};
}

export function avenueCamera(region:Region){
  const street=avenue(region);
  if(!street)return;
  const {point}=street;
  return (seconds:number)=>{
    if(seconds>=20)return {eye:point(23,4.4,3),look:point(32,3,-22)};
    if(seconds>=10)return {eye:point(-5,9,-7),look:point(-29,5,22)};
    return {eye:point(-59,18,1),look:point(51,2,.2)};
  };
}

export function avenueCanopy(region:Region|undefined,plants:Plant[]){
  const street=avenue(region);
  if(!street)return plants;
  const c=Math.cos(street.yaw),s=Math.sin(street.yaw);
  return plants.map<Plant>(p=>{
    if(p.kind!=="palm"&&p.kind!=="hornbeam")return p;
    const x=p.origin[0]-street.origin[0],z=p.origin[2]-street.origin[2];
    const u=c*x+s*z,v=-s*x+c*z;
    if(u< -90||u>155||Math.abs(u)<12||Math.abs(u-106)<12||
      Math.abs(v)<9.5||Math.abs(v)>14)return p;
    const wave=Math.cos(u*.071);
    if(v>0&&wave<.58)return {...p,scale:Math.max(p.scale,9.5+wave)};
    return {...p,kind:wave>.30?"oak":"hornbeam",scale:12.8+1.8*Math.sin(u*.115)+1.4*wave};
  });
}

export function avenueFronts(region:Region){
  const groups:QuayBox[][]=[],signs:Plaque[]=[],plants:Plant[]=[];
  for(const [parcel] of tenants){
    const site=region.sites.find(s=>s.civicParcel===parcel);
    if(!site)continue;
    const model=region.models[site.model],place=frontage(site.origin,site.yaw);
    const boxes:QuayBox[]=[],front=-model.depth/2,level=model.entryHeight;
    groups.push(boxes);
    function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:string,pitch=0){
      boxes.push({center:place.point(x,level+y,z),size:[w,h,d],yaw:place.yaw,tint,pitch});
    }
    const market=parcel==="G2",roof=model.skyline.reduce((top,p)=>
      p.id.startsWith("weather-roof:")?Math.max(top,p.center[1]+p.size[1]/2-level):top,0);
    if(!roof)continue;
    if(market){
      // Rear storey with a recessed ribbon of glazing under its eaves.
      box(2,roof+1.5,4,21,3,11,"#baab93");
      box(2,roof+3.57,4,20.6,1.14,10.65,"#4b6871");
      box(2,roof+4.23,4,22,.24,11.9,"#e8d8bb");
      for(const x of [-7,-2,3,8,11])box(x,roof+3.57,-1.36,.16,1.14,.15,"#b5aea0");
      for(const x of [-10,0,10]){
        box(x,3.22,front-1.16,9.7,.14,2.55,"#b96f4a",-.11);
        box(x,2.98,front-2.41,9.7,.22,.10,"#854a38");
      }
      // Produce counters sit in the shade, leaving a passage to the door.
      for(const x of [-6.8,6.8]){
        box(x,.50,front-1.05,4.65,.84,.80,"#765741");
        box(x,.93,front-1.14,4.87,.12,1.02,"#c9aa7e");
        for(let tray=0;tray<5;tray++){
          const u=x+(tray-2)*.92;
          box(u,1.02,front-1.15,.84,.13,.84,"#725943");
          for(let row=0;row<2;row++)
            box(u+.04*row,1.12+.045*row,front-1.43+row*.33,.69-.06*row,.13,.26,
              ["#a54836","#c8893e","#8d9b53","#d5b268","#778f4d"][tray],-.1);
        }
      }
      box(0,2.98,front-2.5,8.9,.56,.16,"#354d43");
    }else{
      // A recessed entrance under a stone portico. Pillars flank the door.
      box(0,3.87,front-1.45,15,.40,3.1,"#d7c8ae");
      for(const x of [-7,7])box(x,1.84,front-2.65,.45,3.68,.55,"#ab9c83");
      box(0,3.88,front-3.06,8.2,.54,.14,"#485b63");
      for(const x of [-5.35,4.5]){
        box(x,.34,front+.85,1.9,.62,.95,"#a58966");
        box(x,1.26,front+1.04,1.45,1.25,.13,x<0?"#a06248":"#607d76");
        box(x,1.28,front+.95,.84,.55,.09,"#ddca9c");
      }
      // Side delivery door with a louvred upper panel and projecting lintel.
      const side=model.width/2;
      box(side+.08,1.37,3,.19,2.74,2.2,"#506663");
      box(side+.46,2.91,3,.96,.20,2.85,"#abada0");
      for(let i=0;i<5;i++)box(side+.21,1.63+i*.17,3,.13,.07,1.88,"#354c4b");
    }
    for(const x of [-10,-5]){
      box(x,roof+.59,4,2.65,1.18,1.9,"#8f9893");
      for(let j=0;j<5;j++)box(x-.9+j*.43,roof+1.2,4,.17,.10,1.63,"#4e5a58");
    }
    for(const side of [-1,1]){
      const u=side*(market?13:11.5),v=front-1.9;
      box(u,.23,v,5.4,.46,1.55,market?"#aa8d74":"#999587");
      box(u,.47,v,5.14,.045,1.31,"#564735");
      for(let i=0;i<4;i++)plants.push({kind:i===1?"oleander":"scrub",
        origin:place.point(u-1.85+i*1.22,level+.50,v+.13*Math.sin(i+side)),
        yaw:i*2.4+side,scale:1.2+.25*Math.cos(i*side),dryness:.14});
    }
    signs.push({place,u:0,h:level+(market?2.98:3.88),v:front-(market?2.595:3.15),
      w:market?8.7:7.95,t:.49,text:market?"GRADSKA PIJACA":"ATELJE   SOL",ink:"#faf0d5",ground:market?"#354d43":"#485b63"});
  }
  return {groups,signs,plants};
}

// The repair and iron covers follow the surveyed longitudinal grade. All
// patches share the existing paving mesh, with no new transparent layers.
export function avenueRoadDetail(region:Region,ground:GardenSoil){
  const street=avenue(region);
  if(!street)return;
  const ring=(points:number[][],shade:number,lift:number)=>{
    const base=ground.positions.length/3;
    for(const [u,v] of points){
      ground.positions.push(...street.point(u,street.grade*u+lift,v));
      ground.colors.push(shade,shade*.98,shade*.95,1);
    }
    for(let i=1;i<points.length-1;i++)ground.indices.push(base,base+i,base+i+1);
  };
  ring([[17,7.72],[27,7.83],[28.2,6.32],[26.8,5.91],[17.3,6.12]],.096,.035);
  for(const [u,v] of [[20,6.8],[43,-5.6],[66,7.1]]){
    for(const [r,tint,lift] of [[.42,.077,.041],[.35,.104,.046]]){
      ring(Array.from({length:16},(_,i)=>[u+r*Math.cos(i*Math.PI/8),v-r*Math.sin(i*Math.PI/8)]),tint,lift);
    }
  }
  for(const lane of [-6.1,5.7])for(const side of [-.78,.78]){
    const v=lane+side;
    ring([[14,v+.05],[24,v+.13],[38,v+.04],[32,v-.06],[19,v-.09]],.069,.027);
  }
}
