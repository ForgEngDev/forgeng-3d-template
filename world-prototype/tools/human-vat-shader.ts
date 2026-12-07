/**
 * GPU Vertex Animation Texture (VAT) hook for ForgeNG instanced meshes.
 * Opt-in via `inst.surfaceGridEnable == 7.0`: reads smoothly interpolated
 * (position, normal) from `heightTexture` using `inst.color.a = 10.0 + frameFloat`.
 * Zero cost for non-VAT meshes.
 */
export function humanVatShader(source: string): string {
  const sig = "fn vs_main(input:VertexInput,@builtin(instance_index)instanceIndex:u32)->VertexOutput{";
  const fallback = "}else{worldPos4=inst.worldMatrix*vec4<f32>(input.position,1.0);let rotMat=mat3x3<f32>(inst.worldMatrix[0].xyz,inst.worldMatrix[1].xyz,inst.worldMatrix[2].xyz);out.normal=normalize(rotMat*input.normal);}";
  const fi = source.indexOf(fallback);
  const si = fi >= 0 ? source.lastIndexOf(sig, fi) : -1;
  if (fi < 0 || si < 0 || fi - si > 8192) {
    throw new Error("ForgeNG instanced vertex shader layout changed for VAT");
  }
  const vatBlock = `
    }else{
      var vatPos=input.position;
      var vatNrm=input.normal;
      if(inst.surfaceGridEnable>6.5&&inst.surfaceGridEnable<7.5){
        let vatPhase=max(0.0,inst.color.a-10.0);
        let vatDim=textureDimensions(heightTexture,0);
        let vatW=max(1u,vatDim.x);
        let vatMeta=textureLoad(heightTexture,vec2<u32>(0u,vatDim.y-1u),0);
        let vatRows=max(1u,u32(round(vatMeta.x)));
        let vatWalk=max(1u,u32(round(vatMeta.y)));
        let vatIdle=max(1u,u32(round(vatMeta.z)));
        let vatTotal=vatWalk+vatIdle;
        let f0=min(u32(floor(vatPhase)),vatTotal-1u);
        let frac=fract(vatPhase);
        let f1=select(vatWalk+((f0-vatWalk+1u)%vatIdle),(f0+1u)%vatWalk,f0<vatWalk);
        let vx=vertexIndex%vatW;
        let vy=vertexIndex/vatW;
        let p0=textureLoad(heightTexture,vec2<u32>(vx,(2u*f0)*vatRows+vy),0).xyz;
        let p1=textureLoad(heightTexture,vec2<u32>(vx,(2u*f1)*vatRows+vy),0).xyz;
        let n0=textureLoad(heightTexture,vec2<u32>(vx,(2u*f0+1u)*vatRows+vy),0).xyz;
        let n1=textureLoad(heightTexture,vec2<u32>(vx,(2u*f1+1u)*vatRows+vy),0).xyz;
        vatPos=mix(p0,p1,frac);
        vatNrm=normalize(mix(n0,n1,frac)+vec3<f32>(0.0,0.0001,0.0));
      }
      worldPos4=inst.worldMatrix*vec4<f32>(vatPos,1.0);
      let rotMat=mat3x3<f32>(inst.worldMatrix[0].xyz,inst.worldMatrix[1].xyz,inst.worldMatrix[2].xyz);
      out.normal=normalize(rotMat*vatNrm);
    }
  `.replace(/\s+/g, " ").trim();
  const sigReplacement = "fn vs_main(input:VertexInput,@builtin(instance_index)instanceIndex:u32,@builtin(vertex_index)vertexIndex:u32)->VertexOutput{";
  let out = (
    source.slice(0, si) +
    sigReplacement +
    source.slice(si + sig.length, fi) +
    vatBlock +
    source.slice(fi + fallback.length)
  );
  // Prevent VAT's surfaceMode=7 from triggering ForgeNG's triplanar slope projection
  // or anti-tiling sampleSurfaceMap in standard-instanced.main.wgsl's fs_main.
  const triplanar = "if(inst.surfaceGridEnable>1.5){";
  const blendCall = "makeSurfaceBlend(uv,inst.surfaceGridEnable,surfaceLod)";
  const shadowMaskedAlpha = "var alpha=tex.a*material.albedo.a*in.instanceTintAlpha;";
  if (
    out.split(triplanar).length !== 2 ||
    out.split(blendCall).length !== 2 ||
    out.split(shadowMaskedAlpha).length < 2
  ) {
    throw new Error("ForgeNG instanced fragment surfaceGridEnable/shadow layout changed");
  }
  out = out
    .replace(triplanar, "if(inst.surfaceGridEnable>1.5&&inst.surfaceGridEnable<6.5){")
    .replace(blendCall, "makeSurfaceBlend(uv,select(inst.surfaceGridEnable,0.0,inst.surfaceGridEnable>6.5&&inst.surfaceGridEnable<7.5),surfaceLod)")
    // Negative instanceTintAlpha encodes LOD cross-fade (-1..-2 outgoing, -3..-4 incoming).
    // Keep outgoing tier shadow solid (1.0) and skip duplicate incoming shadow (0.0) so
    // tree/foliage shadows never vanish or pop during LOD cross-fade.
    .replaceAll(shadowMaskedAlpha, "let shadowLodAlpha=select(in.instanceTintAlpha,select(1.0,0.0,in.instanceTintAlpha<-2.5),in.instanceTintAlpha<0.0);var alpha=tex.a*material.albedo.a*shadowLodAlpha;");
  return out;
}
