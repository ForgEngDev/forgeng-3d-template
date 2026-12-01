import type {RiverStation} from "./watershed.ts";

export function flowSeconds(a:RiverStation,b:RiverStation){
  const run=Math.hypot(b.x-a.x,b.z-a.z);
  return run/(.68+Math.min(1.9,8*Math.max(0,(a.level-b.level)/Math.max(.01,run))));
}

/** Continue the river's material coordinates over the sea surface, following
 * the surveyed submerged thalweg. The first marine section has exactly the
 * transverse axis and clock of the final freshwater section. */
export function estuary(path:RiverStation[],level:number){
  const k=path.findIndex(p=>p.level<=level);
  if(k<=0)return;
  const a=path[k-1],b=path[k],f=(a.level-level)/(a.level-b.level);
  const mouth={x:a.x+f*(b.x-a.x),z:a.z+f*(b.z-a.z),width:a.width+f*(b.width-a.width),level};
  const river=[...path.slice(0,k),mouth];
  const reference=river.slice(1).reduce((time,p,i)=>time+flowSeconds(river[i],p),0);
  const points=[a,mouth,...path.slice(f===1?k+1:k)];
  const last=points.at(-1)!,prev=points.at(-2)!;
  const extension=4*last.width/Math.max(.001,Math.hypot(last.x-prev.x,last.z-prev.z));
  points.push({...last,x:last.x+(last.x-prev.x)*extension,z:last.z+(last.z-prev.z)*extension});
  const segments:{p:RiverStation;tx:number;tz:number;len:number;along:number}[]=[];
  let along=-Math.hypot(a.x-mouth.x,a.z-mouth.z);
  const speed=Math.hypot(b.x-a.x,b.z-a.z)/flowSeconds(a,b);
  for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i],len=Math.hypot(q.x-p.x,q.z-p.z);
    if(len<.0001)continue;
    segments.push({p,tx:(q.x-p.x)/len,tz:(q.z-p.z)/len,len,along});
    along+=len;
  }
  const total=along,radius=3*mouth.width+.13*total+64;
  const box=[Math.min(...points.map(p=>p.x))-radius,Math.min(...points.map(p=>p.z))-radius,
    Math.max(...points.map(p=>p.x))+radius,Math.max(...points.map(p=>p.z))+radius];
  const near=(x:number,z:number,margin=0)=>x>=box[0]-margin&&x<=box[2]+margin&&z>=box[1]-margin&&z<=box[3]+margin;
  function fade(t:number){const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u);}
  function sample(x:number,z:number){
    if(!near(x,z))return;
    let nearest=Infinity,s=0,across=0;
    for(const seg of segments){
      const dx=x-seg.p.x,dz=z-seg.p.z,u=dx*seg.tx+dz*seg.tz;
      const v=Math.max(0,Math.min(seg.len,u)),d=(dx-v*seg.tx)**2+(dz-v*seg.tz)**2;
      if(d>=nearest)continue;
      nearest=d;s=seg.along+v;across=-dx*seg.tz+dz*seg.tx;
      if((seg===segments[0]&&u<0)||(seg===segments.at(-1)&&u>seg.len))s=seg.along+u;
    }
    // Hold the final bank normal across the join, including on outside bends.
    const axis=segments[0],dx=x-mouth.x,dz=z-mouth.z;
    const axial=dx*axis.tx+dz*axis.tz,turn=fade((s-mouth.width)/(2*mouth.width));
    s=axial+(s-axial)*turn;
    const lateral=-dx*axis.tz+dz*axis.tx;
    across=lateral+(across-lateral)*turn;
    const width=mouth.width+.10*Math.max(s,0);
    const influence=(1-fade((Math.abs(across)/width-1.85)/.95))*
      (1-fade((s/total-.28)/.72))*(1-fade((-s-32)/64));
    if(influence<=0)return;
    // A widening jet slows, carrying its tracers continuously into the bay.
    const downstream=Math.max(0,s),time=(s+.65*downstream*downstream/total)/speed;
    return {influence,time,across:across*mouth.width/width};
  }
  return {river,reference,width:mouth.width,near,sample};
}
