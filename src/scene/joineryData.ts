import {sealedJoinery} from './joineryFit.ts';
import { PROFILE, type BuildingPart, type PartGroup, type Vec3 } from "./buildingData.ts";
import type { SiteModel } from "./siteData.ts";

export interface HingedLeaf {
  id: string;
  pivot: Vec3; // world metres, bottom hinge position
  along: Vec3; // closed direction from hinge toward free edge
  outward: Vec3; // direction into which the leaf opens
  width: number;
  height: number;
  thickness: number;
}
export interface OperableOpening {
  id: string;
  type: "door" | "window";
  label: string;
  group: PartGroup;
  cutawayHidden: boolean;
  exterior: boolean;
  levelRange?: [number,number];
  floorBase?: number;
  pitch?: number;
  fixed?: boolean;
  glazing?: 'curtain';
  level?: number;
  maxAngle: number; // radians
  duration: number; // seconds for full travel
  connects: string[];
  leaves: HingedLeaf[];
}
export interface JoineryPiece {
  id: string;
  openingId: string;
  leafId: string;
  kind: "door" | "sash" | "glass" | "hardware";
  size: Vec3;
  local: Vec3; // U from hinge, Y from sill, depth across leaf
}

export interface JoineryData {openings:OperableOpening[];pieces:JoineryPiece[]}

/** A continuous facade strip can be clipped to one floor or visible floor groups. */
export function visiblePaneSlice(d:OperableOpening,leaf:HingedLeaf,p:Pick<JoineryPiece,"size"|"local">,level:number|null,groups:Record<PartGroup,boolean>,walkingLevel:number|null=null):{size:Vec3;local:Vec3}|null {
  if(!d.levelRange)return groups[d.group]&&(level===null||d.level===undefined||d.level===level)&&(walkingLevel===null||d.level===undefined||Math.abs(d.level-walkingLevel)<=2)?{size:p.size,local:p.local}:null;
  let [from,to]=d.levelRange;
  if(walkingLevel!==null){from=Math.max(from,walkingLevel-2);to=Math.min(to,walkingLevel+2);}
  if(level!==null){from=Math.max(from,level);to=Math.min(to,level);}
  if(!groups.ground)from=Math.max(from,1);
  if(!groups.upper)to=Math.min(to,0);
  if(from>to)return null;
  const bottom=Math.max(leaf.pivot[1],d.floorBase!+from*d.pitch!+.03),top=Math.min(leaf.pivot[1]+leaf.height,d.floorBase!+(to+1)*d.pitch!-.03);
  if(top<=bottom)return null;
  const size:Vec3=[p.size[0],top-bottom,p.size[2]],local:Vec3=[p.local[0],bottom-leaf.pivot[1]+size[1]/2,p.local[2]];
  return {size,local};
}

/** Moving leaves fit the existing 50 mm frames. Wide windows have two
 * casements; small windows one. Passages remain empty. Windows and doors
 * open into their rooms. A specified mounting plane seats domestic exterior
 * leaves inside the reveal, behind the shallow fixed frame.
 */
