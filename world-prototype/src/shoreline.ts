import type {Terrain} from "./terrain.ts";
import type {V3} from "./contracts.ts";

/** The western beach by the first quarter is accessible on foot. Survey its
 * actual waterline again after changes to the seed, sea level or earthworks. */
export function beachView(t:Terrain){
  let best=Infinity,view:{point:V3;ahead:V3}|undefined;
  const sea=t.settings.water;
  for(let z=-224;z<=224;z+=16){
    let wet=-340,dry=24;
    if(t.surface(wet,z)>sea || t.surface(dry,z)<sea+1)continue;
    for(let k=0;k<9;k++){
      const x=(wet+dry)*.5;
      if(t.surface(x,z)<=sea+.28)wet=x;else dry=x;
    }
    const x=dry+10,h=t.surface(x,z),offshore=t.surface(x-40,z+12);
    if(h<sea+.65 || h>sea+6 || offshore>sea-.25 || t.landscape.wetAt(x,z)>.12)continue;
    const slope=1-t.surfaceNormal(x,z)[1];
    const score=Math.abs(h-sea-1.6)+slope*24+.002*Math.abs(z+116);
    if(score<best){
      best=score;view={point:[x,h,z],ahead:[x-35,sea,z+20]};
    }
  }
  return view;
}

/** Coarse sea exposure for ambient sound. Check below mean sea level outside
 * the river corridors so a stream halfway up the mountain never sounds like surf. */
export function surfExposure(t:Terrain,x:number,z:number){
  const sea=t.settings.water;
  if(t.base(x,z)>sea+58)return {gain:0,dx:0,dz:0};
  let dx=0,dz=0,total=0,nearest=Infinity;
  for(let j=0;j<8;j++){
    const ax=Math.cos(j*Math.PI/4),az=Math.sin(j*Math.PI/4);
    for(const r of [12,36,80,150,220]){
      const px=x+ax*r,pz=z+az*r;
      if(t.base(px,pz)>sea-.4 || t.landscape.waterAt(px,pz)>sea+.2 || t.lakeAt(px,pz))continue;
      const weight=1/(15+r);
      total+=weight;dx+=ax*weight;dz+=az*weight;
      nearest=Math.min(nearest,r);break;
    }
  }
  const direction=Math.hypot(dx,dz)||1;
  return {gain:total?Math.exp(-nearest/65)*Math.min(1,total*28):0,dx:dx/direction,dz:dz/direction};
}
