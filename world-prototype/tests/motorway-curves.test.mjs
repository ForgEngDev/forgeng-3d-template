import assert from "node:assert/strict";
import test from "node:test";
import {refineMotorwayCurves} from "../src/motorwayCurves.ts";
import {drivePose,motorwayRoute} from "../src/motorwayNetwork.ts";

function maximumTurn(points){
  let max=0;
  const n=points.length-1;
  for(let i=0;i<n;i++){
    const a=points[(i+n-1)%n],p=points[i],b=points[i+1];
    const x=p[0]-a[0],z=p[2]-a[2],dx=b[0]-p[0],dz=b[2]-p[2];
    max=Math.max(max,Math.atan2(Math.abs(x*dz-z*dx),x*dx+z*dz)*180/Math.PI);
  }
  return max;
}

test("one continuous curve carries the edge stripes, ramps, decks and tunnels across motorway section joins",()=>{
  const survey=Array.from({length:36},(_,i)=>{
    const angle=i*2*Math.PI/36;
    return [240*Math.cos(angle),8+2*Math.cos(angle),133*Math.sin(angle)];
  });
  const section=(from,to,points)=>({id:"ring-"+from,from,to,points,width:18,motorway:true,maxGrade:.04});
  const first=section("ring-km0","junction",survey.slice(0,13));
  const second=section("junction","ring-km0",survey.slice(12).concat([survey[0]]));
  second.width=20;
  first.bridges=[[8,12]];second.tunnels=[[0,3]];
  const ramp={id:"ring-ramp",from:"junction",to:"town",width:6,
    points:[[...survey[12]],[survey[12][0],9,survey[12][2]+30]]};
  const roads=[second,ramp,first],original=motorwayRoute(roads);
  assert.ok(maximumTurn(original.points)>15);
  refineMotorwayCurves(roads);
  const curve=motorwayRoute(roads),sections=curve.sections(first).slice(0,-1).concat(curve.sections(second));
  assert.ok(Math.abs(curve.length-original.length)/original.length<.003);
  assert.ok(maximumTurn(curve.points)<1.3);
  for(const off of [-8.55,8.55]){
    const edge=sections.map(({p,nx,nz})=>[p[0]+nx*off,p[1],p[2]+nz*off]);
    assert.ok(maximumTurn(edge)<1.4,"both pavement stripes turn continuously through section seams");
  }
  const bridge=first.bridges[0],bore=second.tunnels[0];
  for(const [p,k] of [[first.points[bridge[0]],8],[first.points[bridge[1]],12],[second.points[bore[0]],12],[second.points[bore[1]],15]]){
    assert.deepEqual([p[0],p[2]],[survey[k][0],survey[k][2]]);
  }
  assert.deepEqual(first.points.at(-1),ramp.points[0]);
  assert.deepEqual(curve.frame(0),curve.frame(curve.length));
  const s=curve.exits[0].station;
  assert.equal(curve.frame(s-1).halfWidth,9);assert.equal(curve.frame(s+1).halfWidth,10);
  assert.ok(curve.frame(s-1).bridge);
  assert.ok(curve.frame(s+1).elevated&&!curve.frame(s+1).bridge);
  for(const dir of [-1,1]){
    const a=drivePose(curve,{},s-.01,dir).point,b=drivePose(curve,{},s+.01,dir).point;
    assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<.03);
  }
});
