/** Reuse the assembled WGSL and its exact hash for each ForgeNG 3.5.0 variant. */
export function cacheInstancedShaders(source: string) {
  const shadowHashes = "function T(){return y(l)}function _(){return y(i)}function N(){return y(n)}";
  const instancedHash = "function M(e,t){return y(z(e??{},t))}";
  const meshletHash = "function R(e,t){return y(L(e??{},t))}";
  const instancedModule = "n=z(l,a),s=`standard_instanced_v65_h${y(n)}`";
  const meshletModule = "n=L(l,a),s=`meshlet_expanded_instanced_v53_h${y(n)}`";
  for (const anchor of [shadowHashes, instancedHash, meshletHash, instancedModule, meshletModule]) {
    if (source.split(anchor).length !== 2) throw Error("ForgeNG instanced shader variants changed");
  }
  return source
    .replace(shadowHashes, `
      let obalaShadowHash, obalaInstancedShadowHash, obalaMaskedShadowHash;
      function T(){return obalaShadowHash??=y(l)}
      function _(){return obalaInstancedShadowHash??=y(i)}
      function N(){return obalaMaskedShadowHash??=y(n)}
    `)
    .replace(instancedHash, `
      // These WGSL builders vary only by the two vertex attributes, velocity
      // output, and optional custom shaderVariant. Pipeline ownership stays in ForgeNG.
      const obalaInstancedShaders=new Map(), obalaMeshletShaders=new Map();
      function obalaShaderVariant(cache, build, layout, options){
        const key=((layout?.hasTangent?1:0)+(layout?.hasColor?2:0)+(options?.enableVelocityOutput?4:0))+"|"+(options?.shaderVariant??"");
        let variant=cache.get(key);
        if(!variant){
          const code=build(layout??{},options);
          variant={code,hash:y(code)};
          cache.set(key,variant);
        }
        return variant;
      }
      function M(e,t){return obalaShaderVariant(obalaInstancedShaders,z,e,t).hash}
    `)
    .replace(meshletHash, "function R(e,t){return obalaShaderVariant(obalaMeshletShaders,L,e,t).hash}")
    .replace(instancedModule, "variant=obalaShaderVariant(obalaInstancedShaders,z,l,a),n=variant.code,s=`standard_instanced_v65_h${variant.hash}`")
    .replace(meshletModule, "variant=obalaShaderVariant(obalaMeshletShaders,L,l,a),n=variant.code,s=`meshlet_expanded_instanced_v53_h${variant.hash}`");
}
