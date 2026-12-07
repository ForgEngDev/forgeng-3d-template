// ForgeNG's instanced material ABI has no material-model field. These exact
// roughness values identify the human finishes to the shared shader patch.
export const humanFinish = {
  skin: .63251,
  hair: .79163,
  hairTextured: .78261,
  cotton: .92176,
  denim: .94837,
  eyes: .55243,
  accessories: .83629,
  accessoriesNear: .84727,
  skinPlain: .72153,
  fabricPlain: .93176,
  skinMapped: .64631,
  skinBodyMapped: .67524,
  cottonMapped: .88753,
  denimMapped: .90237,
} as const;

export type EyeReference = {x:number;y:number;z:number;halfSpacing:number};

/** Project stable material coordinates from the reference eyes. Positive z is forward. */
export function humanFaceUvs(positions:Float32Array,eyes:EyeReference):Float32Array {
  const uvs = new Float32Array(positions.length / 3 * 2);
  const scale = 1 / eyes.halfSpacing;
  for (let i=0, j=0; i<positions.length; i+=3, j+=2) {
    const front = (positions[i+2]! - eyes.z)*scale;
    const rear = Math.max(0, Math.min(1, (-front-.32)/.70));
    uvs[j] = (positions[i]!-eyes.x)*scale;
    uvs[j+1] = (positions[i+1]!-eyes.y)*scale-6*rear;
  }
  return uvs;
}

export function strandUvs(positions:Float32Array):Float32Array {
  const uvs = new Float32Array(positions.length / 3 * 2);
  for (let i=0, j=0; i<positions.length; i+=3, j+=2) {
    uvs[j] = positions[i]!;
    uvs[j+1] = positions[i+2]!-positions[i+1]!*.55;
  }
  return uvs;
}
