import type { Road, V3, World } from "./contracts.ts";
import type { MeshData } from "./geometry.ts";
import { random, seedOf } from "./math.ts";
import { CORE_WEST, CORE_NORTH, CORE_SIZE, Terrain } from "./terrain.ts";
import { corridorDistance } from "./woodland.ts";

export interface Outcrop {
  origin: V3; yaw: number; length: number; width: number; height: number;
  dx: number; dz: number; variant: number;
  source?: V3;
}

// Jointed ledges have a broken crest, an exposed face and a buried skirt.
// All instances of a variant share its small mesh and the existing stone maps.
function ledge(variant:number):MeshData {
  const rng=random(3103+variant*43), sides=7+variant;
  const rings:V3[][]=[[],[],[]];
  for(let i=0;i<sides;i++){
    const angle=(i+.55*(rng()-.5))*2*Math.PI/sides;
    const x=Math.cos(angle)*(.82+.18*rng()),z=Math.sin(angle)*(.80+.20*rng());
    rings[0].push([x,-1.1,z]);
    rings[1].push([x*(.83+.16*rng()),.03+.41*rng(),z*(.81+.18*rng())]);
    rings[2].push([x*(.33+.39*rng())+.15,.57+.29*x+.18*z+.18*rng(),z*(.43+.34*rng())-.12]);
  }
  const mesh:MeshData={positions:[],indices:[],normals:[],uvs:[]};
  function face(a:V3,b:V3,c:V3){
    const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
    const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0];
    const magnitude=Math.hypot(nx,ny,nz), start=mesh.positions.length/3;
    for(const point of [a,b,c]){
      mesh.positions.push(...point);
      mesh.normals.push(nx/magnitude,ny/magnitude,nz/magnitude);
      const [x,y,z]=point;
      if(Math.abs(ny)>Math.max(Math.abs(nx),Math.abs(nz)))mesh.uvs.push(x*1.6,z);
      else mesh.uvs.push(Math.abs(nx)>Math.abs(nz)?z:x*1.6,-y*.7);
    }
    mesh.indices.push(start,start+1,start+2);
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    for(let k=0;k<2;k++){
      const lo=rings[k],hi=rings[k+1];
      face(lo[i],hi[i],lo[j]); face(lo[j],hi[i],hi[j]);
    }
    face(rings[2][i],[.12,.92,-.04],rings[2][j]);
  }
  return mesh;
}
export const rockShapes=[0,1,2,3].map(ledge);

export function rockMatrix(r:Outcrop){
  const c=Math.cos(r.yaw),s=Math.sin(r.yaw),x=c*r.length,z=-s*r.length;
  const u=s*r.width,v=c*r.width;
  return new Float32Array([x,r.dx*x+r.dz*z,z,0, 0,r.height,0,0, u,r.dx*u+r.dz*v,v,0,...r.origin,1]);
}

// Each rockfall is generated contiguously. This stays true after selecting
// a mesh variant and lets the renderer discard a whole apron at once.
export function rockfallBounds(stones:Outcrop[]) {
  const falls:{start:number;end:number;center:V3;radius:number;largest:number}[]=[];
  for(let i=0;i<stones.length;i++){
    const stone=stones[i],p=stone.origin;
    let fall=falls.at(-1);
    if(!fall || stones[fall.start].source!==stone.source){
      fall={start:i,end:i,center:p,radius:0,largest:0};
      falls.push(fall);
    }
    fall.end=i+1;
    fall.largest=Math.max(fall.largest,stone.length);
    fall.radius=Math.max(fall.radius,Math.hypot(p[0]-fall.center[0],p[1]-fall.center[1],p[2]-fall.center[2])
      +stone.length+stone.width+6*stone.height);
  }
  return falls;
}

