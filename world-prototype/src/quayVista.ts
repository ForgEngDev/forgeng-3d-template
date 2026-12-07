import type {Region} from "./region.ts";
import type {V3} from "./contracts.ts";

export type BalconyPart = "front-slab"|"front-rail"|"side-slab"|"side-rail";
export interface QuayBox {center:V3; size:V3; yaw:number; pitch?:number; tint:string; balcony?:BalconyPart}

const properties=[[6028,-225],[5926,-252],[5808,-284]];
export function quayView(region:Region,id="riva"){
  if(id==="riva-tour")id="riva";
  if(id!=="riva"){
    const anchor=properties[["riva-hotel","riva-office","riva-residence"].indexOf(id)];
    if(!anchor)return;
    const site=region.sites.find(s=>Math.hypot(s.origin[0]-anchor[0],s.origin[2]-anchor[1])<2);
    if(!site)return;
    const model=region.models[site.model],roof=model.skyline.reduce((h,p)=>Math.max(h,p.center[1]+p.size[1]/2),0);
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    const at=(x:number,y:number,z:number):V3=>[site.origin[0]+c*x-s*z,site.origin[1]+y,site.origin[2]+s*x+c*z];
    return {point:at(model.width*.72,roof*.85,-model.depth/2-23),ahead:at(0,roof*.75,-model.depth/2)};
  }
  const terminal=region.ferry?.terminals[1];
  if(!terminal)return;
  const q=terminal.quay,a=terminal.access.at(-1)!,length=Math.hypot(a[0]-q[0],a[2]-q[2]);
  if(length<1)return;
  const along=Math.min(7,length*.45),side=terminal.market?10.8*terminal.market.side:2.3;
  const dx=(a[0]-q[0])/length,dz=(a[2]-q[2])/length;
  const point:V3=[q[0]+along*dx+side*dz,q[1]+(a[1]-q[1])*along/length,q[2]+along*dz-side*dx];
  const city=region.settlements?.find(c=>c.id==="cape");
  if(!city)return;
  const bearing=Math.atan2(city.center[0]+104-point[0],city.center[2]-94-point[2]);
  const ahead:V3=[point[0]+350*Math.sin(bearing),point[1]+12.7,point[2]+350*Math.cos(bearing)];
  return {point,ahead};
}

export function quayTour(region:Region){
  const bay=quayView(region);
  const lots=properties.map(([x,z])=>region.sites.find(s=>Math.hypot(s.origin[0]-x,s.origin[2]-z)<2));
  if(!bay||lots.some(site=>!site))return;
  const at=(index:number,x:number,y:number,z:number):V3=>{
    const site=lots[index]!,c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    return [site.origin[0]+c*x-s*z,site.origin[1]+y,site.origin[2]+s*x+c*z];
  };
  const bayEye:V3=[bay.point[0],bay.point[1]+11,bay.point[2]];
  const shots=[
    {t:0,eye:bayEye,look:at(1,0,32,0)},
    {t:7,eye:at(1,115,130,-410),look:at(1,-22,22,0)},
    {t:13,eye:at(2,-29,41,-63),look:at(2,0,15,-5)},
    {t:18,eye:at(1,12,42,-36),look:at(0,-8,18,-8)},
    {t:22,eye:at(0,-11,3.8,-31),look:at(0,0,2.5,-13)},
    {t:26,eye:at(1,30,5,-23),look:at(1,1,3,-13)},
    {t:30,eye:at(1,4.8,2.05,-19.4),look:at(1,1.7,1.9,-13.94)}
  ];
  return (seconds:number)=>{
    const i=shots.findIndex(shot=>shot.t>=seconds),end=i<0?shots.length-1:Math.max(1,i);
    const a=shots[end-1],b=shots[end],u=Math.min(1,Math.max(0,(seconds-a.t)/(b.t-a.t)));
    const t=u*u*(3-2*u);
    const mix=(p:V3,q:V3):V3=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t];
    return {eye:mix(a.eye,b.eye),look:mix(a.look,b.look)};
  };
}

