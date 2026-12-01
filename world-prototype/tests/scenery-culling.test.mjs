import test from "node:test";
import assert from "node:assert/strict";
import {packSurface,pavementDetailWidth,subpixelPavement} from "../src/surfacePatches.ts";
import {spansPavementPlane} from "../src/geometry.ts";
import {groundPlantCells} from "../src/groundPlantCells.ts";
import {createCameraFrustum} from "../src/cameraFrustum.ts";
import {testCamera} from "./testCamera.mjs";
import {WorldCamera} from "../src/camera.ts";
import {peninsulaShore} from "../src/coastline.ts";
import {CORE_NORTH,CORE_WEST,CORE_SIZE} from "../src/terrain.ts";

test("the peninsula panorama includes the estuary, southern beaches and cape on a phone and a wide screen",()=>{
  for(const aspect of [.49,1.55]){
    const camera=testCamera([0,4,6],[0,0,0],{aspect});
    const orbit=new WorldCamera(camera);
    orbit.world={region:{peninsulaBlocks:[{}]}};
    orbit.terrain={surface:()=>12};
    orbit.focusSettlement("peninsula");orbit.update(0);
    assert.equal(orbit.destination,"peninsula");
    const m=camera.viewProjectionMatrix;
    for(const [u,v] of peninsulaShore){
      const x=CORE_WEST+u*CORE_SIZE,z=CORE_NORTH+v*CORE_SIZE;
      const [cx,cy,cz,w]=[0,1,2,3].map(i=>m[i]*x+m[4+i]*12+m[8+i]*z+m[12+i]);
      assert.ok(w>0&&cz>=0&&cz<=w&&Math.abs(cx/w)<=.91&&Math.abs(cy/w)<=.71);
    }
  }
});

test("the skyline view keeps both twin crowns separate and the landmark spire in frame",()=>{
  const tower=(family,floors,height)=>({family,floors,skyline:[{center:[0,height/2,0],size:[20,height,15]}]});
  const models=[tower("supertall",80,385),tower("tower",44,182)];
  const sites=[{model:0,origin:[5600,54,265]},{model:1,origin:[5517,53,76]},{model:1,origin:[5504,56,119]}];
  const region={models,sites,settlements:[{id:"cape",focus:sites[0].origin}]};
  for(const aspect of [.49,1.55]){
    const camera=testCamera([0,4,6],[0,0,0],{aspect});
    const orbit=new WorldCamera(camera);
    orbit.world={region};orbit.terrain={surface:()=>45};
    orbit.focusSettlement("skyline");orbit.update(0);
    const m=camera.viewProjectionMatrix;
    const crowns=sites.map(({model,origin:[x,y,z]})=>{
      y+=models[model].skyline[0].size[1];
      const [cx,cy,w]=[0,1,3].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]);
      assert.ok(w>0&&Math.abs(cx)<w&&Math.abs(cy)<w);
      return cx/w;
    });
    assert.ok(Math.abs(crowns[1]-crowns[2])>.09);
  }
});

test("oblique coast sectors on both screen edges agree with ForgeNG clip space at every lens and aspect",()=>{
  const eye=[2740,1750,-3280],target=[3970,24,-6300];
  for(const fov of [48,64,67,69])for(const aspect of [.5625,1,2.22]){
    const camera=testCamera(eye,target,{fov,aspect,near:3,far:24000,up:[.04,1,.03]});
    const matrix=camera.viewProjectionMatrix,{outsideSphere}=createCameraFrustum(matrix);
    const view=camera.viewMatrix,depth=3600;
    for(const screenX of [-1.1,-1.005,-.995,-.8,0,.8,.995,1.005,1.1])for(const screenY of [-1.1,-.98,0,.98,1.1]){
      const right=screenX*depth/camera.projectionMatrix[0],up=screenY*depth/camera.projectionMatrix[5];
      const [x,y,z]=eye.map((n,i)=>n+right*view[4*i]+up*view[4*i+1]-depth*view[4*i+2]);
      const clip=[0,1,2,3].map(i=>matrix[i]*x+matrix[4+i]*y+matrix[8+i]*z+matrix[12+i]);
      const [cx,cy,cz,w]=clip;
      const visible=Math.abs(cx)<=w && Math.abs(cy)<=w && cz>=0 && cz<=w;
      assert.equal(outsideSphere(x,y,z,0),!visible,`FOV ${fov}, aspect ${aspect}, at (${screenX}, ${screenY})`);
      if(Math.abs(screenX)===1.005 && Math.abs(screenY)<1)
        assert.equal(outsideSphere(x,y,z,64),false,"sector intersects the frame even though its centre is outside");
    }
  }
});

