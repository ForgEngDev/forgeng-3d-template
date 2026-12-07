import type {GeometryData} from "forgeng";

// Replace only proven rectangular partitions of an elevation. Corners, doors,
// setbacks and every unmatched source triangle stay in the original batches.
type Surface={finish?:string;meshKey?:string};
type Elevation=GeometryData & Required<Pick<GeometryData,"colors"|"indices"|"normals">>;
type Rect={id:number;p:string;x0:number;x1:number;y0:number;y1:number};
type Bay={wall:Rect;pane:Rect;bottom:number;top:number;pitch:number;room:number};
const quant=(v:number)=>Math.round(v*1000);

function rectangles(g:Elevation){
  const rects:Rect[]=[];
  for(let i=0;i<g.indices.length;i+=6){
    const a=g.indices[i],b=g.indices[i+1],c=g.indices[i+2],d=g.indices[i+5];
    if(g.indices[i+3]!==a||g.indices[i+4]!==c)continue;
    const pos=g.positions,n=g.normals;
    const axis=Math.abs(n[a*3])>.999?0:Math.abs(n[a*3+2])>.999?2:-1;
    if(axis<0)continue;
    const u=2-axis,coord=(j:number,k:number)=>quant(pos[3*j+k]);
    const plane=coord(a,axis);
    if([b,c,d].some(j=>coord(j,axis)!==plane)||coord(a,1)!==coord(b,1)||coord(c,1)!==coord(d,1)||
      coord(a,u)!==coord(d,u)||coord(b,u)!==coord(c,u))continue;
    const x0=Math.min(coord(a,u),coord(b,u)),x1=Math.max(coord(a,u),coord(b,u)),y0=coord(a,1),y1=coord(c,1);
    if(x0<x1&&y0<y1)rects.push({id:i,p:[axis,Math.sign(n[3*a+axis]),plane].join("/"),x0,x1,y0,y1});
  }
  return rects;
}

function index(rects:Rect[],key:(r:Rect)=>string){
  const map=new Map<string,Rect|null>();
  for(const r of rects){const k=r.p+"/"+key(r);map.set(k,map.has(k)?null:r);}
  return map;
}

function remainder(g:Elevation,skip:Set<number>):GeometryData|undefined{
  const ids=new Map<number,number>(),positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  for(let i=0;i<g.indices.length;i++){
    if(skip.has(i-i%6))continue;
    const old=g.indices[i];
    let id=ids.get(old);
    if(id===undefined){
      id=ids.size;ids.set(old,id);
      positions.push(...g.positions.slice(old*3,old*3+3));
      normals.push(...g.normals.slice(old*3,old*3+3));
      if(g.uvs)uvs.push(...g.uvs.slice(old*2,old*2+2));
      colors.push(...g.colors.slice(old*4,old*4+4));
    }
    indices.push(id);
  }
  if(indices.length)return {positions:new Float32Array(positions),normals:new Float32Array(normals),
    uvs:new Float32Array(uvs),colors:new Float32Array(colors),indices:new Uint32Array(indices)};
}

