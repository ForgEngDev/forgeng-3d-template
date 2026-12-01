import {motorwayPaintLayout as atlas} from "../src/motorwayPaintLayout.ts";
import {waterfrontRoughness} from "../src/waterfrontFinish.ts";

export function waterfrontFinishShader(code:string){
  const anchor=/let finalRoughness=clamp\(material\.params\.y\*mrSample\.g,(0\.03|0\.22),1\.0\);/g;
  let applied=0;
  const result=code.replace(anchor,(source,minimum:string,offset:number)=>{
    const entry=code.lastIndexOf("@fragment fn fs_main(",offset);
    if(entry<0||!code.slice(entry,offset).includes("var baseColor="))return source;
    applied++;
    return `var finalRoughness=clamp(material.params.y*mrSample.g,${minimum},1.0);
      if(abs(material.params.y-${waterfrontRoughness})<.00001){
        let across=in.uv.x*${atlas.width}.;
        let gutter=1.-smoothstep(.04,.27,min(abs(across-${atlas.edge}.),abs(across-${atlas.openEdge}.)));
        let wheel=1.-smoothstep(.10,.46,abs(abs(across-${atlas.main + 4.55})-1.83));
        let p=in.worldPos.xz;
        let patches=.53+.23*sin(dot(p,vec2f(.35,.21)))+.16*sin(dot(p,vec2f(-.64,.72)))+.08*sin(dot(p,vec2f(1.17,.59)));
        let damp=clamp(.76*gutter+.43*wheel+smoothstep(.57,.92,patches)*.66,0.,1.);
        let paint=smoothstep(.17,.38,dot(albedoTexColor.rgb,vec3f(.2126,.7152,.0722)));
        let wet=damp*(1.-.94*paint);
        finalRoughness=mix(clamp(mrSample.g*.92,.47,.93),clamp(.19+.20*mrSample.g,.27,.42),wet);
        baseColor*=mix(mix(vec3f(.88,.91,.94),vec3f(1.03,1.015,.985),patches),vec3f(.54,.61,.69),wet);
      }`.replace(/\s+/g," ");
  });
  if(!applied)throw Error("Missing ForgeNG PBR waterfront surface");
  return result;
}