export function planOutcrops(world:World,t:Terrain,roads:Road[],trails:V3[][],town:V3) {
  const WEST=CORE_WEST,NORTH=CORE_NORTH,EAST=WEST+CORE_SIZE,SOUTH=NORTH+CORE_SIZE;
  const rng=random(seedOf(world.settings.seed,"rock-beds"));
  const clear=corridorDistance([...roads,...trails.map(points=>({points,width:3.6}))],17);
  const rocks:Outcrop[]=[];
  // Follow the fall line from exposed bedrock. Deposit a fan only after the
  // trajectory reaches a lower, gentler foot. Roads and paths stop the run.
  function permitted(x:number,z:number,r:number){
    return x-r>WEST && x+r<EAST && z-r>NORTH && z+r<SOUTH && !(x<150 && Math.abs(z)<156)
      && !(Math.abs(x-town[0])<190+r && Math.abs(z-town[2])<160+r) && clear(x,z)>r+2;
  }
  const fans=new Set<string>();
  function deposit(source:V3,x:number,z:number,h:number,ux:number,uz:number,small:boolean){
    const key=Math.floor(x/6)+","+Math.floor(z/6);
    if(fans.has(key))return;
    fans.add(key);
    const count=small?9+Math.floor(rng()*9):30+Math.floor(rng()*18);
    for(let i=0;i<count;i++){
      const size=.12+(small ? .95 : 1.25+Math.min(source[1]-h,14)*.065)*rng()**2.6;
      const along=(rng()-.65)*9+size*2.2,offset=(rng()-.5)*(9+Math.max(0,along)*1.5);
      const px=x+ux*along-uz*offset,pz=z+uz*along+ux*offset;
      if(!permitted(px,pz,size))continue;
      const y=t.surface(px,pz);
      if(y<world.settings.water+.4 || y>source[1]-2)continue;
      const dx=(t.surface(px+1,pz)-t.surface(px-1,pz))/2,dz=(t.surface(px,pz+1)-t.surface(px,pz-1))/2;
      if(Math.hypot(dx,dz)>.48)continue;
      rocks.push({origin:[px,y-size*.12,pz],source,yaw:rng()*2*Math.PI,length:size,
        width:size*(.53+.37*rng()),height:size*(.48+.37*rng()),dx:dx*.45,dz:dz*.45,variant:Math.floor(rng()*rockShapes.length)});
    }
  }
  function bed(cx:number,cz:number){
    if(!permitted(cx,cz,1))return;
    const source:V3=[cx,t.surface(cx,cz),cz];
    let x=cx,z=cz,h=source[1],ux=0,uz=0;
    for(let step=0;step<46;step++){
      const gx=t.surface(x-3,z)-t.surface(x+3,z),gz=t.surface(x,z-3)-t.surface(x,z+3);
      const magnitude=Math.hypot(gx,gz),grade=magnitude/6;
      if(step===0 && grade<.48)return;
      if(step>=3 && source[1]-h>2.4 && grade<.30){
        deposit(source,x,z,h,ux,uz,false);
        return;
      }
      if(magnitude<.08)return;
      ux=.30*ux+.70*gx/magnitude;uz=.30*uz+.70*gz/magnitude;
      const len=Math.hypot(ux,uz);ux/=len;uz/=len;
      const nx=x+ux*1.9,nz=z+uz*1.9,ny=t.surface(nx,nz);
      if(ny>=h+.06 || !permitted(nx,nz,.15))return;
      x=nx;z=nz;h=ny;
    }
  }
  for(let row=NORTH+20;row<SOUTH-20;row+=42)for(let col=95;col<EAST-24;col+=42){
    const x=col+24*rng(),z=row+24*rng();
    bed(x,z);
  }
  // Road cuts and trail-side exposures reveal additional strata on the uphill bank.
  // Sample in metres so the frequency is independent of the route tessellation.
  const link=roads.find(r=>r.id==="regional-link");
  for(const path of [...trails,...(link?[link.points]:[])]){
    let station=0, next=13;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],vx=b[0]-a[0],vz=b[2]-a[2],length=Math.hypot(vx,vz);
      while(next<station+length){
        const u=(next-station)/length,x=a[0]+u*vx,z=a[2]+u*vz,offset=10+rng()*13;
        const ox=-vz/length*offset,oz=vx/length*offset;
        const side=t.surface(x+ox,z+oz)>t.surface(x-ox,z-oz)?1:-1;
        if(t.surface(x+side*ox,z+side*oz)>t.surface(x,z)+offset*.18)bed(x+side*ox,z+side*oz);
        next+=14+rng()*13;
      }
      station+=length;
    }
  }
  // Small aprons also collect below short scarps between the major fall lines.
  for(let row=NORTH+16;row<SOUTH-16;row+=14)for(let col=100;col<EAST-16;col+=14){
    const x=col+Math.floor(rng()*11),z=row+Math.floor(rng()*11);
    const gx=t.height(x+4,z)-t.height(x-4,z),gz=t.height(x,z+4)-t.height(x,z-4);
    const rise=Math.hypot(gx,gz);
    if(rise<.9 || rise>3.7 || !permitted(x,z,2))continue;
    const ux=gx/rise,uz=gz/rise,sx=x+12*ux,sz=z+12*uz;
    const foot=t.surface(x,z),head=t.surface(sx,sz);
    if(head-foot<6.4 || !permitted(sx,sz,1) || !permitted(x+6*ux,z+6*uz,1))continue;
    deposit([sx,head,sz],x,z,foot,-ux,-uz,true);
  }
  return rocks;
}

/** Use the rendered triangles for foot height, including tilted and overlapping ledges. */
export function rockSurface(rocks:Outcrop[]){
  interface Entry {r:Outcrop;c:number;s:number}
  const cells=new Map<number,Entry[]>();
  for(const r of rocks){
    const [x,,z]=r.origin, radius=r.length+r.width, e={r,c:Math.cos(r.yaw),s:Math.sin(r.yaw)};
    for(let j=Math.floor((z-radius)/24);j<=Math.floor((z+radius)/24);j++)
      for(let i=Math.floor((x-radius)/24);i<=Math.floor((x+radius)/24);i++){
        const key=j*256+i,cell=cells.get(key);
        if(cell)cell.push(e);else cells.set(key,[e]);
      }
  }
  return (x:number,z:number)=>{
    let top=-Infinity;
    const cell=cells.get(Math.floor(z/24)*256+Math.floor(x/24));
    if(!cell)return top;
    for(const {r,c,s} of cell){
      const dx=x-r.origin[0],dz=z-r.origin[2];
      const u=(c*dx-s*dz)/r.length,v=(s*dx+c*dz)/r.width;
      if(Math.abs(u)>1 || Math.abs(v)>1)continue;
      const pts=rockShapes[r.variant].positions;
      for(let i=0;i<pts.length;i+=9){
        const ax=pts[i],az=pts[i+2],bx=pts[i+3]-ax,bz=pts[i+5]-az,cx=pts[i+6]-ax,cz=pts[i+8]-az;
        const det=bx*cz-bz*cx;
        if(Math.abs(det)<1e-8)continue;
        const b=((u-ax)*cz-(v-az)*cx)/det,d=((v-az)*bx-(u-ax)*bz)/det;
        if(b<0 || d<0 || b+d>1)continue;
        const local=pts[i+1]*(1-b-d)+b*pts[i+4]+d*pts[i+7];
        top=Math.max(top,r.origin[1]+dx*r.dx+dz*r.dz+local*r.height);
      }
    }
    return top;
  };
}
