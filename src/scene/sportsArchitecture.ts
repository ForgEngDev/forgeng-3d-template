import type {BuildingPart,Vec3} from "./buildingData.ts";

export type ArchitectureBox = (id:string,kind:BuildingPart["kind"],u:number,v:number,y:number,size:Vec3,options?:Partial<BuildingPart>)=>void;

const stone="#d2c9b5",metal="#4c646d",concrete="#aeb3ad",seat="#4a717f";

export function sportsHall(aquatic:boolean,emit:ArchitectureBox,u0:number,v0:number,y:number){
  const [id,w,d,height,color]=aquatic?["aquatics",66,41,8.3,"#c1c3b4"] as const:["arena",74,49,10.6,"#c9b8a0"] as const;
  const u1=u0+w,v1=v0+d,u=u0+w/2,v=v0+d/2;
  const box=(id:string,kind:BuildingPart["kind"],u:number,v:number,y:number,w:number,d:number,h:number,tint:string)=>
    emit(id,kind,u,v,y,[w,h,d],{tint});
    box(id+"-slab","foundation",u,v,y-.16,w+.35,d+.35,.34,"#a2a4a0");
    box(id+"-roof","roofing",u,v,y+height,w+.8,d+.8,.57,"#324d58");
    box(id+"-upper-roof","roofing",u+.7,v,y+height+.44,w-9,d-8,.41,"#657981");
    for(const side of [-1,1]){
      box(id+"-end-"+side,"wall",u,v+side*d/2,y+height/2,w,.42,height,color);
      box(id+"-glass-end-"+side,"frame",u,v+side*(d/2+.23),y+height-1.68,w-7,.09,1.65,"#507989");
    }
    box(id+"-back","wall",u1,v,y+height/2,.44,d,height,color);
    box(id+"-front-head","wall",u0,v,y+(3.5+height)/2,.44,d,height-3.5,color);
    for(const side of [-1,1])box(id+"-front-wall-"+side,"wall",u0,v+side*(d/4+2.4),y+1.75,.44,d/2-4.8,3.5,color);
    box(id+"-entrance","frame",u0+.85,v,y+1.65,.09,9.6,3.3,"#558190");
    box(id+"-canopy","roofing",u0-3,v,y+3.55,6.2,20,.29,"#3d5d63");
    for(let k=0;k<=d-2;k+=3.5)box(id+"-rib-"+k,"column",u0-.23,v0+1+k,y+height-1.7,.42,.17,2.1,"#dfe1d8");
    for(const side of [-1,1])box(id+"-porch-"+side,"column",u0-5.8,v+side*8.2,y+1.74,.28,.32,3.48,"#667b7e");
}

