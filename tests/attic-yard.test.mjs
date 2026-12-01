import {test} from "node:test";
import assert from "node:assert/strict";
import {generateSite,terrainHeight} from "../src/scene/siteData.ts";
import {ATTIC} from "../src/scene/atticData.ts";
import {PRESETS,KINDS} from "../src/scene/buildingData.ts";
import {prismGeometry} from "../src/scene/shapes.ts";

// Exact convex XY cross-sections extruded in Z. AABBs alone report false
// collisions between roof panels, rafters, triangular gables and sloping soil.
function shape(p) {
  let xy=p.shape ? [[-.5,-.5],[.5,-.5],[p.shape==="gable"?0:p.shape==="ramp"?.5:-.5,.5]] :
    [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  xy=xy.map(([x,y])=>[p.center[0]+x*p.size[0],p.center[1]+y*p.size[1]+x*p.size[0]*(p.shearYx??0)]);
  return {xy,z0:p.center[2]-p.size[2]/2,z1:p.center[2]+p.size[2]/2,
    x0:Math.min(...xy.map(q=>q[0])),x1:Math.max(...xy.map(q=>q[0])),
    y0:Math.min(...xy.map(q=>q[1])),y1:Math.max(...xy.map(q=>q[1]))};
}
function overlaps(a,b) {
  if(Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)<1e-7 || Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)<1e-7 ||
    Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<1e-7) return false;
  for(const poly of [a.xy,b.xy]) for(let i=0;i<poly.length;i++) {
    const u=poly[i],v=poly[(i+1)%poly.length],n=[-(v[1]-u[1]),v[0]-u[0]],len=Math.hypot(...n);
    const aa=a.xy.map(p=>(p[0]*n[0]+p[1]*n[1])/len),bb=b.xy.map(p=>(p[0]*n[0]+p[1]*n[1])/len);
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<1e-7) return false;
  }
  return true;
}

for(const preset of PRESETS) test(`${preset.id}: roof, loft, apron and patio have no intersecting solids`,()=>{
  for(const slope of [-20,0,20]) for(const basement of [false,true]) for(const clearance of [350,1000]) {
    const m=generateSite(preset.id,7,{basement,slope,clearance,attic:true,yard:true});
    assert.equal(m.storeys.length,basement?4:3);
    const shapes=m.parts.map(shape);
    for(let i=0;i<m.parts.length;i++) for(let j=i+1;j<m.parts.length;j++)
      assert.ok(!overlaps(shapes[i],shapes[j]),`${slope}/${clearance}/${basement}: ${m.parts[i].id} / ${m.parts[j].id}`);
    assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length);
    for(const kind of KINDS) assert.ok(m.parts.filter(p=>p.kind===kind).length<=512);
    for(const kind of ["column","joint"])assert.equal(m.parts.filter(p=>p.group==="attic"&&p.kind===kind).length,8,"attic perimeter "+kind);
    assert.equal(m.parts.filter(p=>p.id.startsWith("A:ring-")).length,8,"attic ring beams");
    assert.equal(m.parts.filter(p=>p.group==="atticDeck"&&p.kind==="joint").length,9);
    assert.ok(!m.parts.some(p=>p.id.startsWith("stair-guard-end")),"upper landing must allow continuing upward");
    const floor=m.groundElevation/1000+6;
    const hole=m.stairOpening;
    const opening=shape({center:[(hole.x0+hole.x1-m.width)/2000,floor-.12,(hole.z0+hole.z1-m.depth)/2000],size:[(hole.x1-hole.x0-100)/1000,.24,(hole.z1-hole.z0-100)/1000]});
    for(let i=0;i<m.parts.length;i++) if(m.parts[i].kind!=="stairs") assert.ok(!overlaps(shapes[i],opening),"attic opening obstructed by "+m.parts[i].id);
    for(const p of m.parts.filter(p=>/^A:stair-(out|return)-\d+$/.test(p.id))) {
      const head=shape({center:[p.center[0],p.center[1]+p.size[1]/2+1,p.center[2]],size:[.2,2,.8]});
      for(let i=0;i<m.parts.length;i++) assert.ok(!overlaps(shapes[i],head),"headroom over "+p.id+" obstructed by "+m.parts[i].id);
    }
    // Entire top landing has at least 2 m below the roof, not only the final tread.
    const landing=shape({center:[(hole.x1+475-m.width/2)/1000,floor+1,(hole.z1-475-m.depth/2)/1000],size:[.85,2,.85]});
    for(let i=0;i<m.parts.length;i++) assert.ok(!overlaps(shapes[i],landing),"attic landing obstructed by "+m.parts[i].id);
    const nodes=new Set(["outside"]),edges=[...m.openings.map(o=>o.connects).filter(e=>e.length===2),...m.circulation];
    for(let n=0;n<m.rooms.length;n++) for(const [a,b]of edges){if(nodes.has(a))nodes.add(b);if(nodes.has(b))nodes.add(a);}
    assert.ok(m.rooms.every(r=>nodes.has(r.id)));
    const patio=m.patio;
    assert.equal(patio.x1-patio.x0,3000);
    assert.ok(m.parts.filter(p=>p.kind==="paving").every(p=>Math.abs(p.center[1]+p.size[1]/2-m.groundElevation/1000)<1e-7));
    const steps=m.parts.filter(p=>p.id.startsWith("yard-step-"));
    const last=steps.at(-1),direction=Math.abs(slope)<=5?1:slope>=0?-1:1;
    const edge=(last.center[0]+direction*last.size[0]/2)*1000+m.width/2;
    assert.ok(Math.abs((last.center[1]+last.size[1]/2)*1000-terrainHeight(edge,m.width,slope))<1e-6);
    const levels=[m.groundElevation/1000,...steps.map(p=>p.center[1]+p.size[1]/2)];
    for(let i=1;i<levels.length;i++)assert.ok(levels[i-1]-levels[i]>0&&levels[i-1]-levels[i]<=.170001);
  }
});

test("gable prisms are closed, outward facing, and match unit bounds",()=>{
  for(const type of ["gable","ramp","rampReverse"]) {
    const g=prismGeometry(type);
    assert.equal(g.indices.length,24);
    for(const p of g.positions)assert.ok(p>=-.5&&p<=.5);
    const center=[type==="gable"?0:type==="ramp"?1/6:-1/6,-1/6,0];
    for(let i=0;i<g.positions.length;i+=3){
      const dot=[0,1,2].reduce((s,k)=>s+(g.positions[i+k]-center[k])*g.normals[i+k],0);
      assert.ok(dot>0,"face normal points outward");
    }
  }
  assert.ok(ATTIC.knee>=2000);
});
