import {waterSpectrum} from "./waterSpectrum.ts";

// The passenger hull is modelled from the keel up. Its chine amidships is
// 0.95 m above the keel and the deck edge is at 2.45 m.
export const ferryDraft=1.2;

/** Sample the same periodic, trilinear spectrum used by seaState in the water
 * vertex shader. A long hull follows the mean swell along its length. */
export function ferrySwell(x:number,z:number,seconds:number,yaw:number,wind:number){
  const mip=waterSpectrum(),t=seconds%65536;
  function sample(u:number,v:number,channel:number){
    let value=0;
    for(let m=0;m<2;m++){
      const {size,data}=mip[m],px=u*size-.5,pz=v*size-.5,i=Math.floor(px),j=Math.floor(pz);
      const fx=px-i,fz=pz-j,mask=size-1;
      const a=4*((j&mask)*size+(i&mask))+channel,b=4*((j&mask)*size+((i+1)&mask))+channel;
      const c=4*(((j+1)&mask)*size+(i&mask))+channel,d=4*(((j+1)&mask)*size+((i+1)&mask))+channel;
      value+=(m===0?.65:.35)*((1-fz)*((1-fx)*data[a]+fx*data[b])+fz*((1-fx)*data[c]+fx*data[d]))/255;
    }
    return value;
  }
  function height(px:number,pz:number){
    const u=(.63*px-.777*pz)/761-.0084*t,v=(.777*px+.63*pz)/761+.0017*t;
    const cu=(.92*px+.392*pz)/383-.0129*t+.049*(2*sample(u,v,0)-1);
    const cv=(-.392*px+.92*pz)/383-.0011*t+.049*(2*sample(u,v,1)-1);
    return .92*(2*sample(u,v,2)-1)+.91*(.64+.72*sample(u,v,3))*(2*sample(cu,cv,2)-1);
  }
  const dx=8*Math.cos(yaw),dz=8*Math.sin(yaw);
  return (.25*height(x-dx,z-dz)+.5*height(x,z)+.25*height(x+dx,z+dz))*(.28+.90*wind);
}
