import type {TurnSignal} from "./turnSignals.ts";

export const vehicleLampStateBase=2;
export const brakeLampBit=1;
export const leftLampBit=2;
export const rightLampBit=4;

/** The opaque body instance carries its three emissive toggles in its spare tint alpha. */
export function vehicleLampState(braking:boolean|undefined,signal?:TurnSignal){
  return vehicleLampStateBase+(braking?brakeLampBit:0)+(signal==="left"?leftLampBit:signal==="right"?rightLampBit:0);
}
