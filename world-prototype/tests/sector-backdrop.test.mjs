import assert from "node:assert/strict";
import test from "node:test";
import {backdropGeometry,backdropRoads} from "../src/sectorBackdrop.ts";
import {sectorSeam} from "../src/sectorSeam.ts";

test("a long overview road has matching edges after a detailed sector replaces it",()=>{
  const road={positions:[1,1,1,31,31,1,31,31,3],indices:[0,1,2]};
  const pieces=backdropRoads(road,{originX:0,originZ:0,span:10});
  assert.equal(pieces.size,4);
  for(const [key,piece] of pieces){
    const col=Number(key.split("_")[0]);
    for(let i=0;i<piece.positions.length;i+=3){
      const x=piece.positions[i];
      assert.ok(x>=col*10 && x<=(col+1)*10);
      assert.equal(piece.positions[i+1],x);
    }
    const edge=(side,axis)=>Array.from(new Set(side.positions.filter((_,i)=>i%3===2&&side.positions[i-2]===axis))).sort((a,b)=>a-b);
    if(col<3)assert.deepEqual(edge(piece,(col+1)*10),edge(pieces.get((col+1)+"_0"),(col+1)*10));
  }
});

test("detailed terrain keeps the lake elevation and can close a mixed-resolution seam",()=>{
  const n=7,heights=new Int16Array(n*n).fill(80),waterLevels=new Int16Array(n*n);
  const field={n,step:1,west:0,north:0,heights,waterLevels,colors:new Uint8Array(3*n*n)};
  const entry={col:1,row:1};
  assert.equal(backdropGeometry(field,2,entry).water,undefined);
  heights[2*n+2]=waterLevels[2*n+2]=48;
  const {water}=backdropGeometry(field,2,entry);
  assert.ok(water.indices.length);
  assert.equal(water.positions[1],6);
  const tile={positions:new Float32Array([2,4,2,2,5,3,3,8,2]),indices:new Uint32Array([0,1,2])};
  const stitch=sectorSeam([tile],field,2,1,1,0,false);
  assert.deepEqual([...stitch.positions],[2,4,2,2,5,3,2,6,2,2,10,3]);
  assert.ok(stitch.uvs.every(Number.isFinite));
});

test("parent backdrop and all child sectors use the same terrain triangles, normals and UVs",()=>{
  const n=9,heights=Int16Array.from({length:n*n},(_,i)=>(i*31)%177);
  const field={n,step:1,west:-2,north:-3,heights,waterLevels:new Int16Array(n*n),colors:Uint8Array.from({length:3*n*n},(_,i)=>i%256)};
  function faces(mesh){
    const records=[];
    for(let i=0;i<mesh.indices.length;i+=3){
      const ids=mesh.indices.slice(i,i+3);
      records.push(Array.from(ids,id=>[
        ...mesh.positions.slice(id*3,id*3+3),...mesh.normals.slice(id*3,id*3+3),...mesh.uvs.slice(id*2,id*2+2)
      ].join(",")).join("/"));
    }
    return records;
  }
  const macro=backdropGeometry(field,8,{col:0,row:0});
  const detail=[];
  for(let col=0;col<4;col++)for(let row=0;row<4;row++)
    detail.push(...faces(backdropGeometry(field,2,{col,row}).coarse));
  assert.deepEqual(faces(macro.coarse).sort(),detail.sort());
  assert.ok(macro.water.indices.length);
});

test("the starting area covers the visible ground on four sides of a sector junction",async()=>{
  const {openingFootprint}=await import("../src/openingFootprint.ts");
  const grid={originX:0,originZ:0,span:16,sectors:[]};
  for(let row=0;row<8;row++)for(let col=0;col<8;col++)grid.sectors.push({id:col+"_"+row,col,row});
  const field={n:129,west:0,north:0,step:1,heights:new Int16Array(129**2)};
  const view={position:[48,10,48],target:[48,0,48],fov:60,aspect:1.75,getForward:()=>[0,-1,0]};
  assert.deepEqual(new Set(openingFootprint(view,grid,field).map(e=>e.id)),new Set(["2_2","2_3","3_2","3_3"]));
  view.position[1]=130;
  assert.ok(openingFootprint(view,grid,field).length<=12);
  assert.equal(openingFootprint(view,grid,field)[0].id,"3_3");
});

test("distant asphalt shades only road-covered land, continuously across sector edges",()=>{
  const n=9,field={n,step:1,west:0,north:0,heights:new Int16Array(n*n).fill(80),
    waterLevels:new Int16Array(n*n),colors:new Uint8Array(3*n*n).fill(160),roadCover:new Uint8Array(n*n)};
  const left={col:0,row:0},right={col:1,row:0};
  assert.equal(backdropGeometry(field,4,left).coarse.colors,undefined);
  field.roadCover.fill(255,2*n,3*n);
  field.roadCover[n+4]=127;
  field.heights[2*n+2]=0;
  const a=backdropGeometry(field,4,left),b=backdropGeometry(field,4,right);
  const rgba=(mesh,id)=>[...mesh.colors.slice(id*4,id*4+4)];
  assert.deepEqual(rgba(a.coarse,0),[1,1,1,1]);
  assert.deepEqual(rgba(a.coarse,12),[1,1,1,1]);
  const full=rgba(a.coarse,14),half=rgba(a.coarse,9);
  assert.deepEqual(full,rgba(b.coarse,10));
  assert.deepEqual(half,rgba(b.coarse,5));
  assert.ok(full[0]<half[0]&&half[0]<1&&full[3]===1);
  const original=backdropGeometry({...field,roadCover:undefined},4,left);
  assert.deepEqual(a.water.colors,original.water.colors);
  assert.deepEqual(a.coarse.positions,original.coarse.positions);
});
