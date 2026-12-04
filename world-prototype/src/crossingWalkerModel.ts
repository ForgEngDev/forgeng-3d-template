import type {GeometryData} from "forgeng";
import type {V3} from "./contracts.ts";
import type {CapeWalker} from "./capeCrossingWalkers.ts";
import {rgb} from "../../src/scene/materials.ts";

type Ring = [height:number,halfWidth:number,halfDepth:number,forward?:number];
type Part = "head"|"coat"|"leg"|"arm";

// Local +Z faces forward. Legs and arms are modeled from the hip and shoulder down.
export function crossingWalkerMesh(part:Part):GeometryData & {skipTangentGeneration:true}{
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
  function section(rings:Ring[],hex:string){
    const tint=rgb(hex),sides=8;
    const hoops=rings.map(([y,rx,rz,z=0])=>Array.from({length:sides},(_,i):V3=>{
      const angle=(i+.5)*2*Math.PI/sides;
      return [rx*Math.cos(angle),y,z+rz*Math.sin(angle)];
    }));
    function face(points:V3[]){
      const [a,b,c]=points,ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
      const n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
      const size=Math.hypot(...n),first=positions.length/3;
      for(const p of points){positions.push(...p);normals.push(n[0]/size,n[1]/size,n[2]/size);colors.push(...tint,1);}
      for(let i=1;i<points.length-1;i++)indices.push(first,first+i,first+i+1);
    }
    for(let k=1;k<hoops.length;k++)for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      face([hoops[k-1][i],hoops[k][i],hoops[k][j],hoops[k-1][j]]);
    }
    face(hoops[0]);face(hoops.at(-1)!.slice().reverse());
  }
  if(part==="head"){
    section([[1.40,.073,.066],[1.54,.075,.075]],"#be8f73");
    section([[1.48,.072,.080,.014],[1.54,.104,.093,.018],[1.66,.113,.106],[1.71,.090,.087]],"#e4b397");
    section([[1.635,.114,.106,-.018],[1.70,.107,.103,-.009],[1.74,.074,.064]],"#46372e");
  }else if(part==="coat"){
    section([[.79,.162,.105],[.96,.176,.132],[1.26,.206,.128],[1.36,.233,.13],[1.43,.158,.094]],"#ffffff");
  }else if(part==="leg"){
    section([[-.77,.056,.057],[-.47,.073,.077,.009],[-.38,.083,.087],[0,.096,.107]],"#4f5660");
    section([[-.825,.068,.122,.04],[-.785,.072,.124,.04],[-.746,.061,.071]],"#322e2d");
  }else{
    section([[-.53,.052,.049,.046],[-.47,.053,.052,.037],[-.41,.044,.048,.027]],"#c09c84");
    section([[-.44,.053,.061,.028],[-.25,.057,.071],[0,.082,.089]],"#f7f5f0");
  }
  return {positions,normals,colors,indices,skipTangentGeneration:true};
}

const coats=["#607a87","#965c4a","#658168","#aa8656","#697799","#695f77","#969e9c","#7c6a55"].map(rgb);
const skin=["#fff4e8","#c3a58c","#e4bd99","#ad8a77"].map(rgb);
const white=[1,1,1,1] as const;

/** Orient a limb about its attachment point before applying pedestrian heading. */
export function drawCrossingWalker(person:CapeWalker,floor:number,
  draw:(part:Part,m:Float32Array,tint:readonly number[])=>void){
  const {position,variant,gait,heading}=person;
  const scale=.93+.025*(variant%6),c=Math.cos(heading),s=Math.sin(heading);
  const moving=person.stage!=="waiting";
  const swing=moving?Math.sin(gait):0;
  // Keep a sole on the surface as the legs swing about the hips. The forward
  // toe of the supporting shoe is the lowest vertex of its eight-sided rim.
  const stride=.36*swing;
  const toe=.04+.122*Math.cos(Math.PI/8);
  const bob=.825*(Math.cos(stride)-1)+toe*Math.abs(Math.sin(stride));
  const paint=[...coats[variant%coats.length],1];
  function pose(part:Part,x:number,y:number,angle:number,tint:readonly number[]){
    const a=Math.cos(angle),b=Math.sin(angle);
    draw(part,new Float32Array([c*scale,0,-s*scale,0,s*b*scale,a*scale,c*b*scale,0,
      s*a*scale,-b*scale,c*a*scale,0,position[0]+c*x*scale,floor+(y+bob)*scale,position[2]-s*x*scale,1]),tint);
  }
  pose("head",0,0,0,[...skin[variant%skin.length],1]);
  pose("coat",0,0,0,paint);
  for(const side of [-1,1]){
    pose("leg",side*.095,.825,stride*side,white);
    pose("arm",side*.208,1.34,-.33*swing*side-.09,paint);
  }
}