export function generateJoinery(model: SiteModel): { openings: OperableOpening[]; pieces: JoineryPiece[] } {
  if(model.customJoinery)return sealedJoinery(model.customJoinery);
  const openings: OperableOpening[] = [], pieces: JoineryPiece[] = [];
  const walls=new Map(model.walls.map(w=>[w.id,w]));
  const roomsById=new Map(model.rooms.map(r=>[r.id,r]));
  const wallSolids=new Map<string,BuildingPart[]>();
  for(const p of model.parts)if(p.kind==="wall"&&p.wallId&&!p.shape){
    if(!wallSolids.has(p.wallId))wallSolids.set(p.wallId,[]);
    wallSolids.get(p.wallId)!.push(p);
  }
  for (const opening of model.openings) {
    if (opening.type === "passage") continue;
    const wall=walls.get(opening.wallId)!;
    const solids=wallSolids.get(wall.id)??[];
    if(!solids.length && opening.baseY===undefined) throw new Error("Nedostaje zid otvora: "+opening.id);
    const group=solids[0]?.group ?? (opening.level!<0?"basement":opening.level===0?"ground":"upper");
    const floor=opening.baseY ?? Math.min(...solids.map(p=>p.center[1]-p.size[1]/2));
    const rooms=wall.rooms.map(id=>roomsById.get(id)!);
    const room=rooms.find(r=>opening.connects.includes(r.id)&&!r.corridor) ?? rooms.find(r=>!r.corridor) ?? rooms[0];
    const roomSide=(wall.axis==="x"?(room.z0+room.z1)/2:(room.x0+room.x1)/2)>wall.at?1:-1;
    const sign=roomSide;
    const normal:Vec3=wall.axis==="x"?[0,0,sign]:[sign,0,0];
    const entrance=opening.type==='door'&&wall.exterior&&!opening.glazed&&opening.connects.includes('outside')&&(opening.level??0)===0;
    const thickness=opening.type==="door"?(entrance?.07:.04):.05;
    const clearStart=(opening.offset+PROFILE.frame)/1000;
    const clearWidth=(opening.width-2*PROFILE.frame)/1000;
    const height=(opening.height-PROFILE.frame*(opening.type==="door"?1:2))/1000-.012;
    const bottom=floor+(opening.sill+(opening.type==="window"?PROFILE.frame:0))/1000+.008;
    const count=opening.fixed?Math.ceil(clearWidth/((opening.maxPaneWidth??1500)/1000)):(opening.type==="window"&&clearWidth>1||opening.type==="door"&&clearWidth>1.6)?2:1, gap=.004;
    const leafWidth=(clearWidth-gap*(count+1))/count;
    const levelLabel=opening.level!==undefined?(opening.level<0?"Po":opening.level===0?"P":`${opening.level}. sprat`):group==="ground"?"P":group==="upper"?"S":group==="basement"?"Po":"Pk";
    const sideLabel=wall.axis==="x"?(wall.at===model.depth?"prednji":"zadnji"):(wall.at===model.width?"desni":"levi");
    const item:OperableOpening={id:opening.id,type:opening.type,group,exterior:wall.exterior,
      cutawayHidden:solids.some(p=>!!p.cutawayHidden),fixed:opening.fixed,level:opening.level,maxAngle:opening.fixed?0:Math.PI/2,
      duration:opening.type==="door"?.85:1.05,connects:[...opening.connects],leaves:[],
      label:`${levelLabel} · ${opening.type==="door"?(wall.exterior?"Ulaz / izlaz":"Vrata"):"Prozor"} · ${room.name.replace(/^(Po|P|S) · /,"")}${opening.type==="window"?" · "+sideLabel:""}`};
    for(let i=0;i<count;i++) {
      const direction=!opening.fixed&&i===1?-1:1;
      const u=clearStart+(opening.fixed?gap+i*(leafWidth+gap):i===1?clearWidth-gap:gap);
      const v=wall.at/1000+(opening.mountOffset!==undefined?opening.mountOffset/1000:sign*(wall.thickness/2000+thickness/2+gap));
      const leaf:HingedLeaf={id:`${opening.id}:leaf-${i}`,width:leafWidth,height,thickness,
        pivot:wall.axis==="x"?[u-model.width/2000,bottom,v-model.depth/2000]:[v-model.width/2000,bottom,u-model.depth/2000],
        along:wall.axis==="x"?[direction,0,0]:[0,0,direction],outward:normal};
      item.leaves.push(leaf);
      const add=(id:string,kind:JoineryPiece["kind"],size:Vec3,local:Vec3)=>pieces.push({id:leaf.id+":"+id,openingId:item.id,leafId:leaf.id,kind,size,local});
      if(item.type==="door"&&!opening.glazed) {
        add("panel","door",[leafWidth,height,thickness],[leafWidth/2,height/2,0]);
        if(entrance)for(const side of [-1,1])for(const [j,y,h] of [[0,height*.25,height*.32],[1,height*.70,height*.44]])
          add(`raised-panel-${side}-${j}`,'door',[leafWidth-.22,h,.012],[leafWidth/2,y,side*(thickness/2+.006)]);
      }
      else {
        const frame=.045;
        add("left","sash",[frame,height,thickness],[frame/2,height/2,0]);
        add("right","sash",[frame,height,thickness],[leafWidth-frame/2,height/2,0]);
        add("bottom","sash",[leafWidth-2*frame,frame,thickness],[leafWidth/2,frame/2,0]);
        add("top","sash",[leafWidth-2*frame,frame,thickness],[leafWidth/2,height-frame/2,0]);
        add("pane","glass",[leafWidth-2*frame,height-2*frame,.006],[leafWidth/2,height/2,0]);
      }
      if(opening.fixed)continue;
      for(const [j,y] of [.15,height-.15].entries())
        add(`hinge-${j}`,"hardware",[.025,.07,.025],[-.014,y,0]);
      const insideHandleSide=-leaf.along[2]*normal[0]+leaf.along[0]*normal[2];
      for(const side of (item.type==='window'?[insideHandleSide]:[-1,1])) {
        const y=item.type==="door"?1.02:height/2;
        add(`handle-${side}`,"hardware",entrance?[.025,.38,.025]:[.1,.025,.025],[leafWidth-.085,y,side*(thickness/2+.025)]);
        add(`stem-${side}`,"hardware",[.025,.025,.0125],[leafWidth-.035,y,side*(thickness/2+.00625)]);
      }
    }
    openings.push(item);
  }
  return sealedJoinery({openings,pieces});
}

export function leafMatrix(leaf:HingedLeaf,angle:number,local:Vec3,size:Vec3,separation=0):Float32Array {
  const c=Math.cos(angle),s=Math.sin(angle);
  const dx=leaf.along[0]*c+leaf.outward[0]*s, dz=leaf.along[2]*c+leaf.outward[2]*s;
  // Positive determinant for either hinge side: never mirror cube winding.
  const nx=-dz,nz=dx;
  const [u,y,v]=local;
  return new Float32Array([dx*size[0],0,dz*size[0],0,0,size[1],0,0,nx*size[2],0,nz*size[2],0,
    leaf.pivot[0]*(1+separation)+dx*u+nx*v,leaf.pivot[1]*(1+separation)+y,
    leaf.pivot[2]*(1+separation)+dz*u+nz*v,1]);
}
