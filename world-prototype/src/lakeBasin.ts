import {DEFAULTS} from "./contracts.ts";
import {fieldNoise,smooth} from "./math.ts";
import type {Terrain} from "./terrain.ts";

export interface LakeBasin {
  level:number;
  bounds:[west:number,north:number,east:number,south:number];
}

export const capeLakeCenter=[6246.54,-142.23] as const;
export interface IslandLake extends LakeBasin {
  center:readonly [number,number];
}

// The outer bounds lie on dry ground, so the terrain defines both shorelines.
const islandLakes:IslandLake[]=[
  {center:capeLakeCenter,level:0,bounds:[6080,-316,6410,48]},
  {center:[6060,1830],level:0,bounds:[5690,1472,6399,2200]},
];

export function inLakeBasin(basin:LakeBasin|undefined,x:number,z:number){
  if(!basin)return false;
  const [w,n,e,s]=basin.bounds;
  return x>=w&&x<=e&&z>=n&&z<=s;
}

export function surveyIslandLakes(terrain:Terrain):IslandLake[]{
  if(terrain.settings.seed!==DEFAULTS.seed)return [];
  return islandLakes.filter(lake=>{
    if(terrain.surface(...lake.center)>=lake.level)return false;
    const [w,n,e,s]=lake.bounds,high=Math.max(lake.level,terrain.settings.water)+.4;
    // The lake cannot own open water if a different relief breaches its rim.
    for(let x=w;x<=e;x+=2)if(Math.min(terrain.surface(x,n),terrain.surface(x,s))<high)return false;
    for(let z=n;z<=s;z+=2)if(Math.min(terrain.surface(w,z),terrain.surface(e,z))<high)return false;
    return terrain.surface(e,s)>=high;
  });
}

export function inIslandLakeSurvey(x:number,z:number){
  return islandLakes.some(lake=>inLakeBasin(lake,x,z));
}

const shoreDirections=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);

/** Measure the sandy strip from the shoreline so it stays narrow on flat ground. */
export function lakeBeach(terrain:Terrain,x:number,z:number,elevation?:number){
  const lake=terrain.lakeAt(x,z);
  if(!lake)return;
  const height=(elevation??terrain.surface(x,z))-lake.level;
  if(height<-.70||height>7)return;
  if(height<=0)return {height,sand:smooth((height+.70)/.53)};

  const reach=15+2*fieldNoise(x/36,z/36,terrain.seed);
  let distance=reach;
  for(const [dx,dz] of shoreDirections){
    let wet=distance*.5;
    if(terrain.surface(x+dx*wet,z+dz*wet)>=lake.level){
      wet=distance;
      if(terrain.surface(x+dx*wet,z+dz*wet)>=lake.level)continue;
    }
    let dry=0;
    for(let i=0;i<5;i++){
      const midway=(dry+wet)/2;
      if(terrain.surface(x+dx*midway,z+dz*midway)<lake.level)wet=midway;
      else dry=midway;
    }
    distance=wet;
  }
  return {height,sand:1-smooth((distance-6)/(reach-6))};
}

// Marine vertices encode tidal influence in [-1,0], rivers start at 1.
export const lakeWaterTag=-2;
