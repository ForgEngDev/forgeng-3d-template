import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {FAMILIES} from '../src/scene/families.ts';
import {generateJoinery,leafMatrix} from '../src/scene/joineryData.ts';
import {partSolids,heightAt} from '../src/scene/physics.ts';
function inside(s,x,y,z){if(y<heightAt(s,x,z,false)-1e-6||y>heightAt(s,x,z)+1e-6)return false;let sign=0;for(let i=0;i<s.points.length;i++){const a=s.points[i],b=s.points[(i+1)%s.points.length],cross=(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]);if(Math.abs(cross)<1e-7)continue;if(sign&&Math.sign(cross)!==sign)return false;sign=Math.sign(cross);}return true;}
test('closed joinery hides perimeter running clearances behind a physical rebate in every family',()=>{
 for(const f of FAMILIES){
  const m=generateCatalog('compact',1,{family:f.id,floors:f.min,basementFloors:f.belowMin,slope:0,clearance:350,attic:false,form:'rectangle'}),j=generateJoinery(m);
  for(const d of j.openings.filter(d=>d.glazing!=='curtain').slice(0,12)){
   const l=d.leaves[0],a=l.along,n=l.outward,o=l.pivot;
   const us=d.leaves.flatMap(l=>[l.pivot,l.pivot.map((v,k)=>v+l.along[k]*l.width)]).map(p=>(p[0]-o[0])*a[0]+(p[2]-o[2])*a[2]),lo=Math.min(...us),hi=Math.max(...us),h=l.height;
   const solids=m.parts.filter(p=>p.openingId===d.id&&p.kind==='frame').flatMap(partSolids);
   for(const [u,v] of [[lo-.002,h*.5],[hi+.002,h*.5],[(lo+hi)/2,h+.002],[(lo+hi)/2,-.004]]){
    let covered=false;for(let depth=0;depth<.2&&!covered;depth+=.001){const x=o[0]+u*a[0]-depth*n[0],z=o[2]+u*a[2]-depth*n[2];covered=solids.some(s=>inside(s,x,o[1]+v,z));}
    assert.ok(covered,`${f.id}: ${d.id} uncovered perimeter at ${u},${v}`);
   }
  }
 }
});
test('meeting seal is attached to its leaf, follows animation and never becomes a fixed centre post',()=>{
 const m=generateCatalog('compact',1,{family:'house',floors:2,basementFloors:0,slope:0,clearance:350,attic:false,roomColumns:-1}),j=generateJoinery(m);
 const seals=j.pieces.filter(p=>p.id.endsWith(':meeting-seal'));assert.ok(seals.length>0);
 for(const p of seals){const d=j.openings.find(d=>d.id===p.openingId),leaf=d.leaves.find(l=>l.id===p.leafId);assert.ok(leaf);const closed=leafMatrix(leaf,0,p.local,p.size),open=leafMatrix(leaf,Math.PI/2,p.local,p.size);assert.ok(Math.hypot(open[12]-closed[12],open[14]-closed[14])>.3);assert.ok(!m.parts.some(q=>q.id===p.id));}
});
