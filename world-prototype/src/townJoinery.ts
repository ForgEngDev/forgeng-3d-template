import {facadeGeometry} from "./townFacades.ts";
import {windowUV} from "./windowAtlas.ts";
import type {TownPart} from "./townArchitecture.ts";
import {leafMatrix,type JoineryData} from "../../src/scene/joineryData.ts";
import {cubeGeometry} from "../../src/scene/exporter.ts";
import {joinerySurface,rgb} from "../../src/scene/materials.ts";
import type {V3} from "./contracts.ts";

const cube=cubeGeometry();
const finishes={sash:rgb("#65716e"),hardware:rgb("#444847"),door:rgb("#805b41"),sill:rgb("#b6aa96"),glass:[1,1,1]};
const catalogSash=rgb(joinerySurface("plastic").color);
type Streams=ReturnType<typeof streams>;
function streams(){return {positions:[] as number[],normals:[] as number[],uvs:[] as number[],colors:[] as number[],indices:[] as number[]};}
function pack(g:Streams){
  return {positions:new Float32Array(g.positions),normals:new Float32Array(g.normals),colors:new Float32Array(g.colors),
    uvs:new Float32Array(g.uvs),indices:new Uint32Array(g.indices)};
}
export interface TownEntryLeaf {
  pivot:V3;
  trigger:V3;
  angle:number;
  solid:ReturnType<typeof pack>;
  glass:ReturnType<typeof pack>;
}

export function doorAngle(opening:JoineryData["openings"][number]){
  const span=opening.leaves.reduce((total,l)=>total+l.width,0);
  // Keep at least 90 cm of clear width when the aperture allows it.
  return Math.min(opening.maxAngle,Math.acos(Math.max(0,Math.min(.48,1-.90/span))));
}

/** Match surveyed buildings to the same swing and rendering as catalog joinery. */
export function townEntrance(id:string,pivot:V3,along:V3,outward:V3,width:number,height:number,glazed:boolean){
  const count=width>=1.8?2:1,span=width/count,thickness=.065;
  const leaves:JoineryData["openings"][number]["leaves"]=[];
  const pieces:JoineryData["pieces"]=[];
  for(let i=0;i<count;i++){
    const leafId=id+"/"+i;
    leaves.push({id:leafId,pivot:i===0?pivot:[pivot[0]+along[0]*width,pivot[1],pivot[2]+along[2]*width],
      along:i===0?along:[-along[0],0,-along[2]],outward,width:span,height,thickness});
    const add=(name:string,kind:JoineryData["pieces"][number]["kind"],local:V3,size:V3)=>{
      pieces.push({id:leafId+"/"+name,openingId:id,leafId,kind,local,size});
    };
    if(glazed){
      const stile=.075,rail=.105;
      add("hinge","sash",[stile/2,height/2,0],[stile,height,thickness]);
      add("latch","sash",[span-stile/2,height/2,0],[stile,height,thickness]);
      add("top","sash",[span/2,height-rail/2,0],[span-2*stile,rail,thickness]);
      add("bottom","sash",[span/2,rail/2,0],[span-2*stile,rail,thickness]);
      add("pane","glass",[span/2,height/2,0],[span-2*stile,height-2*rail,.01]);
    }else{
      add("panel","door",[span/2,height/2,0],[span,height,thickness]);
    }
    add("handle","hardware",[span-.125,1.02,0],[.095,.035,thickness+.08]);
  }
  return streetJoinery({openings:[{id,label:id,group:"ground",type:"door",exterior:true,cutawayHidden:false,
    maxAngle:Math.PI/2,duration:.5,connects:["outside"],leaves}],pieces},[]);
}

/** Across the street the interior is a filtered pane. Seat it at the same
 * depth as the catalog glass so that the wall still occludes it at an angle. */
