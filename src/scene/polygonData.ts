export type Point2=[number,number];
export const signedArea=(p:Point2[])=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
/** Disjoint convex pieces of subject minus a convex CCW cutter. */
export function subtractPolygon(subject:Point2[],cutter:Point2[]):Point2[][] {
  if(subject.length<3||cutter.length<3)return subject.length>=3?[subject]:[];
  const bounds=(p:Point2[])=>[Math.min(...p.map(v=>v[0])),Math.max(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[1]))];
  const aabb=bounds(subject),babb=bounds(cutter);
  if(Math.min(aabb[1],babb[1])-Math.max(aabb[0],babb[0])<1e-7||Math.min(aabb[3],babb[3])-Math.max(aabb[2],babb[2])<1e-7)return [subject];
  for(const poly of [subject,cutter])for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],nx=b[1]-a[1],nz=a[0]-b[0],aa=subject.map(p=>p[0]*nx+p[1]*nz),bb=cutter.map(p=>p[0]*nx+p[1]*nz);
    if(Math.hypot(nx,nz)<1e-7)continue;
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<1e-7)return [subject];
  }
  let inside=subject;const result:Point2[][]=[];
  if(signedArea(cutter)<0)cutter=[...cutter].reverse();
  for(let i=0;i<cutter.length&&inside.length;i++){
    const a=cutter[i],b=cutter[(i+1)%cutter.length],next:Point2[]=[],outside:Point2[]=[];
    const side=(p:Point2)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    for(let j=0;j<inside.length;j++){
      const p=inside[j],q=inside[(j+1)%inside.length],dp=side(p),dq=side(q);
      (dp>=0?next:outside).push(p);
      if((dp>0&&dq<0)||(dp<0&&dq>0)){
        const t=dp/(dp-dq),hit:Point2=[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];next.push(hit);outside.push(hit);
      }
    }
    if(outside.length>=3&&Math.abs(signedArea(outside))>.01)result.push(outside);
    inside=next;
  }
  return result;
}
