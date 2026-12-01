import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULTS} from "../src/contracts.ts";
import {CHUNK_SIZE,NORTH,Terrain,WEST} from "../src/terrain.ts";
import {ribbon} from "../src/geometry.ts";
import {urbanBlockGrade} from "../src/urbanBlockGrade.ts";
import {urbanFoundationWalls} from "../src/urbanFoundations.ts";

test("a downhill wall receives a continuous structural base seated below the cut",()=>{
  const model={width:12,depth:10,entryHeight:.35},site={origin:[0,19.65,0],yaw:0};
  const ground={surface:(x,z)=>Math.min(19.93,18.3+(5-z)*.8)};
  const walls=urbanFoundationWalls(site,model,ground,"plot");
  const downhill=walls.find(w=>w.start[1]>4.8&&w.end[1]>4.8);
  assert.ok(downhill&&Math.abs(downhill.end[0]-downhill.start[0])===12);
  assert.ok(downhill.bottom<ground.surface(0,5)&&downhill.top>19.95);
  assert.equal(walls.filter(w=>w.start[1]<-4.8&&w.end[1]<-4.8).length,0);
});

test("a shared block grade follows the street slope, bounds excavation and leaves the public edges alone",()=>{
  const poly=[[0,0],[60,0],[60,72],[0,72]],profile=(x,z)=>22+.04*x-.035*z;
  const raw=(x,z)=>profile(x,z)+3*Math.exp(-((x-36)**2+(z-36)**2)/120);
  const bed=urbanBlockGrade("block",poly,[6,6,6,6],profile,raw,2.5);
  assert.ok(bed);
  const t=new Terrain(DEFAULTS,[bed]);
  t.base=raw;
  assert.ok(Math.abs(bed.gradient[0]-.04)<1e-8);
  assert.ok(Math.abs(bed.gradient[1]+.035)<1e-8);
  assert.ok(Math.abs(t.height(36,36)-raw(36,36)+1.6)<1e-8);
  for(const [x,z] of [[1,30],[59,20],[18,4],[34,67],[-5,35]])assert.equal(t.height(x,z),raw(x,z));
  const pad={kind:"pad",id:"lot",points:[[30,20,28]],halfWidth:7,halfDepth:5,blend:2,
    operation:"cut-fill",footprint:[[23,23],[37,23],[37,33],[23,33]]};
  const developed=new Terrain(DEFAULTS,[bed,pad]);
  developed.base=raw;
  assert.equal(developed.height(30,28),20);
  assert.equal(developed.height(42,45),t.height(42,45));
});

for(const z of [816,64])test(`a confined plinth cut at z=${z} matches its pavement and walkable surface on a mixed resolution grid`,()=>{
  const x=5136,edit={kind:"pad",id:"building",points:[[x+2,24,z+2]],halfWidth:1.4,halfDepth:1.7,blend:.7,
    buildingPlinth:true,plinthCells:[[x,z,.5],[x+4,z,1]],operation:"cut-fill"};
  const terrain=new Terrain(DEFAULTS,[edit]).enableCache();
  terrain.base=(a,b)=>26+.07*(a-x)+.05*(b-z);
  const mesh=terrain.chunk(Math.floor((x-WEST)/CHUNK_SIZE),Math.floor((z-NORTH)/CHUNK_SIZE),false);
  const paving=ribbon([[x-4,0,z+2],[x+12,0,z+2]],7,terrain,.04);
  const elevation=(buffer,x,z)=>{
    const p=buffer.positions;
    for(let i=0;i<buffer.indices.length;i+=3){
      const a=buffer.indices[i]*3,b=buffer.indices[i+1]*3,c=buffer.indices[i+2]*3;
      const bx=p[b]-p[a],bz=p[b+2]-p[a+2],cx=p[c]-p[a],cz=p[c+2]-p[a+2],det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-8)continue;
      const dx=x-p[a],dz=z-p[a+2],u=(dx*cz-dz*cx)/det,v=(dz*bx-dx*bz)/det;
      if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)return p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);
    }
  };
  assert.equal(terrain.plinthStep(x+1,z+1),.5);
  assert.equal(terrain.plinthStep(x+5,z+1),1);
  assert.equal(terrain.plinthStep(x+9,z+1),Infinity);
  for(const dx of [-.01,0,.01,.73,2.8,3.98,4,4.01,6.8,8.01])
    for(const dz of [-.01,.01,1.28,3.77,4.01]){
      const y=terrain.surface(x+dx,z+dz);
      const rendered=elevation(mesh,x+dx,z+dz);
      assert.ok(Math.abs(rendered-y)<1e-6,`terrain at ${dx},${dz}: ${rendered} versus ${y}`);
      assert.ok(Math.abs(elevation(paving,x+dx,z+dz)-y-.04)<.001,`paving at ${dx},${dz}`);
    }
});
