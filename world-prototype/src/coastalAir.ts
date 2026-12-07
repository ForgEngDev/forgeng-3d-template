// Scene-linear radiance of the marine haze for a given viewing direction.
// Used on the sky and distant geometry, and on the sky reflected in water.
export const coastalAirWGSL=`
fn coastalAir(base:vec3f,ray:vec3f,sun:vec3f,intensity:f32)->vec3f {
  let day=smoothstep(.04,.32,intensity);
  let low=1.-smoothstep(.18,.74,sun.y);
  let facing=max(0.,dot(ray,sun));
  let lobe=facing*facing*facing*facing;
  let cool=mix(vec3f(.85,.94,1.06),vec3f(.66,.82,1.12),low);
  let scattered=mix(vec3f(.32,.34,.35),vec3f(1.10,.49,.19),low);
  return base*mix(vec3f(1.),cool,day)+scattered*(lobe*day*(.40+.70*low));
}
`.trim();
