// World metres and the renderer clock must agree in geometry, shadows and the distant meadow.
export function windFront(xz: string) {
  return `let time=camera.padding*1.25;
    let windPoint=${xz};
    let front=dot(windPoint,vec2f(.31,.18))+.91*sin(windPoint.y*.103+time*.32)-time*1.78;
    let pulse=smoothstep(-.64,.83,sin(front));`;
}
