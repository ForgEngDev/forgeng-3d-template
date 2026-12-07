import type {Region} from "./region.ts";
import {REFLECTION_SIZE} from "./reflectionField.ts";
import type {TownModel} from "./townArchitecture.ts";
import {townFinish,wallMaterials} from "./townFinishes.ts";

interface Volume {x:number;z:number;w:number;d:number;low:number;high:number;yaw:number}

// Slabs sharing the same roof elevation can form one reflecting volume.
export function modelVolumes(model:TownModel):Volume[]{
  const upper=model.skyline.reduce((v,p)=>Math.max(v,p.center[1]+p.size[1]/2),0);
  const decks=model.skyline.filter(p=>p.id?.startsWith("weather-roof:"));
  if(!decks.length){
    if(model.family==="supertall"){
      const volumes:Volume[]=[{x:0,z:0,w:22,d:22,low:0,high:upper,yaw:0}];
      const wings=new Map<string,Volume>();
      for(const p of model.skyline){
        if(!p.id.startsWith("glass:W") || !p.id.includes(":-1/skin-pane") || !p.face)continue;
        const yaw=p.yaw??0,s=Math.sin(yaw),c=Math.cos(yaw),along=p.center[0]*c+p.center[2]*s;
        const key=[yaw,Math.round(along*100),Math.round(p.size[0]*100)].join("/");
        const width=2*Math.abs(-p.center[0]*s+p.center[2]*c);
        const top=p.center[1]+p.size[1]/2;
        const previous=wings.get(key);
        if(previous)previous.high=Math.max(previous.high,top);
        else wings.set(key,{x:along*c,z:along*s,w:p.size[0],d:width,low:0,high:top,yaw});
      }
      return volumes.concat([...wings.values()]);
    }
    return [{x:0,z:0,w:model.width,d:model.depth,low:0,high:upper,yaw:0}];
  }
  const cells=decks.map(p=>({x:p.center[0],z:p.center[2],w:p.size[0],d:p.size[2],low:0,high:p.center[1]+p.size[1]/2,yaw:0}));
  for(const axis of ["x","z"] as const){
    const other=axis==="x"?"z":"x",size=axis==="x"?"w":"d",cross=axis==="x"?"d":"w";
    cells.sort((a,b)=>a.high-b.high||a[other]-b[other]||a[cross]-b[cross]||a[axis]-b[axis]);
    for(let i=1;i<cells.length;){
      const a=cells[i-1],b=cells[i];
      if(Math.abs(a.high-b.high)+Math.abs(a[other]-b[other])+Math.abs(a[cross]-b[cross])<.015 &&
        Math.abs(b[axis]-a[axis]-(a[size]+b[size])/2)<.015){
        a[axis]+=b[size]/2;a[size]+=b[size];cells.splice(i,1);
      }else i++;
    }
  }
  return cells;
}

/** Each grid cell indexes exact oriented boxes. Records grow from the end of
 * the image so a fragment can find a box without another dependent read. */
export function reflectionVolumes(region:Region,left:number,top:number,scale=5){
  const size=REFLECTION_SIZE,grid=scale>5?128:64,step=size*scale/grid,data=new Uint8Array(size*size*4);
  const cells=Array.from({length:grid*grid},()=>[] as number[]);
  const catalog=region.models.map(modelVolumes);
  const pair=(pixel:number,a:number,b:number)=>{
    const i=pixel*4;data[i]=a>>8;data[i+1]=a&255;data[i+2]=b>>8;data[i+3]=b&255;
  };
  const coord=(x:number)=>Math.max(0,Math.min(65535,Math.round((x+128)*16)));
  const horizontal=(x:number)=>coord(x*(5/scale));
  let count=0;
  for(const site of region.sites){
    const [ox,oy,oz]=site.origin,cs=Math.cos(site.yaw),sn=Math.sin(site.yaw);
    const wall=wallMaterials.indexOf(townFinish(region.models[site.model],site).wall)+1;
    for(const v of catalog[site.model]){
      const x=ox-left+cs*v.x-sn*v.z,z=oz-top+sn*v.x+cs*v.z,yaw=site.yaw+v.yaw;
      const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw)),rx=(c*v.w+s*v.d)/2,rz=(s*v.w+c*v.d)/2;
      const lowX=Math.max(0,Math.floor((x-rx)/step)),highX=Math.min(grid-1,Math.floor((x+rx)/step));
      const lowZ=Math.max(0,Math.floor((z-rz)/step)),highZ=Math.min(grid-1,Math.floor((z+rz)/step));
      if(lowX>highX||lowZ>highZ)continue;
      const id=count++,record=size*size-5*(id+1);
      pair(record,horizontal(x),horizontal(z));
      pair(record+1,Math.round(v.w*16),Math.round(v.d*16));
      pair(record+2,coord(oy+v.low),coord(oy+v.high));
      pair(record+3,Math.round((((yaw/(Math.PI*2))%1+1)%1)*65535),wall*256+site.model);
      pair(record+4,horizontal(ox-left),horizontal(oz-top));
      for(let j=lowZ;j<=highZ;j++)for(let i=lowX;i<=highX;i++)cells[j*grid+i].push(id);
    }
  }
  let offset=grid*grid;
  for(const [index,ids] of cells.entries()){
    if(offset>65535 || offset+Math.ceil(ids.length/2)>size*size-5*count)throw Error("Reflection grid capacity exceeded");
    pair(index,offset,ids.length);
    for(let i=0;i<ids.length;i+=2)pair(offset++,ids[i],ids[i+1]??0);
  }
  return data;
}