test("sphere tests retain sectors crossing the near and far WebGPU depth boundaries",()=>{
  const camera=testCamera([3,7,100],[3,7,0],{near:10,far:110});
  const {outsideSphere}=createCameraFrustum(camera.viewProjectionMatrix);
  for(const [z,r,culled] of [[96,1,true],[93,4,false],[70,0,false],[-12,3,false],[-15,4,true]])
    assert.equal(outsideSphere(3,7,z,r),culled);
});

test("pavement patches retain every winding, UV and normal under transferable bounds",()=>{
  const mesh={positions:[],normals:[],uvs:[],indices:[]};
  for(let i=0;i<9000;i++){
    const x=i%3===0?-850:850,z=i%200*4;
    for(const [u,v] of [[0,0],[1,0],[0,1]]){
      mesh.indices.push(mesh.positions.length/3);mesh.positions.push(x+u,0,z+v);
      mesh.uvs.push(i,u+v);mesh.normals.push(.25,.75,.25);
    }
  }
  const buffers=[],patches=packSurface(mesh,buffers);
  assert.ok(patches.length>1);
  assert.equal(buffers.length,patches.length*4);
  const seen=new Set();
  for(const p of patches)for(let j=0;j<p.indices.length;j+=3){
    const a=p.indices[j],id=p.uvs[a*2];
    assert.ok(!seen.has(id));seen.add(id);
    for(let n=0;n<3;n++){
      const v=p.indices[j+n],o=mesh.indices[id*3+n];
      assert.deepEqual(Array.from(p.positions.subarray(3*v,3*v+3)),mesh.positions.slice(3*o,3*o+3));
      assert.deepEqual(Array.from(p.normals.subarray(3*v,3*v+3)),mesh.normals.slice(3*o,3*o+3));
      assert.deepEqual(Array.from(p.uvs.subarray(2*v,2*v+2)),mesh.uvs.slice(2*o,2*o+2));
      assert.ok(Math.hypot(p.positions[3*v]-p.x,p.positions[3*v+1]-p.y,p.positions[3*v+2]-p.z)<=p.radius);
    }
  }
  assert.equal(seen.size,9000);
});

test("near vegetation capacity holds across empty cells and negative cell boundaries",()=>{
  const plants=Array.from({length:180},(_,i)=>({origin:[i%12*41-230,0,Math.floor(i/12)*57-360]}));
  const grid=groundPlantCells(plants);
  assert.ok(grid.capacity<plants.length/2);
  for(let z=-410;z<510;z+=19)for(let x=-300;x<310;x+=27){
    const candidates=grid.near(x,z);
    assert.ok(candidates.length<=grid.capacity);
    for(const [i,{origin}] of plants.entries())if(Math.hypot(x-origin[0],z-origin[2])<48.4)assert.ok(candidates.includes(i));
  }
});

test("graded pavement spans native vertices only when the complete convex area shares its plane and normals",()=>{
  const positions=[[0,0],[20,0],[20,10],[0,10],[10,5]].flatMap(([x,z])=>[x,12+.04*x-.03*z,z]);
  const mesh={positions,normals:Array.from({length:5},()=>[-.04,1,.03]).flat(),uvs:[],
    indices:[0,1,4,1,2,4,2,3,4,3,0,4]};
  assert.equal(spansPavementPlane(mesh,0,[0,1,2,3]),true);
  mesh.positions[13]+=.001;
  assert.equal(spansPavementPlane(mesh,0,[0,1,2,3]),false);
  mesh.positions[13]-=.001;
  mesh.normals[12]=.26;
  assert.equal(spansPavementPlane(mesh,0,[0,1,2,3]),false);
  mesh.normals[12]=-.04;
  assert.equal(spansPavementPlane(mesh,0,[0,1,4,2,3]),false);
});

test("subpixel pavement bands use projected width with hysteresis and preserve every road and painted cutout",()=>{
  for(const layer of ["roads","streetBed","marks","cityCrossings","shoulders","structures","sidewalks"]){
    assert.equal(subpixelPavement(pavementDetailWidth(layer),100000,850,false),false);
  }
  const curb=pavementDetailWidth("curbs");
  assert.equal(subpixelPavement(curb,2500,850,false),true);
  assert.equal(subpixelPavement(curb,1100,850,false),false);
  assert.equal(subpixelPavement(curb,1100,850,true),true);
  assert.equal(subpixelPavement(curb,500,850,true),false);
  assert.equal(subpixelPavement(curb,0,850,true),false);
});

