import type {Region} from "./region.ts";
import type {V3} from "./contracts.ts";
import type {QuayBox,BalconyPart} from "./quayVista.ts";

const materials=[
  {wash:[1,.88,.69],roof:[.38,.34,.28],face:"#e2d1b7",edge:"#f3e7ce",trim:"#a68b6b"},
  {wash:[.44,.66,.72],roof:[.19,.25,.27],face:"#45636d",edge:"#a3b4ae",trim:"#697e82"},
  {wash:[1,.66,.47],roof:[.42,.25,.17],face:"#cb967b",edge:"#f0cfaa",trim:"#657d72"}
];
export function quayBlock(parcel?:string){
  const block=parcel?.match(/^Cape North Avenue (12|13|14)-\d+$/);
  return block?14-Number(block[1]):-1;
}
export function quayFinish(parcel?:string){return materials[quayBlock(parcel)];}

// Coarse architectural elements belong to the silhouette across every LOD.
// Keep the real shopfront, entrance, original window openings and floor heights.
export function districtElevations(region:Region){
  const groups:QuayBox[][]=[[],[],[]];
  for(const site of region.sites){
    const block=quayBlock(site.civicParcel);
    if(block<0)continue;
    const m=region.models[site.model],palette=materials[block];
    const roof=m.skyline.filter(p=>p.id.startsWith("weather-roof:")).reduce((h,p)=>Math.max(h,p.center[1]+p.size[1]/2),0);
    if(!roof||m.floors<2)continue;
    const w=m.width,d=m.depth,c=Math.cos(site.yaw),s=Math.sin(site.yaw),floor=(roof-.25)/m.floors;
    const place=(u:number,y:number,v:number,width:number,height:number,depth:number,tint:string,pitch=0,balcony?:BalconyPart)=>{
      groups[block].push({center:[site.origin[0]+c*u-s*v,site.origin[1]+y,site.origin[2]+s*u+c*v],size:[width,height,depth],yaw:site.yaw,tint,pitch,balcony:site.civicParcel==="Cape North Avenue 14-2"?balcony:undefined});
    };
    const front=-d/2,corner=w*.5;
    const lot=Number(site.civicParcel!.split("-").at(-1));
    const side=lot%2===0?1:-1;
    if(block===0){
      // A stack of deep limestone galleries returns around the east corner.
      for(let k=1;k<m.floors;k++){
        const y=.25+floor*k;
        place(corner+.95,y,-d*.16,2.15,.34,d*.60,palette.edge,0,"side-slab");
        place(corner+1.96,y+.62,-d*.16,.18,.90,d*.60,palette.face,0,"side-rail");
        for(const v of [-.45,.12])place(corner+1,y+.62,d*v,2.12,.90,.17,palette.face);
      }
      // An open belvedere above the rear wing. Its overhang and the sky
      // between the piers remain legible when the windows are subpixel.
      const u=side*w*.09,v=d*.23,span=w*(lot===2?.66:.48),depth=d*.29;
      const terrace=roof+(lot===2?4.3:2.1),head=terrace+floor*(lot===2?1.35:.93);
      place(u,(terrace+roof)/2,v,span,terrace-roof,depth,palette.face);
      place(u,terrace+.14,v,span+1.75,.28,depth+1.55,palette.edge);
      for(const x of [-.45,0,.45])for(const z of [-.42,.42])
        place(u+x*span,(terrace+head)/2,v+z*depth,.48,head-terrace,.52,palette.face);
      place(u,head+.22,v,span+2,.44,depth+1.75,palette.edge);
    }else if(block===1){
      // Tall paired fins turn the corner. Clear glazing remains between fins.
      const base=floor+.35;
      for(let j=0;j<5;j++){
        const v=d*(-.40+j*.18),top=roof+1.0+(j%2)*1.0;
        place(corner+.55,(base+top)/2,v,1.28,top-base,.29,palette.face);
        place(corner+1.18,(base+top)/2,v,.10,top-base,.34,palette.edge);
      }
      for(let j=0;j<3;j++){
        const top=roof+1.4+j*.48;
        place(w*(-.39+j*.12),(base+top)/2,front-.81,.28,top-base,1.78,palette.trim);
      }
      // Recessed ribbon bands wrap both tiers of the office crown.
      const tiers=lot===2?3:2;
      let baseY=roof;
      for(let level=0;level<tiers;level++){
        const width=w*(.77-level*.17),depth=d*(.68-level*.15);
        const u=side*w*(.02+level*.048),v=d*.085;
        const height=floor*(level===0&&lot===2?1.65:.94);
        place(u,baseY+height*.34,v,width,height*.68,depth,palette.face);
        place(u,baseY+height*.84,v,width-.45,height*.32,depth-.45,"#394e56");
        place(u,baseY+height+.12,v,width+.58,.24,depth+.58,palette.edge);
        baseY+=height+.24;
      }
    }else{
      // Recessed side rooms, linen sunshades and a set-back roof pavilion.
      for(let k=1;k<m.floors;k++){
        const y=.25+k*floor;
        for(const v of [-.27,.22]){
          const span=d*.34,reach=k%3===0?1.45:2.18;
          place(corner+1,y,v*d,2.26,.26,span,palette.edge);
          place(corner+2.04,y+.52,v*d,.18,.79,span,palette.face);
          place(corner+.91,y+floor*.48,v*d-span/2,2.09,floor*.94,.22,palette.face);
          place(corner+1.05,y+floor*.81,v*d,reach,.12,span*.87,k%2?palette.trim:"#c99160");
        }
      }
      // Parallel pitched roofs over the penthouses. Sloped leaves meet at
      // the ridge and overhang the recessed, louvred ends.
      const count=lot%2===0?2:1;
      const width=w*(count===1?.60:.36),run=d*(lot===2?.32:.24);
      const angle=.41,rise=run*Math.tan(angle),eaves=roof+floor*.78;
      for(let i=0;i<count;i++){
        const u=count===1?side*w*.11:(i-.5)*w*.45,v=d*.08;
        place(u,(roof+eaves)/2,v,width,eaves-roof,2*run,palette.face);
        for(const direction of [-1,1]){
          place(u,eaves+rise/2,v+direction*run/2,width+.85,.22,run/Math.cos(angle),i===0?"#a65e40":"#bf7653",direction*angle);
        }
        // Horizontal infill closes each gable without covering the eaves.
        const courses=8;
        for(let step=0;step<courses-1;step++){
          const fraction=(step+.5)/courses;
          const insetDepth=2*run*(1-(step+1)/courses);
          place(u,eaves+rise*fraction,v,width-.12,rise/courses,insetDepth,"#785344");
        }
      }
    }
  }
  return groups;
}

