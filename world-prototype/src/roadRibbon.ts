import type {V3,XZ} from "./contracts.ts";

export function ribbonPolygons(points:V3[],width:number,roundEnds:boolean,innerWidth:number,drape:(polygon:XZ[])=>void){
  const path = points.filter(
    (p, i) =>
      !i || Math.hypot(p[0] - points[i - 1][0], p[2] - points[i - 1][2]) > 1e-6,
  );
  if (path.length < 2) return;
  const radius = width / 2,
    closed = path[0][0] === path.at(-1)![0] && path[0][2] === path.at(-1)![2];
  const normals = path.slice(1).map((b, i): XZ => {
    const dx = b[0] - path[i][0],
      dz = b[2] - path[i][2],
      l = Math.hypot(dx, dz);
    return [-dz / l, dx / l];
  });
  const sections = path.map((p, i): [XZ, XZ] => {
    const prev = normals[i - 1] ?? (closed ? normals.at(-1)! : normals[0]);
    const next = normals[i] ?? (closed ? normals[0] : normals.at(-1)!);
    const scale =
      radius / Math.max(0.5, 1 + prev[0] * next[0] + prev[1] * next[1]);
    const dx = scale * (prev[0] + next[0]),
      dz = scale * (prev[1] + next[1]);
    return [
      [p[0] - dx, p[2] - dz],
      [p[0] + dx, p[2] + dz],
    ];
  });
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = sections[i - 1],
      [c, d] = sections[i];
    if(innerWidth>0){
      // A shoulder covers only the two verges. The former full-width strip
      // was within two centimetres of the asphalt for its entire length.
      const inside=(edge:XZ,p:V3):XZ=>[p[0]+(edge[0]-p[0])*innerWidth/width,p[2]+(edge[1]-p[2])*innerWidth/width];
      drape([a,inside(a,path[i-1]),inside(c,path[i]),c]);
      drape([inside(b,path[i-1]),b,d,inside(d,path[i])]);
    }else drape([a, b, d, c]);
  }
  if(roundEnds&&!closed){
    for(const [p,q] of [[path[0],path[1]],[path.at(-1)!,path.at(-2)!]]){
      const start=Math.atan2(p[2]-q[2],p[0]-q[0])-Math.PI/2;
      const cap=(rad:number)=>Array.from({length:9},(_,j):XZ=>[p[0]+rad*Math.cos(start+j*Math.PI/8),p[2]+rad*Math.sin(start+j*Math.PI/8)]);
      const outer=cap(radius);
      if(innerWidth>0){
        const inner=cap(innerWidth/2);
        for(let j=0;j<8;j++)drape([outer[j],outer[j+1],inner[j+1],inner[j]]);
      }else drape([[p[0],p[2]],...outer]);
    }
  }
}
