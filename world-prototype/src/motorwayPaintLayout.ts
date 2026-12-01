/** Metres across one repeat of the asphalt atlas. Separate columns let a
 * shoulder taper or an open ramp mouth reuse the same painted pavement. */
export const motorwayPaintLayout={
  width:40,goreCenter:36,period:16,main:1.5,aux:12,blankAux:16,edge:22,openEdge:28,
} as const;

export const motorwayAtlasFilter={width:4096,height:256,maxAnisotropy:16} as const;

/** Close the longitudinal texture exactly at kilometre zero. Tunnel fixtures
 * use this same measured pitch so their baked pools follow the actual lamps. */
export function motorwayTexturePitch(length:number){
  const period=motorwayPaintLayout.period;
  return length ? length/Math.max(1,Math.round(length/period)) : period;
}

const {main,aux,edge,period}=motorwayPaintLayout;
export const motorwayPaintMarks=[
  {center:main+.80,width:.20,start:0,length:period,pitch:period},
  {center:main+4.55,width:.175,start:0,length:5,pitch:period},
  {center:aux+.12,width:.20,start:0,length:2.7,pitch:8},
  {center:edge,width:.20,start:0,length:period,pitch:period},
] as const;
