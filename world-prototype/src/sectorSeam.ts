import type {RenderTile} from "./geometry.ts";
import type {OpeningHeightfield} from "./sectorBackdrop.ts";

/** Bridge the exact boundary to the neighbour's 16 m grid while that neighbour is still distant. */
export function sectorSeam(tiles:RenderTile[],field:OpeningHeightfield,span:number,col:number,row:number,axis:0|2,high:boolean){
  const origin=axis===0?field.west:field.north,otherOrigin=axis===0?field.north:field.west;
  const edge=origin+((axis===0?col:row)+(high?1:0))*span,other=axis===0?2:0;
  if(edge===origin || edge===origin+(field.n-1)*field.step)return;
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  const grid=(edge-origin)/field.step;
  const height=(along:number)=>{
    const t=(along-otherOrigin)/field.step,j=Math.max(0,Math.min(field.n-2,Math.floor(t))),u=t-j;
    const a=axis===0?j*field.n+grid:grid*field.n+j,delta=axis===0?field.n:1;
    return (field.heights[a]*(1-u)+field.heights[a+delta]*u)/8;
  };
  for(const tile of tiles){
    const p=tile.positions;
    const tileOrigin=p[axis],tileSpan=span/2;
    if(edge!==tileOrigin && edge!==tileOrigin+tileSpan)continue;
    const edgeVertex=new Uint8Array(p.length/3);
    for(let i=axis;i<p.length;i+=3)if(Math.abs(p[i]-edge)<.0001)edgeVertex[(i-axis)/3]=1;
    const face=tile.indices;
    for(let i=0;i<face.length;i+=3){
      const a=face[i],b=face[i+1],c=face[i+2];
      if(edgeVertex[a]+edgeVertex[b]+edgeVertex[c]!==2)continue;
      const start=edgeVertex[a]?a:b,finish=start===a&&edgeVertex[b]?b:c;
      const x0=p[start*3+other],x1=p[finish*3+other];
      if(x0===x1)continue;
      const lo=Math.min(x0,x1),hi=Math.max(x0,x1),y0=p[start*3+1],y1=p[finish*3+1];
      let next=lo;
      while(next<hi){
        const left=next;
        next=Math.min(hi,otherOrigin+(Math.floor((left-otherOrigin)/field.step)+1)*field.step);
        const exact=(v:number)=>y0+(v-x0)/(x1-x0)*(y1-y0);
        const aHeight=exact(left),bHeight=exact(next),aLow=height(left),bLow=height(next);
        if(Math.max(Math.abs(aHeight-aLow),Math.abs(bHeight-bLow))<.015)continue;
        const id=positions.length/3;
        for(const [along,y] of [[left,aHeight],[next,bHeight],[left,aLow],[next,bLow]]){
          const x=axis===0?edge:along,z=axis===0?along:edge;
          positions.push(x,y,z);normals.push(0,1,0);uvs.push(x/16,z/16);
        }
        // Either surface can be higher. Both sides of the short transition are visible.
        indices.push(id,id+1,id+2,id+1,id+3,id+2,id+2,id+1,id,id+2,id+3,id+1);
      }
    }
  }
  if(indices.length)return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),uvs:Float32Array.from(uvs),indices:Uint32Array.from(indices)};
}
