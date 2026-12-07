import assert from "node:assert/strict";
import test from "node:test";
import {cityCanopy,cityFronts} from "../src/cityStreets.ts";
import {protectedStreets,WalkingTrees} from "../src/walkingTrees.ts";
import {Walker,CollisionWorld} from "../../src/scene/physics.ts";

const crown=(height,kind="oak")=>({kind,mesh:{positions:[-2,height,-.1,2,height,-.1,0,height+.1,.2],indices:[0,1,2]}});
const stem={kind:"oak",mesh:{positions:[-.08,0,0,.08,0,0,.03,4,0],indices:[0,1,2]}};
const tree=(x,y,z)=>({kind:"oak",origin:[x,y,z],scale:1,yaw:0});
const plant=(trees,models,paths)=>{
  const walking=new WalkingTrees();
  const visible=walking.select(new Map([["oak",trees]]),models,protectedStreets(undefined,paths),()=>true);
  assert.deepEqual(walking.trees,visible.get("oak"));
  return walking;
};
test("walking corridors reject stems and low branches while allowing overhead crowns, across spatial cells",()=>{
  const tall=tree(31.8,0,0),blocked=tree(33.5,0,0),path=[[33.6,0,-6],[33.6,0,6]];
  const high=plant([tall,blocked],[stem,crown(4)], [path]);
  assert.deepEqual(high.trees,[tall]);
  assert.equal(high.blocks(33.6,0,0,.23,1.78),false);
  assert.equal(high.blocks(31.8,0,0,.23,1.78),true);
  assert.equal(high.blocks(33.6,0,3,.23,1.78),true);
  assert.deepEqual(plant([tall],[stem,crown(1.9)], [path]).trees,[]);
  assert.deepEqual(plant([tree(31.8,10,0)],[stem,crown(1.9)], [path]).trees.length,1);
});
test("sloping path clearance is tested throughout its horizontal overlap",()=>{
  const t=tree(0,0,0);
  assert.equal(plant([t],[crown(4)], [[[-3,0,1],[3,6,1]]]).trees.length,0);
});
test("jumping into a low crown is stopped by the walking physics",()=>{
  const field=plant([tree(0,0,0)],[stem,crown(2.5)],[]);
  const walker=new Walker(new CollisionWorld());walker.spawn([1.45,0,0]);
  let peak=0;
  for(let i=0;i<80;i++){
    walker.update(1/60,0,0,i===0,field.solids(1.45,0,walker.position[1],1.78),()=>0);
    peak=Math.max(peak,walker.position[1]);
  }
  assert.ok(peak>0&&peak<.5);assert.ok(walker.grounded);
});
test("streets in separate districts receive stable canopies and independently aligned entrance shades",()=>{
  const roads=["bay","east","terraces","gardens","south","north","town","cape"].map((d,i)=>({id:d+"-main",points:[[0,0,i*100],[100,0,i*100]],width:10}));
  const sites=roads.map((r,i)=>({model:0,yaw:.3,origin:[0,0,i*100],frontStreet:r.id}));
  const region={roads,sites,models:[{family:"office",floors:4,width:12,depth:10,entry:[-6,0],entryHeight:0}]};
  const trees=roads.map((r,i)=>({...tree(24,0,i*100+6),kind:"palm",scale:6}));
  const result=cityCanopy(region,trees);
  assert.ok(result.every((p,i)=>p.scale>9&&p.origin===trees[i].origin));
  assert.deepEqual(result,cityCanopy(region,trees));
  const facade=cityFronts(region).groups.flat()[0];
  assert.ok(facade&&facade.center[1]>2.8);
  assert.ok(Math.abs(facade.yaw-(.3-Math.PI/2))<1e-8);
});
test("pocket trees stay beyond the sidewalk and clear of entrances, buildings and existing planting",async()=>{
  const {cityPocketTrees}=await import("../src/cityStreets.ts");
  const region={
    models:[{width:8,depth:8}],
    sites:Array.from({length:12},(_,i)=>({model:0,yaw:0,origin:[i*15,0,22]})),
    roads:[{id:"bay-a",width:10,sidewalkWidth:4,points:[[0,0,0],[160,0,0]]}],
    trees:[],walks:[],
  };
  const planted=cityPocketTrees(region,()=>0);
  assert.ok(planted.length>1);
  for(const {origin:[x,,z]} of planted){
    assert.ok(z>9&&z<17);
    assert.ok(region.sites.every(site=>Math.hypot(Math.max(0,Math.abs(site.origin[0]-x)-4),Math.max(0,Math.abs(site.origin[2]-z)-4))>=4.8));
  }
  const [x,,z]=planted[0].origin;
  assert.ok(cityPocketTrees({...region,trees:[[x,z]]},()=>0).every(p=>Math.hypot(p.origin[0]-x,p.origin[2]-z)>=8.5));
  assert.ok(cityPocketTrees({...region,walks:[[[x,0,z-10],[x,0,z+10]]]},()=>0).every(p=>Math.abs(p.origin[0]-x)>=2.5));
  assert.deepEqual(cityPocketTrees(region,()=>20),[]);
});