export function districtTour(region:Region,bay:{point:V3}|undefined){
  const lots=[14,13,12].map(n=>region.sites.find(s=>s.civicParcel==="Cape North Avenue "+n+"-2"));
  if(!bay||lots.some(s=>!s))return;
  const at=(i:number,x:number,y:number,z:number):V3=>{
    const p=lots[i]!,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    return [p.origin[0]+c*x-s*z,p.origin[1]+y,p.origin[2]+s*x+c*z];
  };
  const center=at(1,0,18,0),dx=bay.point[0]-center[0],dz=bay.point[2]-center[2];
  const water:V3=[center[0]+.80*dx+.10*dz,bay.point[1]+26,center[2]+.80*dz-.10*dx];
  const shots=[
    [0,at(1,4.8,2.1,-19.4),at(1,1.7,2,-13.94)],
    [5,at(1,23,6,-35),at(1,2,10,-10)],
    [10,at(0,27,17,-57),at(0,3,16,-6)],
    [16,at(1,24,37,-87),at(1,0,23,-5)],
    [21,at(2,25,32,-83),at(2,1,16,-7)],
    [26,at(1,26,78,-240),center],
    [32,water,center]
  ] as [number,V3,V3][];
  return (seconds:number)=>{
    const end=Math.max(1,shots.findIndex(s=>s[0]>=Math.min(32,seconds))),a=shots[end-1],b=shots[end];
    const u=Math.max(0,Math.min(1,(seconds-a[0])/(b[0]-a[0]))),f=u*u*(3-2*u);
    const mix=(p:V3,q:V3):V3=>[0,1,2].map(i=>p[i]+(q[i]-p[i])*f) as V3;
    return {eye:mix(a[1],b[1]),look:mix(a[2],b[2])};
  };
}
