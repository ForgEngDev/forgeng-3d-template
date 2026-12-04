/** Reuse the assembled WGSL and its exact hash for each ForgeNG 3.4.2 variant. */
export function cacheInstancedShaders(source: string) {
  const shadowHashes = "function y(){return C(l)}function T(){return C(i)}function N(){return C(n)}";
  const instancedHash = "function _(e,t){return C(I(e??{},t))}";
  const meshletHash = "function L(e,t){return C(M(e??{},t))}";
  const instancedModule = "n=I(l,a),s=`standard_instanced_v65_h${C(n)}`";
  const meshletModule = "n=M(l,a),s=`meshlet_expanded_instanced_v53_h${C(n)}`";
  for (const anchor of [shadowHashes, instancedHash, meshletHash, instancedModule, meshletModule]) {
    if (source.split(anchor).length !== 2) throw Error("ForgeNG instanced shader variants changed");
  }
  return source
    .replace(shadowHashes, `
      let obalaShadowHash, obalaInstancedShadowHash, obalaMaskedShadowHash;
      function y(){return obalaShadowHash??=C(l)}
      function T(){return obalaInstancedShadowHash??=C(i)}
      function N(){return obalaMaskedShadowHash??=C(n)}
    `)
    .replace(instancedHash, `
      // These WGSL builders vary only by the two vertex attributes and the
      // velocity output. Pipeline and GPU shader module ownership stays in ForgeNG.
      const obalaInstancedShaders=[], obalaMeshletShaders=[];
      function obalaShaderVariant(cache, build, layout, options){
        const key=(layout?.hasTangent?1:0)+(layout?.hasColor?2:0)+(options?.enableVelocityOutput?4:0);
        let variant=cache[key];
        if(!variant){
          const code=build(layout??{},options);
          variant=cache[key]={code,hash:C(code)};
        }
        return variant;
      }
      function _(e,t){return obalaShaderVariant(obalaInstancedShaders,I,e,t).hash}
    `)
    .replace(meshletHash, "function L(e,t){return obalaShaderVariant(obalaMeshletShaders,M,e,t).hash}")
    .replace(instancedModule, "variant=obalaShaderVariant(obalaInstancedShaders,I,l,a),n=variant.code,s=`standard_instanced_v65_h${variant.hash}`")
    .replace(meshletModule, "variant=obalaShaderVariant(obalaMeshletShaders,M,l,a),n=variant.code,s=`meshlet_expanded_instanced_v53_h${variant.hash}`");
}