export function skylineBays<T extends Surface>(sky:T[],geometry:Map<string,GeometryData>,facade:string,floors:number){
  if(facade!=="plain"||floors<4)return;
  const parts=["plain","metal","street-glazing"].map(f=>sky.find(p=>p.finish===f));
  const meshes=parts.map(p=>p?.meshKey?geometry.get(p.meshKey):undefined);
  if(!meshes.every((g):g is Elevation=>!!g?.colors?.length&&!!g.indices?.length&&!!g.normals?.length)||!meshes[2].uvs)return;
  const [walls,frames,panes]=meshes.map(rectangles);
  const box=(r:Rect)=>[r.x0,r.x1,r.y0,r.y1].join(",");
  const metal=index(frames,box);
  const left=index(walls,r=>[r.x1,r.y0,r.y1].join(","));
  const right=index(walls,r=>[r.x0,r.y0,r.y1].join(","));
  const below=index(walls,r=>[r.x0,r.x1,r.y1].join(","));
  const above=index(walls,r=>[r.x0,r.x1,r.y0].join(","));
  const removed=meshes.map(()=>new Set<number>());
  const columns=new Map<string,Bay[]>();
  for(const pane of panes){
    const {x0,x1,y0,y1}=pane,p=pane.p+"/";
    const l=x0-55,r=x1+55,b=y0-55,t=y1+55;
    const trim=[[l,x0,b,t],[x1,r,b,t],[x0,x1,b,y0],[x0,x1,y1,t]].map(v=>metal.get(p+v.join(",")));
    const west=left.get(p+[l,b,t]),east=right.get(p+[r,b,t]);
    if(!west||!east||!trim.every((q):q is Rect=>!!q))continue;
    const low=below.get(p+[west.x0,east.x1,b]),high=above.get(p+[west.x0,east.x1,t]);
    if(!low||!high)continue;
    const solids=[west,east,low,high],wallMesh=meshes[0];
    const color=(q:Rect)=>wallMesh.colors!.slice(wallMesh.indices[q.id]*4,wallMesh.indices[q.id]*4+3).join(",");
    if(solids.some(q=>removed[0].has(q.id)||color(q)!==color(west))||trim.some(q=>removed[1].has(q.id)))continue;
    solids.forEach(q=>removed[0].add(q.id));trim.forEach(q=>removed[1].add(q.id));removed[2].add(pane.id);
    const pitch=high.y1-low.y0;
    const j=meshes[2].indices[pane.id]*2,uv=meshes[2].uvs;
    const room=Math.floor(uv[j])+8*Math.floor(uv[j+1]);
    const key=[p,west.x0,east.x1,x0,x1,pitch,y0-low.y0,y1-low.y0,color(west),room].join("|");
    const column=columns.get(key)??[];column.push({wall:low,pane,bottom:low.y0,top:high.y1,pitch,room});columns.set(key,column);
  }
  if(!columns.size)return;
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  const wallMesh=meshes[0];
  function sheet(first:Bay,top:number){
    const {wall,pane,bottom,pitch}=first,w=wall.x1-wall.x0;
    // Integer UV tag holds the two glazing fractions. Fractional UVs follow
    // the real bay centre and floor pitch, including across merged storeys.
    const tag=129*Math.round(128*(pane.x1-pane.x0)/w)+Math.round(128*(pane.y1-pane.y0)/pitch);
    const base=positions.length/3;
    for(const corner of [0,1,2,5]){
      const j=wallMesh.indices[wall.id+corner],k=j*3,n=wallMesh.normals;
      const x=wallMesh.positions[k],z=wallMesh.positions[k+2],y=corner>=2?top:bottom;
      const u=quant(Math.abs(n[k])>.999?z:x);
      positions.push(x,y/1000,z);normals.push(n[k],n[k+1],n[k+2]);
      uvs.push(tag*4+1.5+(u-(pane.x0+pane.x1)*.5)/w,first.room*256+4.5+(y-(pane.y0+pane.y1)*.5)/pitch);
      colors.push(...wallMesh.colors!.slice(j*4,j*4+4));
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  for(const column of columns.values()){
    column.sort((a,b)=>a.bottom-b.bottom);
    let run=column[0],top=run.top;
    for(const next of column.slice(1)){
      if(next.bottom!==top){sheet(run,top);run=next;}
      top=next.top;
    }
    sheet(run,top);
  }
  const seed=parts[0]!;
  for(let k=0;k<3;k++){
    const part=parts[k]!,g=meshes[k],key=part.meshKey+"-remainder";
    const rest=remainder(g,removed[k]);
    const slot=sky.indexOf(part);
    if(!rest){sky.splice(slot,1);continue;}
    geometry.set(key,rest);sky[slot]={...part,meshKey:key};
  }
  const key=seed.meshKey+"-bays";
  geometry.set(key,{positions:new Float32Array(positions),normals:new Float32Array(normals),uvs:new Float32Array(uvs),
    colors:new Float32Array(colors),indices:new Uint32Array(indices)});
  sky.push({...seed,meshKey:key,finish:"skyline-bays"});
}