export function stadiumArchitecture(box:ArchitectureBox){
  const stands=[
    {name:"west",u:558,v:-499,facing:0,span:116,bays:7},
    {name:"east",u:652,v:-499,facing:Math.PI,span:116,bays:7},
    {name:"south",u:605,v:-411,facing:-Math.PI/2,span:68,bays:4},
    {name:"north",u:605,v:-587,facing:Math.PI/2,span:68,bays:4},
  ];
  for(const {name,u,v,facing,span,bays} of stands){
    const c=Math.cos(facing),s=Math.sin(facing),yaw=facing;
    const put=(id:string,kind:BuildingPart["kind"],inward:number,along:number,height:number,size:Vec3,options:Partial<BuildingPart>)=>
      box(`stadium-${name}-${id}`,kind,u+inward*c-along*s,v+inward*s+along*c,20+height,size,{yaw,...options});
    const bay=span/bays;
    for(let b=0;b<bays;b++){
      const along=(b+.5)*bay-span/2;
      for(let r=0;r<11;r++){
        const front=-3-r*.88,top=.48+r*.45;
        put(`tier-${b}-${r}`,"stairs",front-.44,along,top*.5,[.88,top,bay-1.55],{tint:concrete});
        put(`seats-${b}-${r}`,"frame",front-.58,along,top+.22,[.34,.42,bay-2.04],{tint:b%3===1?"#b7884b":seat});
      }
      put(`end-cap-${b}`,"wall",-12.6,along,2.55,[.30,4.8,bay-1.55],{tint:stone});
      put(`front-rail-${b}`,"railing",-2.15,along,.48,[.09,.96,bay-1.72],{tint:metal});
    }
    for(let b=0;b<=bays;b++){
      const along=b*bay-span/2;
      if(b>0&&b<bays)for(let step=0;step<33;step++)put(`aisle-${b}-${step}`,"stairs",-3-(step+.5)*.88/3,along,
        .08+step*.15,[.88/3,.16,1.52],{tint:"#ddd6c7"});
      put(`roof-post-${b}`,"column",-13.05,along,5.65,[.53,11.3,.58],{tint:metal});
      put(`roof-rib-${b}`,"beam",-6.95,along,10.65,[13.2,.62,.42],{tint:metal,shearYx:.15});
    }
    put("roof","roofing",-6.98,0,11.10,[13.4,.42,span+.8],{tint:"#a5b0b0",shearYx:.15});
    put("fascia","beam",-.29,0,12.10,[.27,.54,span+.85],{tint:metal});
    put("rear-rail","railing",-13.05,0,5.30,[.12,1.02,span],{tint:metal});
  }
  for(const u of [548,661])for(const v of [-576,-423]){
    box(`stadium-light-pole-${u}-${v}`,"column",u,v,30,[.56,20,.56],{shape:"roundColumn",tint:metal});
    box(`stadium-light-bank-${u}-${v}`,"frame",u,v,40.25,[3.4,1.16,.36],{tint:metal,yaw:(u<600?0:Math.PI)});
    for(let n=-2;n<=2;n++)box(`stadium-light-lens-${u}-${v}-${n}`,"frame",u+n*.57,v+.22,40.25,[.44,.8,.11],{tint:"#e0dbca"});
  }
  for(const v of [-550,-449]){
    const back=v+Math.sign(v+499.5)*1.75;
    for(const u of [601.34,608.66]){
      box(`stadium-goal-${v}-${u}`,"column",u,v,21.22,[.12,2.44,.12],{tint:"#f3eee0"});
      box(`stadium-net-support-${v}-${u}`,"frame",u,back,20.88,[.045,1.76,.045],{tint:"#b8c0b9"});
    }
    box(`stadium-goal-crossbar-${v}`,"beam",605,v,22.44,[7.44,.12,.12],{tint:"#f3eee0"});
    for(let k=0;k<=16;k++)box(`stadium-net-u-${v}-${k}`,"frame",601.34+k*7.32/16,back,20.86,[.024,1.72,.024],{tint:"#cdd0c5"});
    for(let k=1;k<=5;k++)box(`stadium-net-y-${v}-${k}`,"frame",605,back,20+k*.345,[7.32,.023,.023],{tint:"#cdd0c5"});
  }
}

export function marketHall(box:ArchitectureBox){
  const marketU=563,marketV=-884,y=21.50;
  box("market-floor","foundation",marketU,marketV,y-.19,[65,.38,62],{tint:concrete});
  box("market-roof","roofing",marketU,marketV,y+10.30,[65.9,.65,62.9],{tint:metal});
  box("market-clerestory","wall",marketU+3,marketV,y+10.85,[41,1.25,40],{tint:"#688591"});
  box("market-clerestory-roof","roofing",marketU+3,marketV,y+11.6,[42,.30,41],{tint:concrete});
  box("market-back","wall",595.8,marketV,y+5.15,[.5,10.30,61.65],{tint:stone});
  for(const v of [-913,-851])box(`market-end-${v}`,"wall",marketU,v,y+5.15,[65,10.30,.48],{tint:stone});
  box("market-fascia","wall",531.1,marketV,y+8.45,[.45,3.45,62],{tint:stone});
  box("market-porch","roofing",527.5,marketV,y+4.65,[8.2,.36,55],{tint:metal});
  for(let j=0;j<=12;j++){
    const v=-912.5+j*4.75;
    box(`market-mullion-${j}`,"column",531,v,y+3.36,[.40,6.72,.15],{tint:metal});
    if(j%3===0)box(`market-post-${j}`,"column",524,v,y+2.24,[.44,4.48,.44],{tint:concrete});
    if(j%4!==2)box(`market-window-${j}`,"frame",531.05,v+2.35,y+2.15,[.19,4.30,4.52],{tint:"#65808a"});
    if(j<12)box(`market-upper-window-${j}`,"frame",531.05,v+2.35,y+5.64,[.19,2.06,4.52],{tint:"#55727e"});
  }
}
