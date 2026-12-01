export function shape(p) {
  if(p.yaw||p.shape?.startsWith('pipe'))return spatialShape(p);
  // Orthogonal facade ornaments rotate their local width onto world Z.
  if(Math.abs(Math.abs(p.yaw??0)-Math.PI/2)<1e-7)return shape({...p,yaw:0,size:[p.size[2],p.size[1],p.size[0]]});
  let xy=["gable","ramp","rampReverse"].includes(p.shape) ? [[-.5,-.5],[.5,-.5],[p.shape==="gable"?0:p.shape==="ramp"?.5:-.5,.5]] :
    [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  xy=xy.map(([x,y])=>[p.center[0]+x*p.size[0],p.center[1]+y*p.size[1]+x*p.size[0]*(p.shearYx??0)]);
  return {xy,z0:p.center[2]-p.size[2]/2,z1:p.center[2]+p.size[2]/2,
    x0:Math.min(...xy.map(q=>q[0])),x1:Math.max(...xy.map(q=>q[0])),
    y0:Math.min(...xy.map(q=>q[1])),y1:Math.max(...xy.map(q=>q[1]))};
}
export function overlaps(a,b) {
  if(Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)<1e-7 || Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)<1e-7 ||
    Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<1e-7) return false;
  if(a.solids||b.solids)return spatialOverlap(a,b);
  for(const poly of [a.xy,b.xy]) for(let i=0;i<poly.length;i++) {
    const u=poly[i],v=poly[(i+1)%poly.length],n=[-(v[1]-u[1]),v[0]-u[0]],len=Math.hypot(...n);
    const aa=a.xy.map(p=>(p[0]*n[0]+p[1]*n[1])/len),bb=b.xy.map(p=>(p[0]*n[0]+p[1]*n[1])/len);
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<1e-7) return false;
  }
  return true;
}

// Convex decomposition for bent pipes and rotated/sloping details. The older
// XY prism path remains fast for the thousands of axis-aligned building parts.
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function solid(vertices,faces){
 const unique=vs=>{const result=[],seen=new Set();for(const v of vs){const l=Math.hypot(...v);if(l<1e-9)continue;let n=v.map(x=>x/l);if(n.find(x=>Math.abs(x)>1e-7)<0)n=n.map(x=>-x);const k=n.map(x=>x.toFixed(6)).join();if(!seen.has(k)){seen.add(k);result.push(n);}}return result;};
 return {vertices,normals:unique(faces.map(f=>cross(sub(vertices[f[1]],vertices[f[0]]),sub(vertices[f[2]],vertices[f[0]])))),edges:unique(faces.flatMap(f=>f.map((v,i)=>sub(vertices[f[(i+1)%f.length]],vertices[v]))))};
}
function rings(a,b){const n=a.length;return {vertices:[...a,...b],faces:[a.map((_,i)=>i),b.map((_,i)=>n+i),...a.map((_,i)=>[i,(i+1)%n,(i+1)%n+n,i+n])]};}
function spatialShape(p){
 const transform=([x,y,z])=>{x*=p.size[0];y=y*p.size[1]+x*(p.shearYx??0);z*=p.size[2];const c=Math.cos(p.yaw??0),s=Math.sin(p.yaw??0);return [p.center[0]+x*c-z*s,p.center[1]+y,p.center[2]+x*s+z*c];};
 const raw=[];
 if(p.shape?.startsWith('pipeElbow')){
  const sign=p.shape==='pipeElbowUp'?-1:1;
  const ring=i=>Array.from({length:16},(_,j)=>{const a=i*Math.PI/32,b=j*Math.PI/8;return [sign*((.8+.2*Math.cos(b))*Math.cos(a)-.5),sign*((.8+.2*Math.cos(b))*Math.sin(a)-.5),.2*Math.sin(b)];});
  for(let i=0;i<16;i++)raw.push(rings(ring(i),ring(i+1)));
 }else if(p.shape==='pipeHorizontal'){
  const ring=x=>Array.from({length:16},(_,j)=>[x,.5*Math.cos(j*Math.PI/8),.5*Math.sin(j*Math.PI/8)]);raw.push(rings(ring(-.5),ring(.5)));
 }else{
  const xy=['gable','ramp','rampReverse'].includes(p.shape)?[[-.5,-.5],[.5,-.5],[p.shape==='gable'?0:p.shape==='ramp'?.5:-.5,.5]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  raw.push(rings(xy.map(q=>[...q,-.5]),xy.map(q=>[...q,.5])));
 }
 const solids=raw.map(r=>solid(r.vertices.map(transform),r.faces)),points=solids.flatMap(s=>s.vertices);
 return {solids,x0:Math.min(...points.map(p=>p[0])),x1:Math.max(...points.map(p=>p[0])),y0:Math.min(...points.map(p=>p[1])),y1:Math.max(...points.map(p=>p[1])),z0:Math.min(...points.map(p=>p[2])),z1:Math.max(...points.map(p=>p[2]))};
}
function spatialOverlap(a,b){
 const parts=s=>s.solids??(s.solids=[(()=>{const r=rings(s.xy.map(p=>[...p,s.z0]),s.xy.map(p=>[...p,s.z1]));return solid(r.vertices,r.faces);})()]);
 for(const x of parts(a))for(const y of parts(b)){
  let separated=false;
  for(const n of [...x.normals,...y.normals,...x.edges.flatMap(e=>y.edges.map(f=>cross(e,f)))]){
   const l=Math.hypot(...n);if(l<1e-8)continue;const aa=x.vertices.map(v=>dot(v,n)/l),bb=y.vertices.map(v=>dot(v,n)/l);
   if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<1e-7){separated=true;break;}
  }
  if(!separated)return true;
 }
 return false;
}

