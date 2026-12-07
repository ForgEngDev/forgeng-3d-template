import {windFront} from "./wind-field.ts";

// The terrain uses its spare emission-map binding for field-scale albedo
// detail between its baked texels. Emission stays zero, and alpha records growing soil.
export function groundDetailShader(source:string){
  const sample=/let albedoTexColor=((?:sampleSurfaceMap|textureSample)\(albedoTexture,[^;]+\));(?=(?:let|var) baseColor=albedoTexColor)/g;
  let count=0;
  const code=source.replace(sample,(_,read:string)=>{
    count++;
    return ("var albedoTexColor="+read+";"+`
      if(abs(material.params.y-.92361)<.00001){
        var surface=albedoTexColor.rgb;
        if(material.advanced4.y!=75.){
        let groundUV=in.worldPos.xz*.61;
        let footprintX=dpdx(groundUV);let footprintY=dpdy(groundUV);
        let soil=clamp((albedoTexColor.a-.5)*2.,0.,1.);
        let dist=distance(camera.position,in.worldPos);
        if(material.advanced4.y!=74.){
          let fiber=textureSampleGrad(emissiveTexture,materialSampler,fract(groundUV),footprintX,footprintY).rgb;
          let value=clamp(2.*fiber.r,.34,1.98);
          let strength=soil*(1.-smoothstep(24.,110.,dist));
          surface=albedoTexColor.rgb*mix(1.,value,strength*.87);
        }
        let dry=${read.replace("albedoTexture","normalTexture")}.a;
        let view=(camera.position-in.worldPos)/max(.05,dist);
        let grazing=1.-clamp(abs(dot(normalize(in.normal),view)),0.,1.);
        let footprint=max(length(footprintX),length(footprintY))/.61;
        let canopy=soil*(1.-.78*dry)*(1.-smoothstep(320.,800.,dist));
        ${windFront("in.worldPos.xz")}
        let gust=(pulse-.5)*clamp((material.advanced4.w-.02)/.30,0.,1.);
        let p=in.worldPos.xz;
        let bend=vec2f(sin(p.y*.083+p.x*.037),sin(p.x*.069-p.y*.051));
        let turfUV=(p+.72*bend)/13.;
        let swathUV=vec2f(dot(p,vec2f(.83,.55)),dot(p,vec2f(-.55,.83)))/49.+.055*bend;
        let tufts=textureSampleGrad(emissiveTexture,materialSampler,fract(turfUV),dpdx(turfUV),dpdy(turfUV)).g-.5;
        let field=textureSampleGrad(emissiveTexture,materialSampler,fract(swathUV),dpdx(swathUV),dpdy(swathUV)).gb-vec2f(.5);
        let leaf=mix(vec3f(.161,.233,.081),vec3f(.53,.36,.105),clamp(dry*1.4,0.,1.));
        let luma=vec3f(.2126,.7152,.0722);
        let terrainLuma=dot(albedoTexColor.rgb,luma);
        let canopyTint=mix(albedoTexColor.rgb,leaf*terrainLuma/max(.03,dot(leaf,luma)),.27);
        let fieldLight=.93+.63*field.y+.43*field.x+.72*tufts+.16*gust*(1.-smoothstep(.7,4.,footprint));
        let coverage=canopy*(.30+.65*smoothstep(8.,44.,dist))*(.70+.28*grazing);
        surface=mix(surface,canopyTint*fieldLight,coverage*select(0.,1.,material.advanced4.w>.001));
        let patches=clamp(.65*field.y+.39*tufts,-.30,.26);
        surface*=1.+patches*soil*(1.-smoothstep(150.,470.,dist));
        }
        albedoTexColor=vec4f(surface,1.);
      }else if(material.advanced1.z>1.5 && abs(material.advanced1.w-1.25)<.0001){
        let along=clamp(in.uv.y,0.,1.);
        let u=select(in.uv.x,(fract(in.uv.x)-.05)/.9,in.uv.x>=2.);
        let span=abs(2.*u-1.);
        let ridge=(1.-smoothstep(.0,.21,span))*(1.-smoothstep(.10,.72,fwidth(u)));
        let ribs=mix(.91,1.04,smoothstep(.33,.70,u))+.12*ridge;
        let sheath=mix(vec3f(.54,.56,.51),vec3f(1.08,1.,.98),smoothstep(0.,.73,along));
        let seed=smoothstep(1.,1.38,in.uv.y);
        albedoTexColor=vec4f(mix(sheath*ribs,vec3f(2.00,1.54,1.35),seed),1.);
      }`).replace(/\s+/g," ");
  });
  if(!count)throw Error("Missing terrain albedo sample");
  return code;
}
