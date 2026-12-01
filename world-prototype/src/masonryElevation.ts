import {rgb} from "../../src/scene/materials.ts";
import type {SiteModel} from "../../src/scene/siteData.ts";
import {fieldNoise,smooth} from "./math.ts";
import type {TownPart} from "./townArchitecture.ts";

// Integral of a smoothstep rise, used to filter subpixel contact over a
// skyline polygon. Both the bottom of a balcony and its ends have soft edges.
function rampArea(x:number,start:number,width:number){
  const t=Math.max(0,(x-start)/width);
  return width*(t>=1?t-.5:t*t*t*(1-.5*t));
}
function coverage(lo:number,hi:number,start:number,rise:number,end:number,fall:number){
  const area=(x:number)=>rampArea(x,start,rise)-rampArea(x,end,fall);
  return (area(hi)-area(lo))/(hi-lo);
}

/** Bake only broad changes in the wall finish. Brick, mortar and relief come
 * from the metric scanned maps and their mip chain, even on the skyline. */
export function masonryElevation(parts:TownPart[],model:SiteModel,skyline=false){
  const decks=model.parts.filter(p=>p.kind==="floor" && /:balcony\d+:slab$/.test(p.id));
  const ground=model.groundElevation/1000;
  const positions:number[]=[],normals:number[]=[],tangents:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  for(const p of parts){
    const across=Math.abs(p.face!)===3?0:2,depth=2-across,side=Math.sign(p.face!);
    const u=p.center[across],y=p.center[1],half=p.size[across]/2;
    const left=u-half,right=u+half,bottom=y-p.size[1]/2,top=y+p.size[1]/2;
    const plane=p.center[depth]+side*p.size[depth]/2;
    // Only a projecting slab attached to this face can shelter it. Keep the
    // contact local to the underside and let daylight in from its open sides.
    const shelters=decks.flatMap(deck=>{
      const offset=side*(deck.center[depth]-plane);
      const back=offset-deck.size[depth]/2,overhang=offset+deck.size[depth]/2;
      if(back<-.45 || back>.28 || overhang<.25)return [];
      const lo=deck.center[across]-deck.size[across]/2,hi=deck.center[across]+deck.size[across]/2;
      const underside=deck.center[1]-deck.size[1]/2,reach=Math.min(1.4,overhang*.72);
      if(right<lo-.24 || left>hi+.24 || top<underside-reach || bottom>underside+deck.size[1])return [];
      return [{lo,hi,underside,reach,thickness:deck.size[1]}];
    });
    const cuts=(lo:number,hi:number,interior:number[])=>{
      const result=[lo];
      for(const edge of interior.sort((a,b)=>a-b))
        if(edge>result[result.length-1]+.002 && edge<hi-.002)result.push(edge);
      result.push(hi);return result;
    };
    const rows=skyline?[bottom,top]:cuts(bottom,top,[ground+.44,...shelters.flatMap(s=>[s.underside-s.reach,s.underside,s.underside+s.thickness])]);
    let meanContact=0;
    if(skyline)for(const s of shelters){
      const across=coverage(left,right,s.lo-.24,.42,s.hi-.18,.42);
      const vertical=coverage(bottom,top,s.underside-s.reach,s.reach,s.underside,s.thickness);
      meanContact+=.27*across*vertical;
    }
    const tint=rgb(p.tint!),normalX=across===0?0:side,normalZ=across===0?side:0;
    const handedness=across===0?side:-side;
    for(let j=1;j<rows.length;j++){
      const loY=rows[j-1],hiY=rows[j];
      const relevant=skyline?[]:shelters.filter(s=>loY<s.underside+s.thickness && hiY>s.underside-s.reach);
      const cols=cuts(left,right,relevant.flatMap(s=>[s.lo-.24,s.lo+.18,s.hi-.18,s.hi+.24]));
      for(let k=1;k<cols.length;k++){
        const lo=cols[k-1],hi=cols[k],first=positions.length/3;
        const a=handedness>0?lo:hi,b=handedness>0?hi:lo;
        for(const [run,height] of [[a,loY],[b,loY],[b,hiY],[a,hiY]]){
          const x=across===0?run:plane,z=across===0?plane:run;
          positions.push(x,height,z);normals.push(normalX,0,normalZ);
          // The photograph is uploaded top row first. Its OpenGL normal has
          // positive green towards the top of the image, i.e. up the wall.
          tangents.push(across===0?1:0,0,across===2?1:0,handedness);uvs.push(run,-height);
          const grain=fieldNoise(x*.32+z*.19,height*.49,model.seed);
          const wash=1+grain*.085;
          const damp=(1-smooth((height-ground)/.44))*(.10+.085*grain);
          let contact=Math.min(.27,meanContact);
          for(const s of relevant){
            const opening=smooth((run-s.lo+.24)/.42)*smooth((s.hi+.24-run)/.42);
            const below=smooth(1-(s.underside-height)/s.reach);
            const above=1-smooth((height-s.underside)/s.thickness);
            contact=Math.max(contact,.27*opening*below*above);
          }
          const exposure=wash*(1-damp*(skyline?Math.min(1,.44/(top-bottom)):1))*(1-contact);
          colors.push(tint[0]*exposure,tint[1]*exposure,tint[2]*exposure,1);
        }
        indices.push(first,first+1,first+2,first,first+2,first+3);
      }
    }
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),tangents:new Float32Array(tangents),
    uvs:new Float32Array(uvs),colors:new Float32Array(colors),indices:new Uint32Array(indices)};
}
