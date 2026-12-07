import type {Region} from "./region.ts";
import type {V3} from "./contracts.ts";
import type {CapeWalker} from "./capeCrossingWalkers.ts";
import type {QuayBox} from "./quayVista.ts";
import {ease} from "./quayCab.ts";

export type Place={point:(u:number,h:number,v:number)=>V3;yaw:number};
export function frontage(origin:V3,yaw:number):Place{
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {yaw,point:(u,h,v)=>[origin[0]+c*u-s*v,origin[1]+h,origin[2]+s*u+c*v]};
}
export type Plaque={place:Place;u:number;h:number;v:number;w:number;t:number;text:string;ink:string;ground:string};
export function quayFrontage(region:Region){
  const id=region.sites.findIndex(s=>s.civicParcel==="Cape North Avenue 14-1"),site=region.sites[id];
  const m=site&&region.models[site.model];
  let shops:Place|undefined;
  if(site&&m?.entry){
    const foot=frontage(site.origin,site.yaw).point(m.entry[0],m.entryHeight,m.entry[1]);shops=frontage(foot,site.yaw);
  }
  const stopSite=region.streetFixtures?.stops.find(s=>s.roadId==="cape-core-0--2_1--2"&&Math.abs(s.origin[0]-5858.46)<2);
  const stop=stopSite&&frontage(stopSite.origin,stopSite.yaw);
  const boxes:QuayBox[]=[],signs:Plaque[]=[],actors:CapeWalker[]=[];
  function box(p:Place,u:number,h:number,v:number,w:number,t:number,d:number,tint:string){
    boxes.push({center:p.point(u,h,v),size:[w,t,d],yaw:p.yaw,tint});
  }
  function sign(p:Place,u:number,h:number,v:number,w:number,t:number,text:string,ink:string,ground:string){
    box(p,u,h,v+.062,w+.07,t+.06,.12,ground);signs.push({place:p,u,h,v:v-.004,w,t,text,ink,ground});
  }
  function person(variant:number,p:Place,u:number,v:number,angle:number){
    const actor={variant,position:p.point(u,.012,v),heading:angle-p.yaw,gait:0,moving:false,stage:"waiting"} as CapeWalker;
    actors.push(actor);return actor;
  }
  let barista:CapeWalker|undefined,shopper:CapeWalker|undefined,commuter:CapeWalker|undefined;
  // Anchor the address and fittings in door coordinates so a rotated lot
  // or a change in the ground-floor elevation carries the entrance with it.
  for(const [parcel,title,office] of [
    ["Cape North Avenue 13-2","POMORSKI BIRO",true],
    ["Cape North Avenue 12-2","REZIDENCIJA   BURA",false]
  ] as const){
    const lot=region.sites.find(s=>s.civicParcel===parcel);
    if(!lot)continue;
    const model=region.models[lot.model];
    if(!model?.entry||!model.exit)continue;
    const origin=frontage(lot.origin,lot.yaw).point(model.entry[0],model.entryHeight,model.entry[1]);
    const p=frontage(origin,lot.yaw+Math.atan2(model.exit[0],-model.exit[1]));
    const reach=office?2.74:2.9,half=office?7.9:2.8,top=office?4.17:2.94;
    const metal=office?"#584b3c":"#796855",stone=office?"#b4a58a":"#ddbd96";
    sign(p,0,top-.27,-reach-.12,office?8.6:5.0,.52,title,"#f3dfb2",office?"#263e44":"#57473d");
    for(const side of [-1,1]){
      const u=side*half;
      box(p,u,.22,-reach+.33,.55,.44,.59,stone);
      box(p,u,top/2,-reach+.12,.19,top-.52,.12,metal);
      box(p,side*half*.58,top-.21,-reach*.50,half*.52,.08,.20,"#e4d0aa");
    }
    // The shallow directory shares the forward face of the portico jamb.
    const u=half;
    const jambFace=office?-2.70:-2.15;
    box(p,u,1.36,jambFace-.06,.37,.72,.12,metal);
    sign(p,u,1.53,jambFace-.18,.33,.12,office?"RIVA  13":"RIVA  12","#efe2c6","#3d4847");
    for(let line=0;line<3;line++)
      box(p,u,1.35-line*.10,jambFace-.125,.26-line*.03,.022,.025,stone);
  }
  if(shops){
    const p=shops;
    // Coffee bar and bookshop occupy neighbouring bays of the same ground floor.
    sign(p,4.1,3.12,-.57,4.4,.47,"KAFE   PLIMA","#fff1cf","#824d39");
    sign(p,-4.1,3.12,-.57,4.45,.47,"KNJIŽARA   SOL","#e3ca91","#294845");
    for(const u of [-4.05,4.05])box(p,u,1.56,2.82,4.7,3.12,.12,u<0?"#a38e6e":"#b58261");
    box(p,4,.51,1.26,3.45,1,.7,"#6e5740");box(p,4,1.05,1.26,3.55,.09,.81,"#d4b99b");
    box(p,4.98,1.29,1.24,.71,.41,.44,"#52605b");
    for(const u of [3.25,3.55,3.85])box(p,u,1.145,.99,.12,.11,.12,"#f3dfb7");
    for(const u of [2.7,5.8]){
      box(p,u,.78,-2.05,.88,.075,.66,"#a27751");box(p,u,.39,-2.05,.12,.74,.12,"#49504b");
      for(const dir of [-1,1]){
        box(p,u+dir*.68,.43,-2.05,.44,.085,.46,"#7b674d");box(p,u+dir*.68,.21,-2.05,.24,.41,.29,"#505747");
        box(p,u+dir*.87,.66,-2.05,.065,.41,.45,"#786445");
      }
    }
    box(p,4.2,2.75,-1.1,5.35,.12,1.95,"#ad745b");
    for(let i=0;i<9;i++)box(p,1.76+i*.61,2.82,-1.10,.27,.025,1.95,"#d6c09a");
    const colors=["#9d513d","#445e68","#9a8144","#658273","#ccb391"];
    for(let row=0;row<3;row++){
      const h=.45+row*.57;box(p,-4.1,h,1.02,3.9,.09,.58,"#6f543e");
      for(let i=0;i<17;i++){const ht=.27+((i*7+row*3)%6)*.029;box(p,-5.93+i*.218,h+ht/2+.05,.90,.13+(i%3)*.027,ht,.3,colors[(i*3+row)%colors.length]);}
    }
    barista=person(70,p,4.45,1.94,Math.PI);shopper=person(15,p,-4.6,-1.9,0);
  }
  if(stop){
    sign(stop,0,2.34,-.89,3.8,.30,"RIVA   ·   GRADSKI PREVOZ","#f4e6b8","#384d55");
    sign(stop,1.92,1.35,.4,1.0,.73,"POLASCI","#233e46","#ece1c5");
    box(stop,.88,2.46,-.05,1.8,.035,.18,"#fbe4aa");
    commuter=person(66,stop,1.25,-.9,-.6);person(21,stop,-.87,-.37,Math.PI);
  }
  function act(seconds:number){
    const t=((seconds%24)+24)%24;
    if(shops&&barista){
      const x=ease(t/4)-ease((t-11)/4);barista.position=shops.point(3.15+x*1.65,.015,1.98);
      barista.moving=t<4||t>11&&t<15;barista.heading=(barista.moving?(t<4?Math.PI/2:-Math.PI/2):Math.PI)-shops.yaw;
      barista.walkMetres=2+x*1.65;
    }
    if(shops&&shopper){
      const x=ease((t-4)/4)-ease((t-16)/4);shopper.position=shops.point(-5.2+x*1.5,.015,-1.53);
      shopper.moving=t>4&&t<8||t>16&&t<20;shopper.heading=(shopper.moving?(t<8?Math.PI/2:-Math.PI/2):0)-shops.yaw;
      shopper.walkMetres=1+x*1.5;
    }
    if(stop&&commuter)commuter.heading=-stop.yaw+Math.PI-.8*ease((t-3)/3)+.8*ease((t-15)/2);
  }
  return {id,shops,stop,boxes,signs,actors,act};
}
