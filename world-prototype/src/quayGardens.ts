import type {Plant,PlantKind} from "./planting.ts";
import type {Region} from "./region.ts";
import type {QuayBox} from "./quayVista.ts";
import {quayBlock} from "./quayDistrict.ts";
import {frontage} from "./quayFrontage.ts";
import {random,segment} from "./math.ts";

type Floor=(x:number,z:number,h:number)=>number|undefined;
export type GardenSoil={positions:number[];colors:number[];indices:number[]};

/** Keep surveyed roots and pedestrian clearance. A few stretches of older
 * planting have broad crowns interspersed with younger replacement trees. */
export function quayStreetCanopy(region:Region|undefined,plants:Plant[]){
  const office=region?.sites.find(site=>site.civicParcel==="Cape North Avenue 13-2");
  if(!office)return plants;
  const c=Math.cos(office.yaw),s=Math.sin(office.yaw);
  return plants.map<Plant>(plant=>{
    if(plant.kind!=="hornbeam"&&plant.kind!=="palm")return plant;
    const dx=plant.origin[0]-office.origin[0],dz=plant.origin[2]-office.origin[2];
    const u=dx*c+dz*s,v=-dx*s+dz*c;
    if(Math.abs(u)>167||v< -142||v>62||plant.scale>9)return plant;
    const stand=.50+.28*Math.sin(u*.046+v*.029)+.22*Math.cos(v*.091-u*.015);
    const variation=random(Math.round(plant.origin[0]*8)*16381+Math.round(plant.origin[2]*8))();
    if(variation>stand+.23)return plant;
    const kind=plant.kind==="palm"&&variation>.21?"palm":stand>.61?"oak":"hornbeam";
    return {...plant,kind,scale:Math.max(plant.scale,9.3+stand*6.8+variation*1.8)};
  });
}

/** Pocket gardens attached to individual lots. The plants use the same
 * specimen list for seasonal geometry, distance tiers and nearby tree reflections. */
