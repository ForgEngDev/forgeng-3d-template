# Camera-following white discs — v0.46

The discs were a BRDF lookup-table boundary artifact, not a camera light or a
normal sun highlight. The IBL sampler repeats horizontally (appropriate for an
equirectangular environment). `getSpecularIBL` also used that sampler for the
nonperiodic BRDF LUT at `(NdotV, roughness)`. At NdotV near 1, bilinear filtering
wrapped into the grazing-incidence edge. On a plane, equal viewing angles form
circles around the camera's perpendicular projection, explaining both the
camera-following motion and one disc on each differently oriented facade.

Clamp the LUT coordinates to half-texel centers using its actual dimensions.
Apply the same correction to all three embedded lighting ABI copies. Preserve
the environment sampler, glass materials, sun, IBL intensity and bloom settings.
The correction applies to every material using this shared IBL path.

Local controlled checks used Y tower 160, compact, seed 1, default perspective,
20 zoom-in clicks and 3 left-arrow rotations. Disabling direct BRDF specular did
not remove the disc; disabling the explicit sun did not remove it either.
Disabling IBL did remove it. Restoring all original lighting and applying only
the LUT boundary correction removed it in the same camera view.

Regression tests check all three shader copies and reproduce the old repeating
bilinear seam numerically, including normal incidence, grazing incidence,
different LUT sizes and small floating-point overshoot. Browser checks remain
necessary to validate actual WGSL compilation and rendering.
