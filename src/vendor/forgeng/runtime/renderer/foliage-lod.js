// Negative instance alpha opts foliage into complementary opaque LOD masks.
// Ordinary instance tints retain their existing colour and shadow semantics.
export function lodDiscard(alpha, pixel) {
  return `if (${alpha} < 0.0) {
    let threshold = fract(52.9829189 * fract(dot(floor(${pixel}), vec2<f32>(0.06711056, 0.00583715))));
    let incoming = ${alpha} < -2.5;
    let progress = -${alpha} - select(1.0, 3.0, incoming);
    if ((threshold < progress) != incoming) { discard; }
  }`;
}
