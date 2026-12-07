import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";

type Bounds={min:ArrayLike<number>;max:ArrayLike<number>};
type Mesh={
  obalaReusePipeline?:boolean;
  getInstanceMatrices():Float32Array;
  getInstanceDataVersion():number;
  getLocalAabbForRayTracing():Bounds|null;
  usesExternalBuffer():boolean;
  getIndexCount():number;
  obalaMainRanges?:(count:number,pass?:{matrix:Float32Array})=>number[]|undefined;
};
type Cell={x:number;y:number;z:number;radius:number;slots:number[]};

export class StreetVisibility {
  mode:string;
  cellSize:number;
  readonly reusePipeline:boolean;
  savedTriangles=0;
  drawDelta=0;
  private matrix=new Float32Array(16).fill(NaN);
  private outside?:OutsideSphere;
  private revision=0;
  private lastPass?:{matrix:Float32Array};
  constructor(query=new URLSearchParams(location.search)){
    this.reusePipeline=query.get("gpuState")==="1";
    const arm=query.get("streetCull")??"off";
    this.mode=["auto","auto-adaptive"].includes(query.get("bench")??"")?"all":
      ["static","all","buildings"].includes(arm)?arm:"off";
    const size=Number(query.get("streetCell"));
    this.cellSize=[32,64,128].includes(size)?size:64;
  }
  setView(matrix:Float32Array){
    this.savedTriangles=0;this.drawDelta=0;
    if(this.mode==="off"||!matrix.some((n,i)=>n!==this.matrix[i]))return;
    this.matrix.set(matrix);
    this.outside=createCameraFrustum(matrix).outsideSphere;
    this.revision++;
  }
  attach(mesh:Mesh,layer:string){
    if(this.reusePipeline)mesh.obalaReusePipeline=true;
    if(this.mode==="off"||!(layer==="roads"||layer==="buildings"&&this.mode==="buildings"))return;
    let version=-1,previousCount=-1,view=-1,dynamic=false,previousSize=0;
    let cells:Cell[]=[],visible=new Uint8Array(),result:number[]|undefined;
    const submit=(count:number,triangles:number)=>{
      if(result){let kept=0;for(let i=1;i<result.length;i+=2)kept+=result[i];
        this.savedTriangles+=(count-kept)*triangles;this.drawDelta+=result.length/2-1;}
      return result;
    };
    mesh.obalaMainRanges=(count,pass)=>{
      if(pass&&this.lastPass!==pass){this.lastPass=pass;this.setView(pass.matrix);}

      const outside=this.outside;
      if(!outside||this.mode==="off"||layer==="buildings"&&this.mode!=="buildings"||mesh.usesExternalBuffer())return;
      const triangles=mesh.getIndexCount()/3;
      if(count*triangles<1600)return;
      const current=mesh.getInstanceDataVersion();
      const changed=current!==version||count!==previousCount;
      if(version!==-1&&changed)dynamic=true;
      if(dynamic&&this.mode==="static")return;
      if(!changed&&view===this.revision&&previousSize===this.cellSize)return submit(count,triangles);
      const bounds=mesh.getLocalAabbForRayTracing();if(!bounds)return;
      const positions=mesh.getInstanceMatrices();
      if(positions.length<count*16)return;
      if(visible.length<count)visible=new Uint8Array(count);
      if(changed||previousSize!==this.cellSize||dynamic){
        cells=[];
        const byX=new Map<number,Map<number,Cell>>();
        const cx=(bounds.max[0]+bounds.min[0])/2,cy=(bounds.max[1]+bounds.min[1])/2,cz=(bounds.max[2]+bounds.min[2])/2;
        const hx=bounds.max[0]-cx,hy=bounds.max[1]-cy,hz=bounds.max[2]-cz;
        for(let i=0;i<count;i++){
          const j=i*16,m=positions;
          const x=m[j]*cx+m[j+4]*cy+m[j+8]*cz+m[j+12],y=m[j+1]*cx+m[j+5]*cy+m[j+9]*cz+m[j+13],z=m[j+2]*cx+m[j+6]*cy+m[j+10]*cz+m[j+14];
          const extent=(axis:number)=>Math.abs(m[j+axis])*hx+Math.abs(m[j+4+axis])*hy+Math.abs(m[j+8+axis])*hz;
          const radius=Math.hypot(extent(0),extent(1),extent(2))+5;
          if(dynamic){visible[i]=Number(!outside(x,y,z,radius));continue;}
          const ix=Math.floor(x/this.cellSize),iz=Math.floor(z/this.cellSize);
          let row=byX.get(ix);if(!row)byX.set(ix,row=new Map());
          let cell=row.get(iz);
          if(!cell){cell={x,y,z,radius,slots:[]};row.set(iz,cell);cells.push(cell);}
          cell.radius=Math.max(cell.radius,Math.hypot(x-cell.x,y-cell.y,z-cell.z)+radius);
          cell.slots.push(i);
        }
      }
      if(!dynamic)for(const cell of cells){
        const keep=Number(!outside(cell.x,cell.y,cell.z,cell.radius));
        for(const slot of cell.slots)visible[slot]=keep;
      }
      result=visibleRanges(visible,count,triangles);
      version=current;previousCount=count;view=this.revision;previousSize=this.cellSize;
      return submit(count,triangles);
    };
  }
}

/** Preserve logical instance indices and ordering. Split only for a large
 * interior gap, so each original group costs at most one extra draw. */
export function visibleRanges(keep:Uint8Array,count:number,triangles:number){
  let first=0,last=count;
  while(first<last&&!keep[first])first++;
  if(first===last)return [];
  while(!keep[last-1])last--;
  let gap=0,start=0,run=0;
  for(let i=first;i<last;i++){
    if(keep[i])run=0;
    else if(++run>gap){gap=run;start=i+1-run;}
  }
  if(gap*triangles>=6000)return [first,start-first,start+gap,last-start-gap];
  return first||last!==count?[first,last-first]:undefined;
}
