import type {Road,V3,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";

/** Survey the far shore of the inlet served by the existing belt road. */
export function oppositeBank(roads:Road[],cape:V3,t:Terrain):XZ|undefined {
  const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  let target:XZ|undefined,best=Infinity;
  const easternCape=cape[0]>4800&&Math.abs(cape[2])<1250;
  for(const road of roads)if(road.motorway)for(const [a,b] of road.bridges??[]){
    const p=road.points[a],q=road.points[b],length=distance(p,q);
    if(length<470)continue;
    const near=distance(p,cape)<distance(q,cape)?p:q,far=near===p?q:p;
    if(distance(near,cape)>1800)continue;
    const dx=(far[0]-near[0])/length,dz=(far[2]-near[2])/length;
    // Following the tip of one headland would put both cities on the same shore.
    if(distance(far,cape)-distance(near,cape)<.4*length)continue;
    const wet=road.points.slice(a+1,b).filter(([x,,z])=>t.base(x,z)<t.settings.water-.5);
    if(wet.length<(b-a)*.38)continue;
    const northernInlet=far[2]<cape[2]-800 && far[0]>4500;
    const score=distance(near,cape)-.55*length+(easternCape&&!northernInlet?6000:0);
    if(score<best){best=score;target=[far[0]+310*dx,far[2]+310*dz];}
  }
  if(target)return target;
  // A different seed can place the original city on a bay without a road
  // bridge. Survey from that city through open water to a buildable far shore.
  for(let k=0;k<72;k++){
    const a=k*Math.PI/36,dx=Math.cos(a),dz=Math.sin(a);
    let waterStart=0;
    for(let d=100;d<4200;d+=60){
      const h=t.base(cape[0]+d*dx,cape[2]+d*dz)-t.settings.water;
      if(h<-.5&&!waterStart){if(d>1350)break;waterStart=d;}
      if(h<=2||!waterStart)continue;
      const gap=d-waterStart;
      if(gap<270){waterStart=0;continue;}
      const x=cape[0]+(d+340)*dx,z=cape[2]+(d+340)*dz;
      let dry=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const xx=x+i*210,zz=z+j*210,y=t.base(xx,zz)-t.settings.water;
        if(y>4&&y<150&&t.gridNormal(xx,zz)[1]>.97)dry++;
      }
      const score=waterStart+gap*.5-dry*110;
      if(dry>=4&&score<best){best=score;target=[x,z];}
      break;
    }
  }
  return target;
}

/** A local grade envelope follows both the headland and the saddle behind it.
 * Neighbouring terrace corners constrain the steepest possible street grade. */
export function terraceProfile(x:number,z:number,yaw:number,spacing:number,cols:number,rows:number,t:Terrain){
  const c=Math.cos(yaw),s=Math.sin(yaw),width=cols+14,depth=rows+14;
  const at=(i:number,j:number)=>i+j*width;
  const lowered=new Float64Array(width*depth);
  for(let j=0;j<depth;j++)for(let i=0;i<width;i++){
    const u=(i-width/2)*spacing,v=(j-depth/2)*spacing;
    lowered[at(i,j)]=Math.max(t.settings.water+1,t.base(x+c*u-s*v,z+s*u+c*v));
  }
  const raised=lowered.slice(),step=spacing*.053;
  function constrain(a:number,b:number){
    lowered[a]=Math.min(lowered[a],lowered[b]+step);raised[a]=Math.max(raised[a],raised[b]-step);
  }
  for(let j=0;j<depth;j++){
    for(let i=1;i<width;i++)constrain(at(i,j),at(i-1,j));
    for(let i=width-2;i>=0;i--)constrain(at(i,j),at(i+1,j));
  }
  for(let i=0;i<width;i++){
    for(let j=1;j<depth;j++)constrain(at(i,j),at(i,j-1));
    for(let j=depth-2;j>=0;j--)constrain(at(i,j),at(i,j+1));
  }
  for(let k=0;k<lowered.length;k++)lowered[k]=.7*lowered[k]+.3*raised[k];
  return (u:number,v:number)=>{
    const a=Math.max(0,Math.min(width-1.001,u/spacing+width/2)),b=Math.max(0,Math.min(depth-1.001,v/spacing+depth/2));
    const i=Math.floor(a),j=Math.floor(b),f=a-i,g=b-j,k=at(i,j);
    return (1-g)*(lowered[k]*(1-f)+lowered[k+1]*f)+g*(lowered[k+width]*(1-f)+lowered[k+width+1]*f);
  };
}
