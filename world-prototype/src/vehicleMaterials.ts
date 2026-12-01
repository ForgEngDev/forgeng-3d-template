import type {InstancedMesh} from "forgeng";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

const finishes=[
  {roughness:.27,metallic:.16}, // automotive paint
  {roughness:.13,metallic:.09}, // tinted glass
  {roughness:.92,metallic:0}, // tire rubber
  {roughness:.63,metallic:0}, // molded plastic
  {roughness:.37,metallic:.67}, // satin alloy
  {roughness:.19,metallic:0}, // headlamp lens
  {roughness:.23,metallic:0}, // tail lamp lens
  {roughness:.82,metallic:0}, // existing finish of boats, aircraft and railcars
] as const;
const finishIndex={paint:0,glass:1,rubber:2,trim:3,alloy:4,headlamp:5,tailLamp:6,plain:7} as const;
export type VehicleFinish=keyof typeof finishIndex;
export const vehicleRoughness=.93741;
export const coveredVehicleMetallic=.975;

/** Constant per face at the centre of its material texel. */
export function vehicleFinishUv(finish:VehicleFinish){
  return (finishIndex[finish]+.5)/finishes.length;
}

type VehicleMaterial={
  setMetallic(value:number):void;
  setRoughness(value:number):void;
  setMetallicRoughnessTexture(view:GPUTextureView):void;
  setEmissiveTexture(view:GPUTextureView):void;
  setEmissive(value:number):void;
  setTextureSampler(sampler:GPUSampler):void;
};

export function createVehicleMaterials(device:GPUDevice){
  const size:[number,number]=[finishes.length,1];
  const upload=(label:string,data:Uint8Array<ArrayBuffer>)=>{
    const texture=device.createTexture({label,size,format:"rgba8unorm",
      usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
    device.queue.writeTexture({texture},data,{bytesPerRow:size[0]*4},size);
    return texture;
  };
  const surface=upload("Obala vehicle finishes",Uint8Array.from(finishes.flatMap(({roughness,metallic})=>
    [255,Math.round(roughness/vehicleRoughness*255),Math.round(metallic*255),255])));
  const surfaceView=surface.createView();
  const sampler=device.createSampler({addressModeU:"repeat",magFilter:"linear",minFilter:"linear",mipmapFilter:"linear"});
  const lenses:VehicleMaterial[]=[];
  const windows:{mesh:InstancedMesh;material:VehicleMaterial}[]=[];
  let covered=false;
  const refresh=(mesh:InstancedMesh)=>(mesh as InstancedMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
  return {
    apply(mesh:InstancedMesh,hasLenses=false,hasGlass=true){
      const material=mesh.getMaterial() as VehicleMaterial;
      material.setMetallic(hasGlass&&covered?coveredVehicleMetallic:1);
      material.setRoughness(vehicleRoughness);
      material.setMetallicRoughnessTexture(surfaceView);
      material.setTextureSampler(sampler);
      if(hasLenses)lenses.push(material);
      if(hasGlass)windows.push({mesh,material});
      refresh(mesh);
    },
    setReflection(view:GPUTextureView){
      for(const {mesh,material} of windows){material.setEmissiveTexture(view);refresh(mesh);}
    },
    setCovered(next:boolean){
      if(covered===next)return;
      covered=next;
      for(const {material} of windows)material.setMetallic(covered?coveredVehicleMetallic:1);
    },
    setLights(on:boolean){for(const lens of lenses)lens.setEmissive(on?.85:0);},
    destroy(){surface.destroy();},
  };
}
