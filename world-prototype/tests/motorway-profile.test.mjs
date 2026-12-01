import assert from "node:assert/strict";
import test from "node:test";
import {motorwayDesign,motorwayProfile} from "../src/motorwayProfile.ts";

const survey=Array.from({length:480},(_,i)=>{
  const a=2*Math.PI*(i+.27*Math.sin(i))/480;
  return [1900*Math.cos(a),20+29*Math.cos(3*a)+4*Math.sin(93*a),1700*Math.sin(a)];
});
const floor=survey.map((_,i)=>i===0?47:i>=185&&i<=188?45:5);

test("A1 keeps the surveyed grade, vertical curvature and clearance at crossings and at kilometre zero",()=>{
  for(const grade of [motorwayDesign.maxGrade,.024]){
    const y=motorwayProfile(survey,floor,grade),n=y.length;
    const lengths=survey.map(([x,,z],i)=>Math.hypot(x-survey[(i+1)%n][0],z-survey[(i+1)%n][2]));
    const grades=y.map((h,i)=>(y[(i+1)%n]-h)/lengths[i]);
    for(let i=0;i<n;i++){
      const previous=(i+n-1)%n;
      assert.ok(Math.abs(grades[i])<=grade+1e-9);
      const run=(lengths[previous]+lengths[i])/2;
      assert.ok(Math.abs(grades[i]-grades[previous])/run<=.01/motorwayDesign.minVerticalK+1e-10);
      assert.ok(y[i]>=floor[i]-1e-7);
    }
    assert.ok(Math.max(...y)-Math.min(...y)>30,"retain the island's long climb");
    assert.ok(y.some((h,i)=>h<survey[i][1]-2) && y.some((h,i)=>h>survey[i][1]+2),"both cut and fill");
  }
});

test("moving the surveying origin does not change the motorway grade line",()=>{
  const offset=79,rotate=xs=>xs.slice(offset).concat(xs.slice(0,offset));
  const original=rotate(motorwayProfile(survey,floor,.04));
  const reindexed=motorwayProfile(rotate(survey),rotate(floor),.04);
  original.forEach((value,i)=>assert.ok(Math.abs(value-reindexed[i])<1e-8));
});
