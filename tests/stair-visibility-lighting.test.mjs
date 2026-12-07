import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {DEFAULT_GROUPS} from '../src/scene/houseData.ts';
import {generateJoinery,leafMatrix,visiblePaneSlice} from '../src/scene/joineryData.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {surface,rgb,joinerySurface} from '../src/scene/materials.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};

test('actual building and joinery renderers keep doors and glass visible across stair floor transitions',()=>{
 const code=readFileSync(new URL('../src/scene/joineryRenderer.ts',import.meta.url),'utf8');
 const Renderer=vm.runInNewContext(stripTypeScriptTypes(code.replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+';JoineryRenderer',{
  optimizeRendering:true,surface,rgb,joinerySurface,leafMatrix,visiblePaneSlice,applySurface(){},setInstance(mesh,i,matrix){mesh.matrices[i]=Array.from(matrix);},
 });
 const renderer=new Renderer,model=generateCatalog('compact',1,settings),joinery=generateJoinery(model);
 renderer.meshes=new Map(['leaves','hardware'].map(group=>[group,{matrices:[],setInstanceCount(n){this.count=n;}}]));
 renderer.panes=joinery.pieces.filter(p=>p.kind==='glass').map(()=>({transform:{setPosition(){},setScale(){},setRotation(){}}}));
 const buildingSource=readFileSync(new URL('../src/scene/building.ts',import.meta.url),'utf8');
 const method=buildingSource.slice(buildingSource.indexOf('  refreshJoinery():void {'),buildingSource.indexOf('  update(dt:number):void {')).replace('refreshJoinery():void','refreshJoinery()');
 const Building=vm.runInNewContext(`(class {${method}})`),b=new Building;
 Object.assign(b,{joinery,joineryRenderer:renderer,openings:new OpeningController(joinery.openings),mode:'complete',groups:DEFAULT_GROUPS,separation:0,joineryEnabled:true,lod:0,canSimplify:false,glassEnabled:true,selectedOpening:'',selectedLevel:null,finish:'warm',joineryMaterial:'plastic',textures:{active:()=>false,apply(){}}});
 const frames=[];
 // Feet cross the thresholds while ascending/descending. All three house floors
 // are in the structural window, so their doors must remain in the same window.
 for(const walkingLevel of [-1,0,1,0,-1]){
  b.walkingLevel=walkingLevel;b.refreshJoinery();
  const leaves=renderer.meshes.get('leaves');frames.push({count:renderer.visibleCount,leaves:leaves.matrices.slice(0,leaves.count),glass:renderer.panes.filter(p=>p.renderInMainPass).length});
 }
 for(const frame of frames)assert.deepEqual(frame,frames[0]);
 assert.equal(frames[0].count,joinery.pieces.length);
 assert.equal(frames[0].leaves.length,joinery.pieces.filter(p=>p.kind==='door'||p.kind==='sash').length);
 b.walkingLevel=null;b.selectedLevel=1;b.refreshJoinery();assert.ok(renderer.visibleCount<frames[0].count,'manual floor inspection still filters');
});

test('one broad spot per room covers its floor corners before range fade starts',()=>{
 for(const preset of ['compact','family','large'])for(const seed of [1,7,19]){
  const model=generateCatalog(preset,seed,settings),lamps=interiorLampPlan(model);
  assert.equal(lamps.length,model.rooms.length);assert.equal(new Set(lamps.map(l=>l.id)).size,lamps.length);
  for(const l of lamps){
   const r=model.rooms.find(r=>r.id===l.id),floorY=(model.groundElevation+l.level*model.profile.pitch)/1000;
   assert.ok(l.intensity>2&&l.innerAngle>=76&&l.outerAngle===88);
   for(const x of [r.clear.x0,r.clear.x1])for(const z of [r.clear.z0,r.clear.z1]){
    const horizontal=Math.hypot((x-model.width/2)/1000-l.position[0],(z-model.depth/2)/1000-l.position[2]);
    for(const height of [0,1.1]){
     const vertical=l.position[1]-floorY-height,distance=Math.hypot(horizontal,vertical);
     assert.ok(distance<.8*l.range,`${l.id}: corner must not fall inside range fade`);
     assert.ok(Math.atan2(horizontal,vertical)*180/Math.PI<l.innerAngle,`${l.id}: corner must be inside full cone`);
    }
   }
  }
 }
});
