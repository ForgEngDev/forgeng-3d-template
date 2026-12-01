# Room-bounded ceiling fill — v0.48

Downward ceiling spots cannot directly light the surface above their emission
cone. With no indirect lighting solver and very low night ambient fill, all
ceilings remained nearly black even when walls and floors were bright.

Add a restrained diffuse ceiling-bounce approximation to existing room spots.
It uses the room polygon (including rotated Y wings), ceiling elevation and
the enabled spot's color/intensity. Only downward-facing surfaces within
25 mm of that ceiling plane and inside that room receive it. Floors, vertical
walls, exterior soffits outside the room, and other floors receive zero.
There is a small broad spatial falloff, with no camera dependency, specular
term, emission texture or bloom. The existing switches and light-budget
assignment govern this term too. No extra light slots, draw calls or shadow
maps are introduced.

This is a diffuse bounce approximation, not full global illumination: it does
not trace furniture occlusion or derive floor-material reflectance.

Pinned ForgeNG extension: `SpotLight.setRoomBounceData(Float32Array(16) | null)`.
The 32-float light ABI is unchanged. Its legacy inline matrix lane holds six
XZ vertices, polygon count, ceiling Y, gain and signature -48 for opted-in
room spots. Non-opted-in spots retain their original data. Real spot shadow
matrices still come from `light.lightMatrix` into the separate shadow buffer,
which the shader already uses. All three shared lighting ABI copies and all
three standard material paths contain the same ceiling term. Keep these
changes synchronized when upgrading the vendor runtime.

Regression checks cover room transforms across house/residential/office/tower/Y,
floor/wall/outside/other-storey/off gates, actual spot GPU packing, untouched
shadow matrices and matching shader copies. Existing switch, light budget,
camera stability and Y visit checks continue to run.
