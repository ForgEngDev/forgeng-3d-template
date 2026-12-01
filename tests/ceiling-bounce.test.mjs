import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
import {ceilingBouncePlan,CEILING_BOUNCE_TAG} from '../src/scene/ceilingBounce.ts';
import {insideTowerRoom} from '../src/scene/superTallInterior.ts';

test('ceiling volumes cover their own rooms on each floor, including all rotated Y wings',()=>{
 for(const family of ['house','residential','office','tower','supertall']){
  const m=generateCatalog('compact',1,{...DEFAULT_SITE,family,floors:family==='supertall'?80:family==='tower'?12:2,attic:false});
  const lamps=interiorLampPlan(m),volumes=ceilingBouncePlan(m,lamps);assert.equal(volumes.size,lamps.length);
  for(const l of lamps){const data=volumes.get(l.id),room=m.rooms.find(r=>r.id===l.id);
   assert.equal(data[15],CEILING_BOUNCE_TAG);assert.ok(Math.abs(data[13]-l.position[1]-.08)<.0001);
   const expected=room.polygon??[[room.clear.x0,room.clear.z0],[room.clear.x1,room.clear.z0],[room.clear.x1,room.clear.z1],[room.clear.x0,room.clear.z1]];
   assert.equal(data[12],expected.length);
   for(let i=0;i<expected.length;i++){
    assert.ok(Math.abs(data[2*i]-(expected[i][0]-m.width/2)/1000)<.0001);
    assert.ok(Math.abs(data[2*i+1]-(expected[i][1]-m.depth/2)/1000)<.0001);
   }
  }
 }
});

// Reference checks for the shader's geometric gates. The shader itself is
// compiled and visually checked in the browser; these cover off/floor/room cases.
const bounceGate=(d,p,n,on=true)=>on&&n[1]<=-.9&&Math.abs(p[1]-d[13])<=.025&&insideTowerRoom(Array.from({length:d[12]},(_,i)=>[d[2*i],d[2*i+1]]),p[0],p[2]);
test('ceiling contribution excludes floors, walls, adjacent rooms, other storeys and switched-off sources',()=>{
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,attic:false}),lamps=interiorLampPlan(m),d=ceilingBouncePlan(m,lamps).values().next().value;
 const x=(d[0]+d[4])/2,z=(d[1]+d[5])/2,p=[x,d[13],z];
 assert.ok(bounceGate(d,p,[0,-1,0]));
 assert.equal(bounceGate(d,p,[0,1,0]),false);assert.equal(bounceGate(d,p,[1,0,0]),false);
 assert.equal(bounceGate(d,[x,d[13]-3,z],[0,-1,0]),false);
 assert.equal(bounceGate(d,[x+100,d[13],z],[0,-1,0]),false);
 assert.equal(bounceGate(d,p,[0,-1,0],false),false);
});

const core=readFileSync(new URL('../src/vendor/forgeng/core/forge-core.esm.js',import.meta.url),'utf8');
test('actual spot GPU packing preserves direct-light data and the real shadow matrix',()=>{
 const start=core.indexOf('setRoomBounceData(e){'),end=core.indexOf('normalizeDirection(){',start);
 const methods=vm.runInNewContext('({'+core.slice(start,end).replace('}getGPUData','},getGPUData')+'})',{Float32Array,Number,Math});
 const light={...methods,direction:[0,-1,0],enabled:true,intensity:2,range:9,constant:1,linear:.08,quadratic:.012,innerAngle:76,outerAngle:88,color:[1,.91,.78],position:[0,2.5,0],lightMatrix:Float32Array.from({length:16},(_,i)=>i/16),gpuData:new Float32Array(32)};
 const before=light.getGPUData().slice(),shadow=light.lightMatrix.slice(),data=new Float32Array(16);data[12]=4;data[13]=2.58;data[14]=.18;data[15]=-48;
 light.setRoomBounceData(data);const packed=light.getGPUData().slice();assert.deepEqual(packed.slice(0,16),before.slice(0,16));assert.deepEqual(packed.slice(16),data);assert.deepEqual(light.lightMatrix,shadow);
 light.enabled=false;assert.equal(light.getGPUData()[4],0);
 light.setRoomBounceData(null);assert.deepEqual(light.getGPUData().slice(16),shadow);
 assert.throws(()=>light.setRoomBounceData(new Float32Array(15)));
 assert.throws(()=>light.setRoomBounceData(new Float32Array(16)));
 assert.ok(core.includes('this.shadowMatricesData.set(e.light.lightMatrix,16*r)'));
});
test('all lighting ABI copies use the same bounded ceiling term on all three material paths',()=>{
 const bodies=['core/forge-core.esm.js','runtime/assets/chunks/engine-asset-services.js','runtime/renderer/chunks/ShadowShaderAbi.js'].map(f=>{
  const s=readFileSync(new URL('../src/vendor/forgeng/'+f,import.meta.url),'utf8'),a=s.indexOf('fn roomCeilingBounce('),b=s.indexOf('fn getLightRadiance(',a);assert.ok(a>0&&b>a);return s.slice(a,b);
 });
 assert.equal(new Set(bodies).size,1);assert.ok(bodies[0].includes('light.params.x<=0.0'));assert.ok(bodies[0].includes('n.y> -0.9'));assert.ok(bodies[0].includes('abs(p.y-data[3].y)>0.025'));
 const s=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 assert.equal(s.split('directLighting+=roomCeilingBounce(light,in.worldPos,N_geom)').length-1,3);
});