export function quayGardens(region:Region|undefined,floor?:Floor){
  const beds:QuayBox[][]=[[],[],[]],plants:Plant[]=[];
  const ground:GardenSoil={positions:[],colors:[],indices:[]};
  if(!region)return {beds,plants,ground};
  for(const site of region.sites){
    const block=quayBlock(site.civicParcel);
    if(block<0)continue;
    const model=region.models[site.model],lot=Number(site.civicParcel!.split("-").at(-1));
    const frame=frontage(site.origin,site.yaw),w=model.width,d=model.depth;
    const seed=random(391+block*1249+lot*269);
    const level=site.origin[1]+model.entryHeight;
    const nearRoads=region.roads.flatMap(road=>road.points.slice(1).flatMap((end,i)=>{
      const start=road.points[i],radius=Math.hypot(w,d)+road.width;
      if(segment(site.origin[0],site.origin[2],start,end).distance>radius)return [];
      return [{start,end,margin:road.width/2+2.1}];
    }));
    function bed(u:number,v:number,length:number,width:number,sideways:boolean,tree:PlantKind|undefined,height:number,roofY?:number){
      const origin=frame.point(u,0,v);
      const long=frontage(origin,site.yaw+(sideways?Math.PI/2:0));
      const corners=[-1,1].flatMap(i=>[-1,1].map(j=>long.point(i*length/2,0,j*width/2)));
      let base=roofY??level;
      if(roofY===undefined){
        if(nearRoads.some(r=>corners.some(([x,,z])=>segment(x,z,r.start,r.end).distance<r.margin)))return;
        const known=corners.map(([x,,z])=>floor?.(x,z,level)).filter((h):h is number=>h!==undefined&&Math.abs(h-level)<2);
        if(known.length){
          base=Math.max(...known);
          if(base-Math.min(...known)>.65)return;
        }
      }
      const natural=sideways&&block!==1;
      const rim=roofY===undefined?.32:.49,soil=base+rim;
      function groundHeight(x:number,z:number){
        const surveyed=floor?.(x,z,level);
        return surveyed!==undefined&&Math.abs(surveyed-level)<2?surveyed:base;
      }
      function box(y:number,l:number,h:number,b:number,tint:string){
        beds[block].push({center:[origin[0],y,origin[2]],size:[l,h,b],yaw:long.yaw,tint});
      }
      if(natural){
        // In the side gardens gravel tapers into patches of earth. Both rings
        // follow the pavement grade and share the existing paving mesh.
        const start=ground.positions.length/3,segments=16;
        const vertex=(x:number,z:number,lift:number,color:number[])=>{
          const p=long.point(x,0,z);
          ground.positions.push(p[0],groundHeight(p[0],p[2])+lift,p[2]);
          ground.colors.push(...color,1);
        };
        vertex(0,0,.082,[.15,.14,.072]);
        for(let k=0;k<segments;k++){
          const a=-Math.PI*2*k/segments,r=.87+.13*seed(),shade=.72+.28*seed();
          const x=length*.52*r*Math.cos(a),z=width*.53*r*Math.sin(a);
          vertex(x*.75,z*.77,.068,[.20*shade,.17*shade,.095*shade]);
          vertex(x,z,.033,[.40*shade,.35*shade,.24*shade]);
        }
        for(let k=0;k<segments;k++){
          const a=start+1+k*2,b=start+1+((k+1)%segments)*2;
          ground.indices.push(start,a,b,a,a+1,b,b,a+1,b+1);
        }
        // Dry leaves collect in sheltered corners beyond the root bed.
        for(let k=0;k<11;k++){
          const a=seed()*Math.PI*2,x=Math.cos(a)*length*(.39+seed()*.12),z=Math.sin(a)*width*(.43+seed()*.17);
          const i=ground.positions.length/3,s=.04+seed()*.034,c=[.22+seed()*.08,.14,.055];
          const lift=Math.hypot(2*x/length,2*z/width)>.98?.014:.068;
          vertex(x-s,z,lift,c);vertex(x,z+s*.53,lift,c);vertex(x+s,z-s*.25,lift,c);
          ground.indices.push(i,i+1,i+2);
        }
      }else{
        box(base+rim/2-.20,length,rim+.4,width,block===0?"#b3a48a":block===1?"#827b69":"#ae8163");
        box(soil+.013,length-.22,.026,width-.22,"#655442");
      }
      function plant(kind:PlantKind,x:number,z:number,scale:number){
        const p=long.point(x,0,z);
        const root=natural?groundHeight(p[0],p[2])+.078:soil+.026;
        plants.push({kind,origin:[p[0],root,p[2]],yaw:seed()*Math.PI*2,scale,dryness:seed()*.22});
      }
      if(tree)plant(tree,length*(seed()-.5)*.25,0,height);
      const count=Math.max(2,Math.floor(length/1.25)),accent=Math.floor(seed()*count);
      for(let i=0;i<count;i++){
        if(i!==accent&&seed()<.18)continue;
        const x=((i+.32+seed()*.36)/count-.5)*(length-.65);
        const z=(seed()-.5)*(width-.72)*(natural?Math.sqrt(Math.max(0,1-(2*x/length)**2))*.77:1);
        plant(i===accent?"oleander":block===1?"boxwood":"scrub",x,z,(roofY===undefined?.95:.72)+seed()*.72);
        if(seed()<.55)plant("grass",x+.21,-z,.34+seed()*.39);
      }
    }
    // Two ends of the frontage leave the entrance, taxi and shop terraces clear.
    // Shift the beds off the facade and grow one side more densely than the other.
    const side=lot%2===0?1:-1;
    bed(side*w*.355,-d/2-2.65,Math.min(7.4,w*.25),2.45,false,
      block===0?"palm":block===1?"hornbeam":"cherry",block===1?9+seed()*2.8:7.8+seed()*2.6);
    if(block!==1||lot%2===0)
      bed(-side*w*.36,-d/2-3.35,Math.min(6,w*.22),2.25,false,block===2?"palm":undefined,8+seed()*2);
    // Mature trees stand out in the gaps between lots, with a lower layer at their feet.
    bed(-w/2-4.3,d*(.07+seed()*.19),d*.39,3.25,true,block===0?"hornbeam":block===1?"palm":"oak",10+seed()*3.4);
    if(block===0||block===2)
      bed(w/2+4.4,d*.30,d*.24,2.6,true,lot%2===0?"palm":undefined,9+seed()*2.4);
    if(block!==0)continue;
    const roof=model.skyline.filter(p=>p.id.startsWith("weather-roof:"))
      .reduce((h,p)=>Math.max(h,p.center[1]+p.size[1]/2),0);
    if(!roof)continue;
    const span=w*(lot===2?.66:.48),terraceTop=site.origin[1]+roof+(lot===2?4.3:2.1)+.28;
    bed(side*w*.09,d*.23-d*.29*.43,span*.62,.96,false,undefined,0,terraceTop);
    if(lot===2){
      // Slabs project from the hotel front. Residents plant only a few bays,
      // leaving the stair-side return and the centre of each gallery clear.
      const storey=(roof-.25)/model.floors;
      for(let k=2;k<model.floors;k+=2){
        const u=w*(k%4===0?.31:-.28);
        bed(u,-d/2-1.35,3.25,.96,false,k%4===0?"cherry":undefined,2.2,site.origin[1]+.25+k*storey+.17);
      }
    }
  }
  return {beds,plants,ground};
}
