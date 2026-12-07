import {brakeLampBit,leftLampBit,rightLampBit,vehicleLampStateBase} from "../src/vehicleLampState.ts";
import {vehicleFinishUv} from "../src/vendor/vehicles/vehicles.esm.js";

// The Vehicles material atlas contains 24 texels. Slot centers stay stable across releases.
const slot=(finish:Parameters<typeof vehicleFinishUv>[0])=>Math.floor(vehicleFinishUv(finish)*24);
const decodeBody = (uv:string) => [
  "let vehicleSlot=u32(floor(clamp("+uv+".x,0.0,0.99999)*24.0));",
  "let vehicleFlag=select(select(select(0u,"+rightLampBit+"u,vehicleSlot=="+slot("turnSignalRight")+"u),"+leftLampBit+"u,vehicleSlot=="+slot("turnSignalLeft")+"u),"+brakeLampBit+"u,vehicleSlot=="+slot("brakeLamp")+"u);",
  "let vehicleState=u32(max(0.0,round(inst.color.a)-"+vehicleLampStateBase+".0));",
  "let vehicleGlow=select(0.0,1.0,inst.color.a<"+vehicleLampStateBase+".0||vehicleFlag==0u||(vehicleFlag&vehicleState)!=0u);",
].join("");

/** Gate emission on the painted lens itself in both the PBR and bloom passes. */
export function vehicleLampShader(source:string):string {
  const opaque="let emissiveColor=sampleSurfaceMap(emissiveTexture,surfaceBlend,surfaceUvDx,surfaceUvDy,inst.surfaceGridEnable).rgb*material.params.z;";
  const alphaCut="if(inst.alphaCutoff>0.0&&emissiveAlpha<inst.alphaCutoff){discard;}";
  const bloom="let emissiveColor=emissiveSample.rgb*emissiveStrength*emissiveAlpha;";
  for(const anchor of [opaque,alphaCut+bloom]){
    if(source.split(anchor).length!==2)throw new Error("ForgeNG instanced emissive shader changed");
  }
  return source.replace(opaque,decodeBody("uv")+opaque.slice(0,-1)+"*vehicleGlow;")
    .replace(alphaCut+bloom,alphaCut+decodeBody("in.uv")+bloom.slice(0,-1)+"*vehicleGlow;");
}
