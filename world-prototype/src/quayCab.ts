import type {PackedVehicleMesh,VehicleAsset,ObalaVehicleAdapter} from "./vehicleAdapter.ts";
import type {InstancedMesh} from "forgeng";

const clamp=(v:number)=>Math.max(0,Math.min(1,v));
export const ease=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};
export function cabChoreography(seconds:number){
  const t=((seconds%56)+56)%56;
  // The approach decelerates at the curb. The return to the start is off camera.
  const approach=1-clamp(t/8),leave=clamp((t-19)/12);
  const travel=t<8?-46*approach**2:58*leave**2;
  return {t,travel,lane:-1.45*(ease(-travel/17)+ease(travel/19)),
    opening:ease((t-8.25)/1.35)*(1-ease((t-13)/1.35)),emerge:ease((t-9.6)/2),
    grab:ease((t-12)/1.5),visible:t<45,aboard:t<11.6,
    braking:t>=4.5&&t<18.5,signal:t>=3&&t<8?"right" as const:t>=17&&t<23?"left" as const:undefined};
}

type Vertex=number[];
// Partition intersecting triangles along the rear passenger door seams. Preserve all
// attributes at the cut so body, metal trim and window meet again when closed.
function splitDoor(mesh:PackedVehicleMesh){
  const streams=()=>({p:[] as number[],n:[] as number[],uv:[] as number[],c:[] as number[],i:[] as number[]});
  const shell=streams(),leaf=streams();
  function emit(poly:Vertex[],out:typeof shell){
    if(poly.length<3)return;
    const first=out.p.length/3;
    for(const v of poly){
      out.p.push(...v.slice(0,3));out.n.push(...v.slice(3,6));out.uv.push(...v.slice(6,8));out.c.push(...v.slice(8,12));
    }
    for(let i=1;i<poly.length-1;i++)out.i.push(first,first+i,first+i+1);
  }
  const vertices:Vertex[]=[];
  for(let i=0;i<mesh.positions.length/3;i++){
    vertices.push([...mesh.positions.subarray(3*i,3*i+3),...mesh.normals.subarray(3*i,3*i+3),
      ...mesh.uvs.subarray(2*i,2*i+2),...mesh.colors.subarray(4*i,4*i+4)]);
  }
  const limits=[[0,-1.25,1],[0,-.04,-1],[2,.64,1],[1,.43,1],[1,1.42,-1]];
  for(let i=0;i<mesh.indices.length;i+=3){
    let poly=[vertices[mesh.indices[i]],vertices[mesh.indices[i+1]],vertices[mesh.indices[i+2]]];
    if(limits.some(([a,k,sign])=>poly.every(v=>(v[a]-k)*sign<0))){emit(poly,shell);continue;}
    for(const [axis,k,sign] of limits){
      if(poly.every(v=>(v[axis]-k)*sign>=0))continue;
      const yes:Vertex[]=[],no:Vertex[]=[];
      for(let j=0;j<poly.length;j++){
        const a=poly[j],b=poly[(j+1)%poly.length],da=(a[axis]-k)*sign,db=(b[axis]-k)*sign;
        (da>=0?yes:no).push(a);
        if(da*db<0){const f=da/(da-db),v=a.map((x,n)=>x+f*(b[n]-x));yes.push(v);no.push(v);}
        else if(da===0)no.push(a);
      }
      emit(no,shell);poly=yes;
      if(!poly.length)break;
    }
    emit(poly,leaf);
  }
  const pack=(v:typeof shell):PackedVehicleMesh=>({positions:new Float32Array(v.p),normals:new Float32Array(v.n),
    colors:new Float32Array(v.c),uvs:new Float32Array(v.uv),indices:new Uint32Array(v.i),vertexCount:v.p.length/3,triangleCount:v.i.length/3,skipTangentGeneration:true});
  return [pack(shell),pack(leaf)];
}
export function cabAssets(stock:VehicleAsset){
  const details=splitDoor(stock.body.details),paint=stock.body.paint&&splitDoor(stock.body.paint),glass=stock.body.glass&&splitDoor(stock.body.glass);
  return [0,1].map(i=>({...stock,body:{details:details[i],paint:paint?.[i]??null,glass:glass?.[i]??null},wheels:i?[]:stock.wheels}));
}
export function doorPose(body:Float32Array,open:number){
  const a=1.1*open,c=Math.cos(a),s=Math.sin(a),x=-.04,z=.92,out=body.slice();
  for(let k=0;k<3;k++){
    out[k]=body[k]*c-body[8+k]*s;out[8+k]=body[k]*s+body[8+k]*c;
    out[12+k]+=x*(body[k]-out[k])+z*(body[8+k]-out[8+k]);
  }
  return out;
}
type Coated=InstancedMesh&{refreshMaterialBindings():void};
export const cabCoatWGSL=`
 if(abs(material.params.x-.2837)<.00003 && textureDimensions(emissiveTexture).x>=1024u){
   let n=normalize(in.normal);let r=reflect(-V,n);let facing=clamp(dot(n,V),0.,1.);
   let sky=citySky(normalize(vec3f(r.x,max(.03,r.y),r.z)),3.)*getIblIntensity();
   let horizon=smoothstep(-.20,.24,r.y);
   let coat=(.08+.49*pow(1.-facing,4.))*mix(.13,1.,horizon);
   finalColor=mix(finalColor,sky,coat);
 }`.replace(/\s+/g," ");
export async function quayCab(vehicles:ObalaVehicleAdapter,pose:Float32Array){
  const stock=vehicles.getAsset("taxi",11,true),[shell,leaf]=cabAssets(stock);
  const create=(asset:VehicleAsset,wheels:boolean)=>vehicles.createModelBatch("taxi",11,{asset,matrices:[pose],paints:["#e3a947"],animateWheels:wheels,trafficLights:wheels});
  const body=await create(shell,true),door=await create(leaf,false);
  if(!body||!door)return;
  let lastTime=NaN;
  return {asset:stock,coat(view:GPUTextureView){
    for(const item of [body,door]){
      const mesh=item.paint?.mesh as Coated|undefined;
      if(!mesh)continue;
      const mat=mesh.getMaterial() as {setMetallic(n:number):void;setRoughness(n:number):void;setEmissive(n:number):void;setEmissiveTexture(v:GPUTextureView):void};
      mat.setMetallic(.2837);mat.setRoughness(.26);mat.setEmissive(0);mat.setEmissiveTexture(view);mesh.refreshMaterialBindings();
    }
  },update(p:Float32Array,state:ReturnType<typeof cabChoreography>){
    if(state.t===lastTime)return;lastTime=state.t;
    vehicles.setInstancePose(body,0,p,undefined,{distance:46+state.travel,curvature:0});
    vehicles.setInstancePose(door,0,doorPose(p,state.opening));
    vehicles.setTrafficLamps(body,0,state.braking,state.signal);
  }};
}
