import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {generateJoinery,leafMatrix} from '../src/scene/joineryData.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const settings={family:'house',floors:2,basement:true,roomColumns:-1,attic:true,yard:true,slope:0,clearance:350};

test('domestic windows sit inside the reveal, open inward and clear walls, frames, stairs and guards',()=>{
 for(const [preset,columns,attic] of [['compact',-1,false],['compact',-1,true],['family',-1,true],['large',-1,true],['compact',2,true],['compact',6,false]]) {
  const m=generateCatalog(preset,7,{...settings,roomColumns:columns,roomRows:2,attic}),j=generateJoinery(m);
  const solids=m.parts.filter(p=>p.kind!=='terrain').map(p=>({p,s:shape(p)}));
  for(const d of j.openings.filter(d=>d.type==='window')) {
   const o=m.openings.find(o=>o.id===d.id),w=m.walls.find(w=>w.id===o.wallId),r=m.rooms.find(r=>w.rooms.includes(r.id));
   const axis=w.axis==='x'?2:0,mid=axis===2?(r.z0+r.z1)/2:(r.x0+r.x1)/2,inside=mid>w.at?1:-1;
   const plane=(w.at-(axis===2?m.depth:m.width)/2)/1000;
   for(const leaf of d.leaves) {
    assert.equal(leaf.outward[axis],inside);
    assert.ok(Math.abs((leaf.pivot[axis]-plane)*inside-(w.thickness/2000-.04))<1e-7);
    assert.ok(Math.abs(leaf.pivot[axis]-plane)+leaf.thickness/2<w.thickness/2000);
    const handles=j.pieces.filter(p=>p.leafId===leaf.id&&p.id.includes(':handle-'));
    assert.equal(handles.length,1);
    const hm=leafMatrix(leaf,0,handles[0].local,handles[0].size);
    assert.ok((hm[12+axis]-leaf.pivot[axis])*inside>0);
    for(const angle of [0,5,15,30,45,60,75,90]) {
     const mat=leafMatrix(leaf,angle*Math.PI/180,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]);
     const s=shape({center:[mat[12],mat[13],mat[14]],size:[leaf.width,leaf.height,leaf.thickness],yaw:Math.atan2(mat[2],mat[0])});
     for(const q of solids)assert.ok(!overlaps(s,q.s),`${preset}/${columns}/${attic}: ${d.id}/${angle} hits ${q.p.id}`);
    }
   }
   const frames=m.parts.filter(p=>p.kind==='frame'&&!p.id.startsWith('joinery-stop:')&&p.openingId===o.id);
   assert.ok(frames.length>=4);for(const p of frames)assert.equal(p.size[axis],.08);
  }
  for(const o of m.openings.filter(o=>o.glazed))assert.equal(Math.abs(o.mountOffset),135);
 }
});