export function streetWindowProxies(joinery:JoineryData,weather:TownPart[]){
  const leaves=new Map(joinery.openings.filter(o=>o.type==="window" && o.exterior)
    .map(o=>[o.id,o.leaves[0]]));
  const windows=weather.filter(p=>p.windowOpening);
  const glazing=facadeGeometry(windows),returns=streams();
  const finish=rgb("#adaba2"),inside=finish.map(channel=>channel*.78);
  for(const [index,panel] of windows.entries()){
    const leaf=leaves.get(panel.windowOpening!),axis=Math.abs(panel.face!)-1,side=Math.sign(panel.face!);
    if(!leaf)continue;
    const offset=index*12,front=glazing.positions[offset+axis];
    // Joinery uses 6 mm panes centred on the closed leaf pivot.
    const back=leaf.pivot[axis]+side*.003;
    if((front-back)*side<=0)continue;
    for(let corner=0;corner<4;corner++){
      const a=offset+3*corner,b=offset+3*((corner+1)%4);
      const normal=[0,0,0];
      if(corner===0 || corner===2)normal[1]=corner===0?1:-1;
      else normal[2-axis]=Math.sign(panel.center[2-axis]-glazing.positions[a+2-axis]);
      const start=returns.positions.length/3;
      for(let vertex=0;vertex<4;vertex++){
        const k=vertex===0 || vertex===3?a:b,inner=vertex>=2;
        returns.positions.push(inner && axis===0?back:glazing.positions[k],glazing.positions[k+1],
          inner && axis===2?back:glazing.positions[k+2]);
        returns.normals.push(...normal);returns.uvs.push(0,0);returns.colors.push(...(inner?inside:finish),1);
      }
      returns.indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    for(let corner=0;corner<4;corner++)glazing.positions[offset+3*corner+axis]=back;
  }
  return {glazing,returns:pack(returns)};
}

/** Compile the detailed casements and door leaves once per catalog model. */
export function streetJoinery(joinery:JoineryData,weather:TownPart[],useCatalogSash=false){
  const windows=new Map(weather.filter(p=>p.windowOpening).map(p=>[p.windowOpening!,p]));
  const glazing=streams(),entryGlass=streams(),sashes=streams(),doors=streams();
  const sash=useCatalogSash?catalogSash:finishes.sash;
  const colliders:TownPart[]=[];
  const leaves=new Map<string,{opening:JoineryData["openings"][number];leaf:JoineryData["openings"][number]["leaves"][number];
    moving?:{pivot:V3;trigger:V3;angle:number;solid:Streams;glass:Streams}}>();
  for(const opening of joinery.openings){
    if(!opening.exterior || opening.glazing==="curtain" || (opening.type==="window" && !windows.has(opening.id)))continue;
    const door=opening.type==="door",angle=door?doorAngle(opening):0;
    const operable=door && (opening.level??0)===0 && opening.connects.includes("outside");
    const trigger:V3=[0,0,0];
    if(operable){
      const span=opening.leaves.reduce((sum,leaf)=>sum+leaf.width,0);
      for(const {pivot,along,width} of opening.leaves){
        for(let i=0;i<3;i++)trigger[i]+=(pivot[i]+along[i]*width/2)*width/span;
      }
    }
    for(const leaf of opening.leaves){
      let moving;
      if(door){
        const m=leafMatrix(leaf,operable?angle:0,[leaf.width/2,leaf.height/2,0],[1,1,1]);
        if(operable){
          const delta=Math.atan2(leaf.along[0]*m[2]-leaf.along[2]*m[0],leaf.along[0]*m[0]+leaf.along[2]*m[2]);
          moving={pivot:leaf.pivot,trigger,angle:delta,solid:streams(),glass:streams()};
        }
        colliders.push({id:(operable?"open-leaf/":"closed-leaf/")+leaf.id,kind:"frame",variant:0,collisionOnly:true,
          center:[m[12],m[13],m[14]],size:[leaf.width,leaf.height,leaf.thickness],yaw:Math.atan2(m[2],m[0])});
      }
      leaves.set(leaf.id,{opening,leaf,moving});
    }
  }
  for(const p of joinery.pieces){
    const match=leaves.get(p.leafId);if(!match)continue;
    const {opening,leaf}=match,door=opening.type==="door",glass=p.kind==="glass";
    if(!door && p.kind==="hardware")continue;
    const g=door?(glass?match.moving?.glass??entryGlass:match.moving?.solid??doors):(glass?glazing:sashes);
    const m=leafMatrix(leaf,0,p.local,p.size);
    const color=p.kind==="sash"?sash:finishes[p.kind];
    for(let face=0;face<6;face++){
      const start=face*12,n=cube.normals!;
      const nx=m[0]*n[start]+m[4]*n[start+1]+m[8]*n[start+2];
      const ny=m[1]*n[start]+m[5]*n[start+1]+m[9]*n[start+2];
      const nz=m[2]*n[start]+m[6]*n[start+1]+m[10]*n[start+2];
      const len=Math.hypot(nx,ny,nz);
      if(glass && (face>1 || door && !match.moving && face!==1 ||
        !door && nx*leaf.outward[0]+nz*leaf.outward[2]>=0))continue;
      const first=g.positions.length/3;
      for(let j=0;j<4;j++){
        const k=start+j*3, x=cube.positions[k], y=cube.positions[k+1], z=cube.positions[k+2];
        g.positions.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]);
        g.normals.push(nx/len,ny/len,nz/len);g.colors.push(...color,1);
        const panel=glass?windows.get(opening.id):undefined;
        if(panel){
          // Both leaves address the SAME aperture in elevation coordinates,
          // regardless of hinges, mesh winding or which facade they face.
          const axis=Math.abs(panel.face!)===3?0:2,side=Math.sign(panel.face!)*(axis===0?1:-1);
          const point=g.positions.length-3;
          const u=side*2*(g.positions[point+axis]-panel.center[axis])/panel.size[axis];
          const v=2*(g.positions[point+1]-panel.center[1])/panel.size[1];
          g.uvs.push(...windowUV(opening.id,u,v,panel.size[axis],panel.roomCode));
        }else if(glass)g.uvs.push(-1,-1);
        else g.uvs.push(j===1||j===2?1:0,j<2?0:1);
      }
      g.indices.push(first,first+1,first+2,first,first+2,first+3);
    }
  }
  // Bridge the space between the weather skin and the load-bearing wall.
  // The room-side lining continues the jamb back to its real fixed frame.
  for(const part of weather){
    if(!part.reveal || !part.face)continue;
    const normal=Math.abs(part.reveal.normal)-1,depth=Math.abs(part.face)-1,tangent=3-normal-depth;
    const inward=-Math.sign(part.face),sign=Math.sign(part.reveal.normal),n=[0,0,0];n[normal]=sign;
    const winding=(tangent+1)%3===depth?1:-1;
    const corners=winding*inward===sign?[[0,0],[1,0],[1,1],[0,1]]:[[0,0],[0,1],[1,1],[1,0]];
    const start=sashes.positions.length/3;
    for(const [u,v] of corners){
      const pos=[...part.center];
      pos[normal]+=sign*part.size[normal]/2;
      pos[tangent]+=(u-.5)*part.size[tangent];
      pos[depth]+=inward*(v*part.reveal.depth-part.size[depth]/2);
      sashes.positions.push(...pos);sashes.normals.push(...n);sashes.uvs.push(u,v);sashes.colors.push(...sash,1);
    }
    sashes.indices.push(start,start+1,start+2,start,start+2,start+3);
    if(part.reveal.normal===2){
      // A sloped projecting sill sheds water outside the reveal. The return
      // at its back meets the existing weather face, so leave that face open.
      const side=Math.sign(part.face),across=2-depth,reach=.12,drop=.014;
      for(let f=0;f<6;f++){
        const at=f*12,normal=cube.normals!.slice(at,at+3);
        if(normal[depth]===-side)continue;
        normal[depth]+=normal[1]*side*drop/reach;
        const length=Math.hypot(...normal),first=sashes.positions.length/3;
        for(let i=0;i<4;i++){
          const v=cube.positions.slice(at+i*3,at+i*3+3),pos=[...part.center],t=.5+side*v[depth];
          pos[depth]+=side*(part.size[depth]/2+reach*t);
          pos[1]+=v[1]*.07-t*drop;pos[across]+=v[across]*(part.size[across]+.12);
          sashes.positions.push(...pos);sashes.normals.push(...normal.map(n=>n/length));sashes.colors.push(...finishes.sill,1);sashes.uvs.push(0,0);
        }
        sashes.indices.push(first,first+1,first+2,first,first+2,first+3);
      }
    }
  }
  const entries:TownEntryLeaf[]=[];
  for(const {moving} of leaves.values())if(moving)entries.push({...moving,solid:pack(moving.solid),glass:pack(moving.glass)});
  return {glazing:pack(glazing),entryGlass:pack(entryGlass),sashes:pack(sashes),doors:pack(doors),colliders,entries};
}

/** Preserve the room walls, window reveals and their collision solids. The
 * exterior material already owns the outward face, including at grazing angles. */
export function wallLining(parts:TownPart[]){
  const g=streams(),color=rgb("#cec8b8");
  for(const p of parts){
    if(!p.liningFace)continue;
    for(let face=0;face<6;face++){
      const start=face*12,n=cube.normals!;
      if(n[start]===Math.sign(p.liningFace) && Math.abs(p.liningFace)===1 ||
         n[start+2]===Math.sign(p.liningFace) && Math.abs(p.liningFace)===3)continue;
      const first=g.positions.length/3;
      for(let i=0;i<4;i++){
        const k=start+i*3;
        for(let a=0;a<3;a++){g.positions.push(p.center[a]+p.size[a]*cube.positions[k+a]);g.normals.push(n[k+a]);}
        g.uvs.push(i===1||i===2?1:0,i<2?0:1);g.colors.push(...color,1);
      }
      g.indices.push(first,first+1,first+2,first,first+2,first+3);
    }
  }
  return pack(g);
}
