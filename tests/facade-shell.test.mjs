import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {familyProfile} from '../src/scene/families.ts';
import {FrameFinishRenderer,frameFinishPlan,worldFaces} from '../src/scene/frameFinish.ts';

const subtract=(ranges,a,b)=>ranges.flatMap(([lo,hi])=>b<=lo||a>=hi?[[lo,hi]]:[[lo,Math.min(hi,a)],[Math.max(lo,b),hi]].filter(([x,y])=>y-x>1e-5));
test('urban exterior wall skins remain closed across partition T-junctions, excluding intentional openings',()=>{
 for(const family of ['residential','office','tower'])for(const form of ['rectangle','l','u','wide','stepped'])for(const seed of [1,2]){
  const profile=familyProfile(family),floors=profile.min,m=generateCatalog('compact',seed,{...DEFAULT_SITE,family,form,floors,slope:0,attic:false});
  const rooms=new Map(m.rooms.map(r=>[r.id,r]));
  const solids=m.parts.filter(p=>['wall','column','beam','joint'].includes(p.kind)&&!p.shape&&!p.yaw&&!p.shearYx);
  for(const w of m.walls.filter(w=>w.exterior&&[0,floors-1].includes(Number(w.id.match(/^L(-?\d+):/)[1])))){
   const level=Number(w.id.match(/^L(-?\d+):/)[1]),room=rooms.get(w.rooms[0]),along=w.axis==='x'?0:2,across=2-along;
   const mid=across===0?(room.x0+room.x1)/2:(room.z0+room.z1)/2,sign=w.at<mid?-1:1;
   const plane=(w.at+sign*w.thickness/2-(across===0?m.width:m.depth)/2)/1000,origin=(along===0?m.width:m.depth)/2;
   for(const height of [100,600,1100,2350,profile.pitch-profile.frame-100]){
    const y=(m.groundElevation+level*profile.pitch+height)/1000;
    let missing=[[w.start,w.end]];
    for(const o of w.openings)if(height>=o.sill&&height<=o.sill+o.height)missing=subtract(missing,o.offset,o.offset+o.width);
    for(const p of solids){
     if(y<p.center[1]-p.size[1]/2||y>p.center[1]+p.size[1]/2)continue;
     if(Math.abs(p.center[across]+sign*p.size[across]/2-plane)>1e-6)continue;
     missing=subtract(missing,(p.center[along]-p.size[along]/2)*1000+origin,(p.center[along]+p.size[along]/2)*1000+origin);
    }
    assert.deepEqual(missing,[],`${family}/${form}/${seed}: ${w.id}, height ${height} has a hole in the exterior skin`);
   }
  }
 }
});

test('a column contact covered by two wall solids is hidden and restored when either wall is removed',async()=>{
 const column={id:'column',kind:'column',variant:0,center:[0,1,0],size:[.4,2,.4]};
 const lower={id:'lower',kind:'wall',variant:0,center:[.7,.5,0],size:[1,1,.4]},upper={...lower,id:'upper',center:[.7,1.5,0]};
 const model={parts:[column,lower,upper],width:2000,depth:2000,walls:[],rooms:[]};
 const plan=frameFinishPlan(model),contacts=plan.filter(b=>b.contactOnly&&b.parts.includes(column));
 const right=worldFaces(column).filter(f=>f.normal[0]>.99).flatMap(f=>f.indices);
 assert.ok(contacts.some(b=>right.every(i=>Array.from(b.geometry.indices).includes(i))));
 const renderer=new FrameFinishRenderer(),meshes=[];
 renderer.initialize({add:{instancedMesh:()=>({name(){return this;},async build(){const mesh={count:0,setInstanceCount(n){this.count=n;},setInstanceMatrix(){},setInstanceColor(){},getMaterial:()=>({setRoughness(){},setMetallic(){},setAlbedo(){}}),destroy(){}};meshes.push(mesh);return mesh;}})}});
 const prepared=await renderer.prepare(model);renderer.commit(prepared);const textures={active:()=>false,apply(){}};
 renderer.render(new Set(model.parts),'warm',textures,0);
 for(const [i,b] of prepared.entries())if(b.contactOnly)assert.equal(meshes[i].count,0);
 renderer.render(new Set([column,lower]),'warm',textures,0);
 assert.ok(prepared.some((b,i)=>b.contactOnly&&b.parts.includes(column)&&meshes[i].count>0));
 renderer.render(new Set(model.parts),'warm',textures,.2);
 for(const [i,b] of prepared.entries())if(b.contactOnly)assert.ok(meshes[i].count>0);
});
