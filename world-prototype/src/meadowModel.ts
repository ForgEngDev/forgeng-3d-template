import type {GeometryData} from "forgeng";
import {random} from "./math.ts";

// The middle distance retains the longest blade of each tussock, at the exact
// same position as in the close mesh. Both draws use the same sequence.
export function meadowBlades(count=192,extent=1,tier:"all"|"base"|"detail"|"far"="all"):GeometryData{

  const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],uvs:number[]=[];
  const rng=random(6843),leavesPerRoot=6;
  function vertex(x:number,y:number,z:number,nx:number,nz:number,light:number,straw:number,u:number,v:number){
    const id=positions.length/3,n=Math.hypot(nx,1.12,nz);
    positions.push(x,y,z);normals.push(nx/n,1.12/n,nz/n);
    colors.push(light*(.89+.55*straw),light*(1+.09*straw),light*(.88-.15*straw),1);
    uvs.push(u,v);return id;
  }
  const tufts=Math.ceil(count/leavesPerRoot),columns=Math.ceil(Math.sqrt(tufts)),rows=Math.ceil(tufts/columns);
  let rootX=0,rootZ=0,direction=0,length=0;
  for(let i=0;i<count;i++){
    const leaf=i%leavesPerRoot,long=leaf===0;
    if(long){
      const tuft=i/leavesPerRoot;
      rootX=((tuft%columns+.08+.84*rng())/columns-.5)*1.55*extent;
      rootZ=((Math.floor(tuft/columns)+.08+.84*rng())/rows-.5)*1.55*extent;
      direction=rng()*Math.PI*2;length=.34+.29*rng();
    }
    const a=direction+leaf*2.4+(rng()-.5)*1.1,c=Math.cos(a),s=Math.sin(a);
    const x=rootX+(rng()-.5)*.075,z=rootZ+(rng()-.5)*.075;
    const h=length*(long?1.10:.54+.46*leaf/leavesPerRoot)*(.86+.23*rng());
    const w=(long?.014:.008)+.008*rng(),bend=h*(.30+.53*rng()),straw=.18+.37*rng();
    if(tier==="far"){
      if(!long)continue;
      // One tapered ribbon per original tuft. Lean and thickness keep a
      // silhouette both along the slope and from overhead.
      const width=w*2.9,b=positions.length/3;
      vertex(x-s*width,0,z+c*width,.25*c,.25*s,.83,0,0,0);
      vertex(x+s*width,0,z-c*width,.25*c,.25*s,.91,0,1,0);
      vertex(x+c*bend*.27+s*width*.74,h*.49,z+s*bend*.27-c*width*.74,.3*c,.3*s,1.07,straw,1,.52);
      vertex(x+c*bend,h*.87,z+s*bend,.3*c,.3*s,1.12,straw,.5,1);
      indices.push(b,b+2,b+1,b,b+3,b+2);
      continue;
    }
    if(tier==="base" && !long || tier==="detail" && long)continue;
    // Encode the transverse axis of retained leaves in the integer part of U.
    // The fractional part keeps the ordinary cross-leaf shading coordinate.
    const u=(v:number)=>tier==="base"?2+Math.round(((a+Math.PI*4)%(2*Math.PI))*64/(2*Math.PI))+.05+.90*v:v;
    const row=(t:number,width:number,light:number)=>[-1,1].map(side=>vertex(
      x+c*bend*t*t-side*s*width,h*(t-.13*t*t),z+s*bend*t*t+side*c*width,
      c*.35-side*s*.55,s*.35+side*c*.55,light*(1+.08*side),t*straw,u((side+1)/2),t));
    const [b0,b1]=row(0,w*.56,.51),[m0,m1]=row(.47,w,.88);
    const tip=vertex(x+c*bend,h*.87,z+s*bend,c*.36,s*.36,1.09,straw,u(.5),1);
    indices.push(b0,m0,b1,b1,m0,m1);
    if(long || leaf===2){
      const [a0,a1]=row(.78,w*.53,1.);
      indices.push(m0,a0,m1,m1,a0,a1,a0,tip,a1);
    }else indices.push(m0,tip,m1);
    // A minority of tillers carry a narrow, sunlit panicle above the leaves.
    if(i%29===0){
      const y=h*.87,head=h*.22;
      for(const side of [-1,1]){
        const floret=vertex(x+c*bend-s*side*w*1.12,y+head*.57,z+s*bend+c*side*w*1.12,c,s,1.18,.96,u((side+1)/2),1.5);
        const end=vertex(x+c*(bend+.028),y+head,z+s*(bend+.028),c,s,1.15,1,u(.5),1.8);
        indices.push(tip,floret,end);
      }
    }
  }
  return {positions,normals,colors,indices,uvs};
}
