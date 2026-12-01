# ForgeNG 3.4.2 — mixed opaque / transparent instances

Local patches in `src/vendor/forgeng/core/forge-core.esm.js` (upstream minified names `Iv`, `iy` and `er`). Do not overwrite them during a vendor refresh without checking the regression tests.

## Empty instance groups and ghost faces

`InstancedMesh` (`er`) inherited `StandardMesh.getDrawInfo`, which returned a draw even when the instance count was zero. The collector correctly omitted empty groups, but `renderStandaloneAndPhysics` subsequently treated them as unbatched objects and drew one copy with entity index zero. Unused prism geometry therefore landed on the first structural column and produced coplanar triangular stripes during orbiting. This was reproduced on the default house's rear ground-floor corner, including with glass disabled.

`InstancedMesh.getDrawInfo` now returns `null` for zero instances and delegates to the existing implementation otherwise. This also prevents empty LOD, city and layer groups from drawing phantom objects. Geometry, dimensions, clipping, materials, MSAA and shader behavior are unchanged. The regression test executes the actual vendored class method for empty, populated, hidden and emptied-again meshes.

## Mixed opaque and transparent batches

`collectBatches` uses a fast path for scenes containing only `InstancedMesh` opaque objects. It returns batch metadata and empty `instances`, intending to fill the GPU staging buffer directly. `prepareInstancedFrameData` disables that direct upload when transparent instances exist, but previously concatenated the empty opaque array with the transparent array. Opaque draw offsets then pointed at transparent data or stale buffer contents. The visible symptom was a floating set of panes with the house missing.

The collector now accepts an optional third argument, `allowFastFill=true`. Frame preparation passes `false` when the transparent list is nonempty. This uses the existing general collector to expand opaque instance data in batch order before appending transparency. Opaque-only scenes retain both fast paths. No pipeline, shader, material preset, MSAA, indirect drawing or GPU culling behavior was changed.

`tests/render-instancing.test.mjs` executes the actual vendored collector and frame-preparation classes with CPU stand-ins for meshes and GPU buffers. It checks a mixed frame's uploaded instance IDs, batch offsets and transparent start index, as well as single/multiple mesh fast paths. Browser verification additionally checks the whole house, glass visibility toggle, rotated views and animated windows with the stock renderer settings.

Glass uses individual `StandardMesh` objects with the public `ClearGlass` preset, so panes can be sorted independently. Reflections come from the day-sky IBL environment. This is environment reflection and approximate transmission, not ray tracing or a reflection of arbitrary nearby buildings.
