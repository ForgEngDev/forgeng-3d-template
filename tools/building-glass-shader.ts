/** Vite transform plugin porting Obala's architectural glass optics (wave distortion,
 * photographic sky panorama reflections, Fresnel sheen and dark translucent tint)
 * into ForgeNG's standard fragment shader for panes with roughness = 0.17317. */
export function buildingGlassShader(code: string): string {
  const anchor = "var finalColor=directLighting+ambient+emissiveColor;";
  const stages = [...code.matchAll(/var finalColor=directLighting\+ambient\+emissiveColor;/g)];
  if (!stages.length) return code;

  const helper = `
    fn buildingSkySample(r:vec3f,lod:f32)->vec3f{
      let uv=vec2f(fract(atan2(r.z,r.x)*0.15915494+0.5),clamp(acos(clamp(r.y,-1.0,1.0))*0.15915494,0.004,0.496));
      let sky=pow(textureSampleLevel(emissiveTexture,materialSampler,uv,lod).rgb,vec3f(2.2));
      let ground=vec3f(0.18,0.17,0.16)*mix(0.65,1.15,smoothstep(-0.6,0.0,r.y));
      return mix(ground,sky,smoothstep(-0.08,0.06,r.y));
    }
  `.replace(/\s+/g, " ");

  let out = code;
  let injectedHelper = false;
  for (const { index } of stages.reverse()) {
    const start = out.lastIndexOf("@fragment fn fs_main(", index);
    if (start < 0) continue;
    const body = out.slice(start, index);
    const instanced = body.includes("let inst=entityBuffer[in.instanceIndex]");
    if (instanced) continue;

    // Suppress raw emissive addition for panes that carry the sky reflection texture in emissiveTexture.
    const shaded = body.replace(
      /let emissiveColor=([^;]+);/,
      (_, sample) =>
        `let obalaGlass=abs(material.params.y-0.17317)<0.00001;var emissiveColor=vec3f(0.0);if(!obalaGlass){emissiveColor=${sample};}`,
    );

    const optics = `
      if(obalaGlass && textureDimensions(emissiveTexture).x>=256u){
        var Nglass=normalize(in.normal);
        if(dot(V,Nglass)<0.0){Nglass=-Nglass;}
        let frame=normalize(vec3f(Nglass.z,0.0,-Nglass.x)+vec3f(0.000001,0.0,0.0));
        let metres=vec2f(dot(in.worldPos,frame),in.worldPos.y);
        let eyeZ=clamp(abs(dot(V,Nglass)),0.0,1.0);
        let phase=metres/vec2f(1.75,3.7);
        let footprint=max(length(dpdx(in.worldPos)),length(dpdy(in.worldPos)));
        let bend=sin(6.2831853*phase+0.15*sin(metres.yx*0.047))*0.004*(1.0-smoothstep(0.45,2.2,footprint));
        let paneN=normalize(Nglass+frame*bend.x+vec3f(0.0,bend.y,0.0));
        let ray=reflect(-V,paneN);
        let grazing=pow(1.0-eyeZ,5.0);
        let light=clamp(getIblIntensity(),0.03,1.5);
        let coating=fract(dot(floor(in.worldPos.xz*0.2),vec2f(0.0383,0.0217)));
        let skyRefl=buildingSkySample(ray,1.1);
        let tint=mix(vec3f(0.75,0.88,0.91),vec3f(0.93,0.94,0.88),coating);
        let reflection=skyRefl*tint*light*1.15;
        let baseRefl=0.34+0.055*coating+0.14*smoothstep(0.02,0.57,ray.y);
        let reflectance=mix(baseRefl,0.94,grazing);
        let darkInterior=vec3f(0.035,0.048,0.062)*light;
        let baseOpacity=clamp(material.albedo.a,0.45,0.88);
        alpha=mix(baseOpacity,0.96,grazing);
        finalColor=mix(darkInterior,reflection,reflectance);
      }
    `.replace(/\s+/g, " ");

    out =
      out.slice(0, start) +
      (injectedHelper ? "" : helper) +
      shaded +
      anchor +
      optics +
      out.slice(index + anchor.length);
    injectedHelper = true;
  }
  return out;
}
