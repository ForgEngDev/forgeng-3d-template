import assert from "node:assert/strict";
import test from "node:test";
import {CollisionWorld,Walker} from "../../src/scene/physics.ts";
import {inside} from "../src/math.ts";
import {cityPavement,cityWalkingSurface} from "../src/cityPavement.ts";
import {finishPublicCrossings,planPublicGardens} from "../src/publicGardens.ts";

function blocks(){
  const roads=new Map(),wards=[];
  for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const polygon=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([x,z])=>[x*110,z*110]);
    const streets=polygon.map((a,k)=>{
      const b=polygon[(k+1)%4],from="cape-"+a.join("-"),to="cape-"+b.join("-"),id=[from,to].sort().join("/");
      if(!roads.has(id))roads.set(id,{id,from,to,points:[a,b].map(([x,z])=>[x,6,z]),width:a[0]===b[0]&&a[0]===110?19.2:7});
      return roads.get(id);
    });
    wards.push({center:[i*110+55,j*110+55],polygon,streets,landmark:false});
  }
  return {wards,roads:[...roads.values()]};
}
test("a park crossing can be traversed on foot at both distinct levels",()=>{
  const {wards}=blocks(),gardens=planPublicGardens("cape",wards,wards[4],new Set(),()=>6);
  finishPublicCrossings(gardens.civic,gardens.furniture,()=>6);
  const views=gardens.civic.map(c=>c.publicView).filter(Boolean);
  assert.deepEqual(views.map(v=>v.kind).sort(),["greenway","passage","square"]);
  assert.ok(gardens.beds.length>=6&&gardens.trees.length>=16);
  const spans=gardens.furniture.filter(p=>p.id==="cape-park-span");
  const bridge=spans.find(p=>Math.abs(p.shearYx)<1e-6);
  assert.ok(bridge.center[1]-bridge.size[1]/2-6>5);
  const collision=new CollisionWorld(gardens.furniture);
  const walk=(from,to,expectedPeak)=>{
    const w=new Walker(collision);w.spawn(from);
    const dx=to[0]-from[0],dz=to[2]-from[2],len=Math.hypot(dx,dz),steps=Math.ceil(len/.07);
    let high=from[1];
    for(let i=0;i<steps;i++){w.update(1/60,dx/steps,dz/steps,false,[],()=>6.15);high=Math.max(high,w.position[1]);}
    assert.ok(Math.hypot(w.position[0]-to[0],w.position[2]-to[2])<.2);
    assert.ok(Math.abs(high-expectedPeak)<.2);
  };
  const ramps=spans.filter(p=>Math.abs(p.shearYx)>.001);
  const toe=p=>{
    const k=-Math.sign(p.shearYx)*p.size[0]/2;
    return [p.center[0]+k*Math.cos(p.yaw),6.15,p.center[2]+k*Math.sin(p.yaw)];
  };
  walk(toe(ramps[0]),toe(ramps[1]),bridge.center[1]+bridge.size[1]/2);
  const passage=views.find(v=>v.kind==="passage");walk(passage.point,passage.ahead,6.15);
});
test("median planting stays inside the raised island and leaves pedestrian crossings open",()=>{
  const {roads}=blocks(),p=cityPavement({roads,models:[],sites:[]});
  assert.ok(p.medians.length&&p.medianPlanting.length);
  const lift=cityWalkingSurface(p.surfaces);
  for(const q of p.medianPlanting){
    assert.ok(p.medians.some(r=>inside(q,r)));assert.equal(lift(...q),.17);
  }
  for(const crossing of p.markings){
    const q=crossing.reduce(([x,z],v)=>[x+v[0]/4,z+v[1]/4],[0,0]);
    assert.ok(!p.medians.some(r=>inside(q,r)));
  }
});

test("the first stair meets the final street grade at both ends of a hillside crossing",()=>{
  const paths=[{toe:[-72,0],landing:[-16,0]},{toe:[72,0],landing:[16,0]}];
  const grade=x=>15+.045*x,parts=[],trees=[[-10,-1],[12,.6],[15,10]];
  finishPublicCrossings([{crossing:{district:"terraces",paths}}],parts,grade,trees);
  assert.deepEqual(trees,[[15,10]]);
  const world=new CollisionWorld(parts);
  for(const direction of [-1,1]){
    const start=-direction*74,w=new Walker(world);w.spawn([start,grade(start)+.15,0]);
    let peak=-Infinity;
    for(let i=0;i<1850;i++){
      w.update(1/60,direction*.08,0,false,[],(x)=>grade(x)+.15);
      peak=Math.max(peak,w.position[1]);
    }
    assert.ok(peak>21);
    assert.ok(Math.abs(w.position[0]+start)<.2);
    assert.ok(Math.abs(w.position[1]-grade(-start)-.15)<.04);
  }
});
