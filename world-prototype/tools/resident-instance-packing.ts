/** Hook ForgeNG 3.4.2's direct instanced path at the Obala Vite boundary. */
export function residentInstancePacking(source: string, moduleUrl: string) {
  const anchor = "prepareInstancedFrameData(e,t){";
  if (source.split(anchor).length !== 2) throw Error("ForgeNG instance preparation changed");
  return `import {uploadResidentInstances,restoreForgeInstanceIndices} from ${JSON.stringify(moduleUrl)};\n` +
    source.replace(anchor, `${anchor}
      const buffer = this.options.getGlobalEntityBuffer();
      if (buffer) {
        const engine = e.getEngine();
        if (engine.useInstancedRendering && !engine.useIndirectDraw && this.options.getEntityInstanceStaging()) {
          const collector = this.options.getInstanceDataCollector();
          const opaque = e.getOpaqueCutoutObjects();
          const transparent = e.getTransparentObjects();
          const offScreen = engine.lighting.shadows.offScreenShadowCasters ? e.getShadowCasterObjects() : [];
          const direct = (objects, pass, sort) => {
            const groups = [], keys = new Set();
            for (const object of objects) {
              const mesh = Av(object);
              if (!mesh || !ke(object)) continue;
              if (pass === Fe.Shadow ? !collector.canCollectForShadowPass(mesh) : !mesh.getDrawInfo(pass)) continue;
              const indexed = mesh instanceof er;
              if (indexed && mesh.usesExternalBuffer()) continue;
              const count = indexed ? mesh.getInstanceCount() : 1;
              if (!count) continue;
              const material = mesh.material;
              const meshId = collector.getOrAssignMeshId(mesh), materialId = collector.getOrAssignMaterialId(material);
              if (sort) {
                const key = meshId + ":" + materialId;
                if (keys.has(key)) return null;
                keys.add(key);
                collector.meshIdToMesh.set(meshId, mesh);
                collector.materialIdToMaterial.set(materialId, material);
              }
              groups.push({mesh, material, meshId, materialId, instanceCount: count, instanceOffset: 0, indexed});
            }
            if (sort) groups.sort((a,b) => a.meshId - b.meshId || a.materialId - b.materialId);
            return groups;
          };
          if (collector && (opaque.length || transparent.length)) {
            const batches = direct(opaque, Fe.Main, true);
            const glass = direct(transparent, Fe.Main, false);
            const visible = new Set(opaque);
            const casters = offScreen.length ? direct(offScreen.filter(object => !visible.has(object)), Fe.Shadow, true) : [];
            if (batches && casters) {
              const groups = batches.concat(glass, casters);
              let offset = 0;
              for (const group of groups) {
                group.instanceOffset = offset;
                offset += group.instanceCount;
              }
              if (uploadResidentInstances(buffer, groups, this.options, count => new Cm(count))) {
                const transparentStart = batches.reduce((count,batch) => count + batch.instanceCount, 0);
                return {useInstanced: true, instancedBatches: batches,
                  instancedTransparentObjects: glass.length ? transparent : [],
                  instancedTransparentStart: transparentStart,
                  ocResult: {instances: [], batches}, offScreenShadowBatches: casters};
              }
            }
          }
        }
        restoreForgeInstanceIndices(buffer, this.options);
      }
    `);
}

export function reuseFrameVisibility(source: string, moduleUrl: string) {
  const begin = "submitForMainFromSubmitted(e,t){";
  const end = "this.sortOpaqueAndCutout(),this.sortTransparentByDistance(e)}";
  if (source.split(begin).length !== 2 || source.split(end).length !== 2)
    throw Error("ForgeNG visibility submission changed");
  return `import {reuseMainVisibility,saveMainVisibility} from ${JSON.stringify(moduleUrl)};\n` +
    source.replace(begin, begin + "if(reuseMainVisibility(this,e,t))return;")
      .replace(end,"this.sortOpaqueAndCutout(),this.sortTransparentByDistance(e),saveMainVisibility(this,e,t)}");
}

export function cullShadowCascades(source: string, moduleUrl: string) {
  const params = "updateShadowPassParams:e=>this.coreResources.updateShadowPassParams(this.core.getDevice(),this.shadowPassParamsData,e)";
  const transfer = "instancedBatches:l,offScreenShadowBatches:u})}updatePreMainParticleWork";
  const draw = "e.sceneManager.renderShadows(u,!0,r,e.simulationPresentation)";
  const batches = "renderShadows(e,t,i,r,s){if(i&&i.length>0)for(const t of i)";
  const exclude = "if(!i||0===i.length)return;const a=new Set(i.map(e=>e.mesh)),n=Ne(\"skinned\");for(const i of this.getShadowCasterObjects())";
  for (const anchor of [params, transfer, draw, batches, exclude])
    if (source.split(anchor).length !== 2) throw Error("ForgeNG cascade submission changed");
  return `import {clipCascadeCasters} from ${JSON.stringify(moduleUrl)};\n` +
    source.replace(params, "updateShadowPassParams:e=>{this.obalaShadowPasses=e;this.coreResources.updateShadowPassParams(this.core.getDevice(),this.shadowPassParamsData,e)}")
      .replace(transfer, "instancedBatches:l,offScreenShadowBatches:u,obalaShadowPasses:this.obalaShadowPasses,obalaShadowMatrices:this.getFrameStateSynchronizer().getShadowMatricesData()})}updatePreMainParticleWork")
      .replace(draw, "e.sceneManager.renderShadows(u,!0,clipCascadeCasters(r,i,e.obalaShadowPasses,e.obalaShadowMatrices),e.simulationPresentation)")
      .replace(batches, "renderShadows(e,t,i,r,s){if(i&&(i.length>0||i.unclipped))for(const t of i)")
      .replace(exclude, "const fullBatches=i?.unclipped??i;if(!fullBatches||0===fullBatches.length)return;const a=new Set(fullBatches.map(e=>e.mesh)),n=Ne(\"skinned\");for(const i of this.getShadowCasterObjects())");
}

/** Match ForgeNG's original depth jitter to the logical draw index. The
 * indirect renderer still uses its original physical index. */
export function residentInstanceShader(source: string) {
  const layout = "surfaceGridEnable:f32,meshId:u32,materialId:u32,}";
  const jitter = "let zKey=(realIndex*747796405u)";
  const start = source.indexOf(jitter);
  const begin = source.lastIndexOf(layout, start);
  if (start < 0 || begin < 0 || source.indexOf(jitter, start + 1) >= 0)
    throw Error("ForgeNG entity buffer shader changed");
  return source.slice(0, begin) + source.slice(begin).replace(layout, layout.slice(0, -1) + "resident:u32,}")
    .replace(jitter, "let zKey=(select(realIndex,instanceIndex,inst.resident==1u)*747796405u)");
}
