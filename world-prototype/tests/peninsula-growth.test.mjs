import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS} from "../src/contracts.ts";
import {inside} from "../src/math.ts";
import {planPeninsulaGrowth,growthUseAt} from "../src/peninsulaGrowth.ts";
import {growthDrawing} from "../src/growthDrawing.ts";
import {inDistrict} from "../src/districtFootprint.ts";

test("the expanded city boundary keeps holes, shoreline buffers and newly appended blocks",()=>{
  const ring=(cx,cz,radius,segments)=>{
    const point=i=>[cx+radius*Math.cos(i*2*Math.PI/segments),cz+radius*Math.sin(i*2*Math.PI/segments)];
    return Array.from({length:segments},(_,i)=>[...point(i),...point(i+1)]);
  };
  const boundary=[...ring(0,0,550,80),...ring(0,0,70,20)];
  const city={center:[0,0,0],yaw:0,halfWidth:1200,halfDepth:650,boundary};
  assert.equal(inDistrict(city,0,-40,10),false);
  assert.equal(inDistrict(city,0,-55,18),true);
  assert.equal(inDistrict(city,-75,190,0),true);
  assert.equal(inDistrict(city,0,578,30),true);
  assert.equal(inDistrict(city,0,594,35),false);
  assert.equal(inDistrict(city,910,0,5),false);
  boundary.push(...ring(910,0,55,16));
  assert.equal(inDistrict(city,910,0,5),true);
  assert.equal(inDistrict(city,850,0,3),false);
});

test("planned land holds back from paved rights of way and cannot start on a remote feeder endpoint",()=>{
  const x=4788,z=2724;
  const block=(cx,cz)=>({district:"cape",polygon:[[cx-40,cz-40],[cx+40,cz-40],[cx+40,cz+40],[cx-40,cz+40]]});
  const road=(id,from,to,start,end)=>({id,from,to,points:[start,end],width:8});
  const town=road("cape-west_cape-east","cape-west","cape-east",[x-40,10,z],[x+40,10,z]);
  const feeder=road("island-link-regional-bay","cape-east","regional-junction",town.points[1],[x+1100,10,z]);
  const track={points:[[x+195,10,z-1100],[x+195,10,z+1100]]};
  const world={settings:DEFAULTS,roads:[],region:{roads:[town,feeder],trails:[],
    peninsulaBlocks:[block(x,z),block(x+1100,z)],islandRail:{stations:[],lines:[track]}}};
  const plan=planPeninsulaGrowth(world);
  assert.ok(plan.hectares[0]>2,"the survey found developable land by the actual local street");
  assert.equal(growthUseAt(plan,x,z),0);
  for(let dx=-40;dx<1100;dx++)for(const dz of [-4,0,4])assert.equal(growthUseAt(plan,x+dx,z+dz),0);
  for(let k=0;k<plan.uses.length;k++)if(plan.uses[k]){
    const cx=plan.west+(k%plan.cols+.5)*plan.step;
    assert.ok(cx<x+195,"a road endpoint beyond the track cannot seed a detached district");
  }
});

test("tapping future land selects exactly the class painted by the smoothed plan",t=>{
  class TestPath {
    polygons=[];
    rect(x,z,w,h){this.polygons.push([[x,z],[x+w,z],[x+w,z+h],[x,z+h]]);}
    moveTo(x,z){this.current=[[x,z]];}
    lineTo(x,z){this.current.push([x,z]);}
    closePath(){this.polygons.push(this.current);}
  }
  const original=globalThis.Path2D;
  globalThis.Path2D=TestPath;
  t.after(()=>{if(original===undefined)delete globalThis.Path2D;else globalThis.Path2D=original;});
  const plan={west:200,north:350,step:32,cols:3,rows:3,uses:new Uint8Array([1,0,3,2,3,3,1,2,0])};
  const paths=growthDrawing(plan);
  for(let x=202.13;x<295;x+=2.63)for(let z=352.29;z<445;z+=2.71){
    const visible=paths.findLastIndex(path=>path.polygons.some(poly=>inside([x,z],poly)))+1;
    assert.equal(growthUseAt(plan,x,z),visible);
  }
});
