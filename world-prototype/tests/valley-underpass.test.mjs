import assert from "node:assert/strict";
import test from "node:test";
import {metroUnderpass} from "../src/valleyUnderpass.ts";

const terrain={height:()=>25,waterLevel:()=>0};
const metro=[[[-100,25,0],[100,25,0]]];
const road=reach=>Array.from({length:reach/2+1},(_,i)=>[0,25,-reach+i*4]);

test("a regional bore preserves both street levels and carries the metro above its roof",()=>{
  const points=road(240),profile=metroUnderpass(points,metro,terrain,.085);
  assert.ok(profile);
  const [[a,b]]=profile.tunnels,i=points.length>>1;
  assert.ok(a<i&&i<b);
  assert.deepEqual(profile.points[0],points[0]);
  assert.deepEqual(profile.points.at(-1),points.at(-1));
  assert.ok(profile.maxGrade<=.073);
  assert.ok(25-profile.points[i][1]>9.6);
  assert.ok(profile.points.slice(a,b+1).every(p=>p[1]>terrain.waterLevel(p[0],p[2])+1));
  assert.equal(metroUnderpass(road(60),metro,terrain,.085),undefined);
});