// Three commissioned elevations on existing Cape lots. The cores, entrances
// and glazed bays remain in place. Additions are grouped by building for culling.
export function quayElevations(region:Region,updated=true):QuayBox[][]{
  return properties.map(([x,z],style)=>{
    const site=region.sites.find(s=>Math.hypot(s.origin[0]-x,s.origin[2]-z)<2);
    if(!site)return [];
    const model=region.models[site.model];
    if(!model||model.floors<5)return [];
    const roof=model.skyline.filter(p=>p.id?.startsWith("weather-roof:"))
      .reduce((h,p)=>Math.max(h,p.center[1]+p.size[1]/2),0);
    if(!roof)return [];
    const cs=Math.cos(site.yaw),sn=Math.sin(site.yaw),w=model.width,d=model.depth;
    const boxes:QuayBox[]=[];
    const add=(u:number,h:number,v:number,sx:number,sy:number,sz:number,tint:string,pitch=0,balcony?:BalconyPart)=>{
      boxes.push({center:[site.origin[0]+cs*u-sn*v,site.origin[1]+h,site.origin[2]+sn*u+cs*v],
        size:[sx,sy,sz],yaw:site.yaw,pitch,tint,balcony});
    };
    const cream="#e1cdb1",slate="#536367",stone="#ccc2b0",clay="#ac7358";
    // Center the portico on the actual door. Its jambs sit beyond the swing
    // and the glazing is still the building's original street glazing.
    const portal=(across:number,out:number,h:number,width:number,height:number,depth:number,color:string)=>{
      if(!updated||!model.entry||!model.exit)return;
      const [doorX,doorZ]=model.entry,[outX,outZ]=model.exit;
      add(doorX-outZ*across+outX*out,model.entryHeight+h,doorZ+outX*across+outZ*out,
        outX?depth:width,height,outX?width:depth,color);
    };
    if(style===0){ // Sea-facing hotel galleries with deep end returns and a shaded roof terrace.
      portal(0,2.55,3.24,12,.28,5.3,cream);
      portal(0,5.13,3.13,12,.24,.13,"#9a7053");
      for(const side of [-1,1])portal(side*5.72,4.7,1.55,.30,3.1,.48,stone);
      if(updated){
        add(0,roof+1.45,d*.23,w*.58,2.9,d*.27,stone);
        add(0,roof+3.55,d*.29,w*.32,1.3,d*.14,cream);
      }
      const storey=(roof-.25)/model.floors,bays=Math.max(2,Math.round(w/5.5)),bay=w/bays;
      for(let i=1;i<model.floors;i++){
        const y=.25+i*storey;
        add(0,y,-d/2-1.05,w+3,.34,2.6,cream,0,"front-slab");
        add(0,y+.58,-d/2-2.28,w+3,.82,.18,stone,0,"front-rail");
        for(const sign of [-1,1])add(sign*(w/2+1.4),y+.58,-d/2-1.1,.18,.82,2.45,stone);
        for(let b=0;b<bays;b++){
          const start=-w/2+b*bay;
          // Slatted privacy screens between adjoining balconies. The gaps
          // let the afternoon sun reach the gallery from the side.
          if(b>0&&b%2===1){
            for(let slat=0;slat<5;slat++)
              add(start,y+1.16,-d/2-.34-.33*slat,.12,1.98,.21,"#9c7658");
          }
          const pattern=(i*7+b*3+i*b)%11;
          if(pattern>4)continue;
          const reach=pattern<2?1.96:1.24,cloth=pattern%2?"#b66d4e":"#d5b78b";
          const top=y+Math.min(storey-.35,2.72);
          add(start+bay/2,top,-d/2-.12-reach/2,bay*.84,.11,reach,cloth);
          add(start+bay/2,top-.12,-d/2-.12-reach+.045,bay*.84,.14,.09,cloth);
        }
      }
      for(const side of [-1,1]){
        const z=-d*.19+side*d*.20;
        for(const u of [-.42,0,.42])add(u*w,roof+1.55,z,.34,3.1,.34,slate);
        add(0,roof+3.25,z,w*.94,.30,.34,cream);
      }
      const blades=Math.max(4,Math.round(w*.94/1.35));
      for(let k=0;k<blades;k++)add(((k+.5)/blades-.5)*w*.94,roof+3.52,-d*.19,.31,.24,d*.49,"#b78c69");
    }else if(style===1){ // Fixed exterior sunshades over the two wings of the office facade.
      for(const side of [-1,1]){
        portal(side*7.9,1.25,2.05,.36,4.1,2.7,slate);
        portal(side*7.9,2.64,2.05,.42,4.1,.12,"#bc9d77");
      }
      portal(0,1.28,4.17,16.2,.26,2.74,slate);
      portal(0,2.69,4.17,16.2,.29,.12,"#bc9d77");
      const bay=(w-2)/6,face=-d/2,bronze="#977758",edge="#bc9d77",storey=(roof-.25)/model.floors;
      const base=roof*.06,height=roof-base;
      for(let i=-3;i<=3;i++){
        add(i*bay,base+height/2,face-.55,.17,height,1.35,bronze);
        add(i*bay,base+height/2,face-1.29,.31,height,.13,edge);
      }
      for(let floor=1;floor<=model.floors;floor++){
        const head=.25+floor*storey-.35;
        // The middle two bays stay open. The shade blades span between fins
        // on either side and tilt down towards the quay.
        for(const side of [-1,1]){
          for(let row=0;row<2;row++)
            add(side*2*bay,head-row*.36,face-.74,2*bay-.17,.085,.96,edge,-.24);
        }
        if(floor%3===0)add(0,head,face-.52,2*bay-.17,.15,.86,bronze);
      }
      for(const side of [-1,1]){
        for(const u of [-.37,0,.37])add(u*w,roof+2.6,side*d*.32,.28,5.2,.28,slate);
        add(side*w*.37,roof+5.05,0,.28,.3,d*.64,slate);
        for(let l=0;l<6;l++)
          add(0,roof+.6+l*.86,side*(d*.32+.24),w*.76,.14,.61,bronze,side*.35);
      }
    }else{ // Apartment corner loggias; step back the upper gallery.
      portal(0,1.35,2.94,5.9,.28,2.9,clay);
      for(const side of [-1,1])portal(side*2.80,1.05,1.41,.28,2.82,2.2,stone);
      for(let i=1;i<model.floors;i++){
        const y=.25+(roof-.25)*i/model.floors,width=w*(i===model.floors-1?.35:.52),u=-w/2+width/2;
        add(u,y,-d/2-1.16,width,.36,2.75,stone);
        add(u,y+.63,-d/2-2.47,width,.93,.19,clay);
        add(-w/2+.18,y+1.43,-d/2-1.15,.36,2.85,2.6,clay);
        if(updated){
          add(-w/2-.86,y,-d/2+2.25,1.72,.36,7.12,stone);
          add(-w/2-1.61,y+.63,-d/2+2.25,.20,.93,7.12,clay);
          add(-w/2-.86,y+.63,-d/2+5.72,1.72,.93,.18,clay);
        }
      }
      add(-w*.22,roof+1.3,-d*.14,w*.38,2.6,d*.48,clay);
    }
    return boxes;
  });
}

export function quayMatrix(b:QuayBox){
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw),[x,y,z]=b.size;
  const cp=Math.cos(b.pitch??0),sp=Math.sin(b.pitch??0);
  return Float32Array.of(c*x,0,s*x,0,-s*sp*y,cp*y,c*sp*y,0,-s*cp*z,-sp*z,c*cp*z,0,...b.center,1);
}
