/**
 * ForgeNG 3.4.2 uploads one entity record per transparent instance.
 * The transparent pass must draw that entire range before advancing the cursor.
 */
const original = 'renderInstancedTransparent(e,t,i,r){if("transparent"!==t&&"all"!==t||0===i.objects.length)return;let s=i.startIndex;for(const t of i.objects){if(ke(t)){const a=t,n=i.useEntityIndex?a.getDrawInfo(Fe.Main,s):a.getDrawInfo(Fe.Main);n&&(r.recordDraw(t,1),Le(e,n))}else r.recordDraw(t,1),t.render(e),r.restoreMainPassBindGroups(e);s++}}';

export function fixTransparentInstances(source: string): string {
  if (source.split(original).length !== 2) {
    throw new Error("ForgeNG transparent instancing pass changed");
  }
  const instancedMesh = source.match(/([A-Za-z0-9_$]+) as InstancedMesh/)?.[1];
  const resolveMesh = source.match(/const i=([A-Za-z0-9_$]+)\(e\[0\]\);if\(i&&ke\(e\[0\]\)&&i instanceof/)?.[1];
  if (!instancedMesh || !resolveMesh) {
    throw new Error("ForgeNG transparent instancing symbols changed");
  }
  return source.replace(original, `renderInstancedTransparent(pass, phase, context, hooks) {
    if ((phase !== "transparent" && phase !== "all") || !context.objects.length) return;
    let offset = context.startIndex;
    for (const object of context.objects) {
      if (!ke(object)) {
        hooks.recordDraw(object, 1);
        object.render(pass);
        hooks.restoreMainPassBindGroups(pass);
        continue;
      }

      // Follow the same mesh resolution and exclusions as collectFromList.
      const mesh = ${resolveMesh}(object);
      if (!mesh || !mesh.getDrawInfo(Fe.Main)) continue;
      const instanced = mesh instanceof ${instancedMesh};
      if (instanced && mesh.usesExternalBuffer()) continue;
      const count = instanced ? mesh.getInstanceCount() : 1;
      if (count === 0) continue;

      const draw = !context.useEntityIndex
        ? object.getDrawInfo(Fe.Main)
        : instanced
          ? mesh.getBatchDrawInfo(offset, count)
          : object.getDrawInfo(Fe.Main, offset);
      if (draw) {
        hooks.recordDraw(object, count);
        Le(pass, draw);
      }
      offset += count;
    }
  }`);
}
