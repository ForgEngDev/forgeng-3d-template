import {strict as assert} from "node:assert";
import test from "node:test";
import {prepareSurfaces,ribbon,terrainOverview} from "../src/geometry.ts";
import {cutTerrain} from "../src/excavationMesh.ts";
import {streetLayout} from "../src/streetFootprints.ts";
import {orbitDepth} from "../src/orbitDepth.ts";
import {Terrain} from "../src/terrain.ts";
import {DEFAULTS} from "../src/contracts.ts";
import {cityWalkWidth,sidewalkCornerBeds} from "../src/cityPavement.ts";
import {refineLocalRoads} from "../src/localRoadCurves.ts";
import {urbanFrontageFloor} from "../src/urbanFrontageFinish.ts";
import {setFrontageSeam,entrancePlanes} from "../src/frontageSeam.ts";

// Assign a shared edge to exactly one triangle, including probes on a new diagonal.
function owners(mesh,x,z){
  let total=0;
  const edge=(a,b,px,pz)=>(b[0]-a[0])*(pz-a[1])-(b[1]-a[1])*(px-a[0]);
  for(let i=0;i<mesh.indices.length;i+=3){
    const [a,b,c]=mesh.indices.slice(i,i+3).map(id=>[mesh.positions[id*3],mesh.positions[id*3+2]]);
    const area=edge(a,b,...c);
    if(Math.abs(area)<1e-9)continue;
    const vertices=area>0?[a,b,c]:[a,c,b];
    if(vertices.every((v,j)=>{
      const w=vertices[(j+1)%3],side=edge(v,w,x,z);
      if(Math.abs(side)>1e-8)return side>0;
      return w[1]<v[1] || (w[1]===v[1] && w[0]>v[0]);
    }))total++;
  }
  return total;
}

test("narrow city roadbeds and individual foundations retain fine terrain through a remote sector",()=>{
  const road={id:"cape-coast-road",kind:"road",points:[[5700,13,-653],[5990,13,-653]],halfWidth:6.5,blend:5,operation:"cut-fill"};
  const pad={id:"terraces-pad-2",kind:"pad",points:[[6220,18,-653]],halfWidth:11,halfDepth:7,yaw:.24,blend:2.2,operation:"cut-fill"};
  const t=new Terrain(DEFAULTS,[road,pad]).enableCache();
  for(const x of [5730,5841,5963,6220]){
    assert.ok(t.detailStep(Math.floor(x/32)*32,-656)<=4);
    assert.ok(Math.abs(t.surface(x,-653)-(x===6220?18:13))<.001);
  }
});

test("a side street's verge cannot lift the outside lane of a surveyed avenue",()=>{
  const avenue={id:"cape-avenue",kind:"road",points:[[6100,10,200],[6200,10,200]],
    halfWidth:13,pavementHalfWidth:10.55,pavementPriority:11.05,surfaceStep:1,blend:4,operation:"cut-fill"};
  const cross={id:"cape-cross",kind:"road",points:[[6130,20,160],[6130,10,200]],
    halfWidth:7.3,pavementHalfWidth:3.6,pavementPriority:3.6,blend:4,operation:"cut-fill"};
  const terrain=new Terrain(DEFAULTS,[avenue,cross]).enableCache();
  assert.equal(terrain.detailStep(6112,184),1);
  assert.equal(terrain.surface(6136.2,191.05),10);
  assert.equal(terrain.height(6130,180),15);
});

test("an urban entrance replaces overlapping soil and paving at its surveyed walking height",()=>{
  const path=[[12,5.38,12],[12,5.06,20]],site={frontage:{points:path,width:2}};
  const world={roads:[],buildings:[],parcels:[],parcelEdges:[],region:{
    roads:[],sites:[site],models:[],walks:[path],gardens:[],markings:[],
    plazas:[[[8,8],[16,8],[16,24],[8,24]]],
  }};
  const ground={surface:()=>5.7,waterLevel:()=>0,surfaceNormal:()=>[0,1,0],detailStep:()=>4};
  const layout=streetLayout(world,ground),layers=prepareSurfaces(world,ground,layout);
  const soil={positions:[8,5.7,8,16,5.7,8,8,5.7,24,16,5.7,24],indices:[0,2,1,1,2,3],
    uvs:[0,0,1,0,0,1,1,1],normals:[0,1,0,0,1,0,0,1,0,0,1,0]};
  cutTerrain(soil,layout.cuts);
  const x=12.2,z=16.2;
  assert.equal(owners(soil,x,z),0);
  assert.equal(owners(layers.sidewalks,x,z),1);
  assert.equal(owners(layers.plazas,x,z)+owners(layers.access,x,z),0);
  assert.equal(owners(soil,14,z),1);
  assert.ok(Math.abs(urbanFrontageFloor([site])(x,z)-(5.38-(z-12)*.04))<1e-7);
  for(let i=0;i<layers.sidewalks.positions.length;i+=3){
    const y=layers.sidewalks.positions[i+1],v=layers.sidewalks.positions[i+2];
    assert.ok(Math.abs(y-(5.38-(v-12)*.04))<1e-7);
  }
});

test("both corners and the middle of a diagonal entrance land on the sloping public sidewalk",()=>{
  const road={points:[[0,7,16],[40,9,16]]};
  const ground={surface:(x,z)=>7+x*.05};
  const curb=[21,8.20,10],door=[17,8.37,3];
  const site={frontage:{points:[door,curb],width:2}};
  setFrontageSeam(site,road,ground,.15);
  const {sidewalkEdge}=site.frontage;
  assert.ok(sidewalkEdge);
  for(const [x,y,z] of sidewalkEdge){
    assert.equal(z,curb[2]);
    assert.ok(Math.abs(y-(ground.surface(x,z)+.15))<1e-9);
  }
  const planes=entrancePlanes(site.frontage),surface=urbanFrontageFloor([site]);
  assert.ok(planes.every(p=>Number.isFinite(p.gx)&&Number.isFinite(p.gz)));
  for(const f of [.25,.5,.75]){
    const [x,y,z]=door.map((v,k)=>v+f*(curb[k]-v));
    assert.ok(Math.abs(surface(x,z)-y)<1e-8);
  }
});

test("the outer sidewalk of a hillside bend meets both roadbeds before the natural verge begins",()=>{
  const node=[5531.354,9.823,-599.347];
  const streets=[
    {id:"cape-lane",from:"cape-corner",to:"cape-east",width:7,points:[node,[5628.457,11.36,-565.259]]},
    {id:"cape-avenue",from:"cape-inland",to:"cape-corner",width:12.4,points:[[5521.257,17.813,-513.081],node]},
  ];
  const roads=streets.map(r=>({id:r.id,points:r.points,kind:"road",halfWidth:r.width/2+cityWalkWidth(r),blend:5,operation:"cut-fill"}));
  const corners=sidewalkCornerBeds(streets);
  assert.equal(corners.length,1);
  assert.deepEqual(sidewalkCornerBeds([...streets].reverse()),corners);
  const terrain=new Terrain(DEFAULTS,[...roads,...corners]).enableCache();
  for(const [x,z] of [[5524,-605],[5526,-605],[5524,-607],[5525,-609]])
    assert.ok(Math.abs(terrain.surface(x,z)-node[1])<.15);
  assert.equal(terrain.height(5512,-623),terrain.base(5512,-623));
});

test("street contact cells retain their exact triangles and the adjacent overview meets their edge",()=>{
  const tile={positions:[],normals:[],uvs:[],indices:[]},span=128,step=4,n=span/step+1;
  for(let z=0;z<=span;z+=step)for(let x=0;x<=span;x+=step){
    const y=19+Math.sin(x*.19)*Math.cos(z*.07)*1.6;
    tile.positions.push(x,y,z);tile.normals.push(0,1,0);tile.uvs.push(x/16,z/16);
  }
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const k=i+j*n;tile.indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
  }
  const inStreet=(x,z)=>x>=32&&x<64&&z>=32&&z<64;
  const actual=terrainOverview(tile,span,inStreet).mesh;
  function triangles(mesh){
    const result=[];
    for(let k=0;k<mesh.indices.length;k+=3){
      const tri=mesh.indices.slice(k,k+3).map(id=>mesh.positions.slice(id*3,id*3+3));
      if(inStreet(tri.reduce((a,p)=>a+p[0],0)/3,tri.reduce((a,p)=>a+p[2],0)/3))result.push(tri);
    }
    return result;
  }
  assert.deepEqual(triangles(actual),triangles(tile));
  // Both sides of the transition share each four-metre edge segment.
  for(let z=32;z<64;z+=4){
    let owners=0;
    for(let k=0;k<actual.indices.length;k+=3){
      const coords=actual.indices.slice(k,k+3).map(id=>actual.positions.slice(id*3,id*3+3));
      if(coords.some(p=>p[0]===32&&p[2]===z) && coords.some(p=>p[0]===32&&p[2]===z+4))owners++;
    }
    assert.equal(owners,2);
  }
  assert.ok(actual.indices.length<tile.indices.length/4);
});
test("aerial depth resolves painted lines and keeps nearby towers out of the near clip plane",()=>{
  const world={settings:{water:0},region:{sites:[{origin:[0,0,0],model:0,yaw:0}],models:[{width:32,depth:32,
    skyline:[{center:[0,100,0],size:[1,200,1]}]}]}};
  const tiles=Array.from({length:1024},()=>({positions:[0,5,0]}));
  const select=orbitDepth(world,tiles),near=select(1500,0,800,600,1.67);
  const depthBin=1500**2/(2**24*near);
  assert.ok(depthBin<.005);
  assert.ok(select(162,0,240,600,1.3,48,true)>3);
  assert.equal(select(162,4,130,2,1.3,48,true),.8);
  assert.equal(select(1500,4,130,2,1.67),.8);
  // Orbiting just above the sea with a wide street lens puts the screen corners closer to the water.
  const wideNear=select(1500,-20000,30,3000,2.22,67);
  assert.ok(wideNear<select(1500,-20000,30,3000,2.22,48));
  assert.ok(wideNear*Math.hypot(1,Math.tan(67*Math.PI/360)*Math.hypot(1,2.22))<30-6);
});

test("a road verge has no hidden shoulder triangles beneath the asphalt",()=>{
  const terrain={surface:()=>0,surfaceNormal:()=>[0,1,0],detailStep:()=>1};
  const mesh=ribbon([[0,0,0],[36,0,0]],10,terrain,.016,true,8);
  const areaBySide=[0,0];
  for(let k=0;k<mesh.indices.length;k+=3){
    const ids=mesh.indices.slice(k,k+3),x=ids.reduce((sum,id)=>sum+mesh.positions[id*3],0)/3;
    if(x<=0 || x>=36)continue;
    const z=ids.reduce((sum,id)=>sum+mesh.positions[id*3+2],0)/3;
    const [a,b,c]=ids.map(id=>[mesh.positions[id*3],mesh.positions[id*3+2]]);
    for(const vertex of [a,b,c])assert.ok(vertex[1]*Math.sign(z)>=4-1e-8 && vertex[1]*Math.sign(z)<=5+1e-8);
    areaBySide[Number(z>0)]+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
  }
  for(const area of areaBySide)assert.ok(Math.abs(area-36)<1e-6);
  for(const x of [.25,7.75,18,28.25,35.75]){
    for(const z of [-4.85,-4.5,-4.15,4.15,4.5,4.85])assert.equal(owners(mesh,x,z),1);
    for(const z of [-5.1,-3.9,0,3.9,5.1])assert.equal(owners(mesh,x,z),0);
  }
});

test("town asphalt, paint and terrain have one owner at native and overview resolution",()=>{
  const road=(id,from,to,ax,az,bx,bz)=>({id,from,to,width:8,points:[[ax,1,az],[bx,1,bz]]});
  const world={roads:[],buildings:[],parcels:[],parcelEdges:[],region:{
    roads:[road("town-west","w","c",12,64,64,64),road("town-east","c","e",64,64,116,64),
      road("town-north","c","n",64,64,64,110)],sites:[],models:[],walks:[],gardens:[],
    plazas:[[[22,62],[54,62],[54,80],[22,80]]],markings:[[[28,63],[34,63],[34,65],[28,65]]]}};
  const layout=streetLayout(world),t={surface:()=>1,surfaceNormal:()=>[0,1,0],detailStep:()=>4};
  const layers=prepareSurfaces(world,t,layout);
  const ground={positions:[],indices:[],uvs:[],normals:[],cuts:layout.cuts};
  for(let z=0;z<=128;z+=4)for(let x=0;x<=128;x+=4){
    ground.positions.push(x,1,z);ground.uvs.push(x/16,z/16);ground.normals.push(0,1,0);
    if(x<128 && z<128){const a=z/4*33+x/4;ground.indices.push(a,a+33,a+1,a+1,a+33,a+34);}
  }
  cutTerrain(ground,layout.cuts);
  const far=terrainOverview(ground,128,()=>true).mesh;
  for(const [x,z,expected] of [[30.1,63.68,"marks"],[30.1,63.7,"marks"],[30.1,63.72,"marks"],[62.3,64.6,"roads"],[40.2,62.3,"roads"]]){
    for(const layer of ["roads","marks","plazas","sidewalks"])
      assert.equal(owners(layers[layer],x,z),Number(layer===expected),layer);
    assert.equal(owners(ground,x,z),0);
    assert.equal(owners(far,x,z),0);
    assert.equal(owners(layers.streetBed,x,z),1);
  }
  for(const terrain of [ground,far])assert.equal(owners(terrain,44.2,74.7),1);
});

test("zebra bars sit above a continuous urban asphalt surface",()=>{
  const road=(id,from,to,ax,az,bx,bz)=>({id,from,to,width:8,markCentreLine:true,points:[[ax,1,az],[bx,1,bz]]});
  const region={civicBlocks:[],roads:[road("cape-west","w","c",12,64,64,64),
    road("cape-east","c","e",64,64,116,64),road("cape-north","c","n",64,64,64,112)],
    sites:[],models:[],walks:[],gardens:[],plazas:[],markings:[]};
  const world={roads:[],buildings:[],parcels:[],parcelEdges:[],region};
  const terrain={surface:()=>1,surfaceNormal:()=>[0,1,0],detailStep:()=>4};
  const layout=streetLayout(world,terrain),layers=prepareSurfaces(world,terrain,layout);
  const stripe=layout.city.markings[0];
  assert.ok(stripe);
  const [x,z]=stripe.reduce(([u,v],[a,b])=>[u+a/4,v+b/4],[0,0]);
  assert.equal(owners(layers.cityCrossings,x,z),1);
  assert.equal(owners(layers.roads,x,z),1);
  assert.ok(layers.cityCrossings.positions.every((y,i)=>i%3!==1||Math.abs(y-1.014)<1e-8));
});

test("signed and unsigned roads own the dry carriageway at both LODs, preserving bridge beds and tunnel roofs",()=>{
  const make=(id,from,to,points)=>({id,from,to,width:8,points:points.map(([x,z])=>[x,4,z])});
  const road=make("island-link-test","a","b",[[8,32],[27,29],[44,39],[60,39],[75,39],[91,39],[119,40]]);
  road.bridges=[[2,3]];road.tunnels=[[4,5]];
  const feeder=make("island-link-feeder","b","c",[[119,40],[118,58],[103,71]]);
  const unsigned=make("island-link-unsigned","d","e",[[10,80],[72,80]]);
  const wet=make("island-link-wet","a","w",[[8,32],[9,11],[40,8]]);
  const world={roads:[],buildings:[],parcels:[],parcelEdges:[],region:{
    roads:[road,feeder,unsigned,wet],regionalRoutes:[{roadIds:[road.id]}],
    sites:[],models:[],walks:[],gardens:[],plazas:[],markings:[],
  }};
  const t={surface:()=>4,waterLevel:(x,z)=>z<16?6:0,surfaceNormal:()=>[0,1,0],detailStep:()=>4};
  const layout=streetLayout(world,t),layers=prepareSurfaces(world,t,layout);
  const ground={positions:[],indices:[],uvs:[],normals:[],cuts:layout.cuts};
  for(let z=0;z<=128;z+=4)for(let x=0;x<=128;x+=4){
    ground.positions.push(x,4,z);ground.uvs.push(x/16,z/16);ground.normals.push(0,1,0);
    if(x<128&&z<128){const a=z/4*33+x/4;ground.indices.push(a,a+33,a+1,a+1,a+33,a+34);}
  }
  cutTerrain(ground,layout.cuts);
  const far=terrainOverview(ground,128,()=>true).mesh;
  for(const [x,z] of [[17.61,30.73],[33.17,32.31],[65.33,39.41],[109.1,39.91],[114.6,60.61]]){
    assert.equal(owners(layers.roads,x,z),1,"continuous asphalt");
    assert.equal(owners(layers.streetBed,x,z),1,"restore terrain when roads are hidden");
    for(const m of [ground,far])assert.equal(owners(m,x,z),0,"terrain below regional asphalt");
  }
  for(const [x,z,owner] of [[57.3,79.63,"roads"],[59.2,80.031,"marks"],[57.3,84.41,"shoulders"]]){
    for(const layer of ["roads","marks","shoulders"])
      assert.equal(owners(layers[layer],x,z),Number(layer===owner),layer);
    assert.equal(owners(layers.streetBed,x,z),1);
    for(const m of [ground,far])assert.equal(owners(m,x,z),0);
  }
  for(const [x,z] of [[51.1,39.35],[83.2,39.22],[57.3,85.17],[24.3,9.8],[35.1,21.7]]){
    assert.equal(owners(layers.streetBed,x,z),0);
    for(const m of [ground,far])assert.equal(owners(m,x,z),1,"untouched terrain");
  }
});

test("a tight regional bend limits its miter only at the last surveyed station",()=>{
  const road={id:"island-link-north",from:"a",to:"b",width:8.2,points:[
    [907.52,70,-2656],[896.64,70,-2656],[885.76,70,-2656],[874.88,70,-2656],[864,70,-2656],
    [873.14286,70,-2646.85714],[882.28571,70,-2637.71429],
  ]};
  const layout=streetLayout({region:{roads:[road],regionalRoutes:[{roadIds:[road.id]}]}},
    {surface:()=>70,waterLevel:()=>0});
  const owns=(x,z)=>layout.cuts.some(c=>c.planes.every(p=>p.nx*x+p.nz*z<=p.limit));
  for(const z of [-2652,-2660])assert.equal(owns(891,z),true);
  // The terrain cut also includes 90 cm of gravel on each side.
  for(const z of [-2651.7,-2660.3])assert.equal(owns(891,z),true);
  for(const z of [-2650.9,-2661.1])assert.equal(owns(891,z),false);
});

test("local road curves share their grade with the formation and keep the original bridge bearings",()=>{
  const source=[[0,4,0],[16,5,0],[31,5,10],[45,5,20],[58,5,30],[72,5,40],[86,5,50]];
  const r={id:"island-link-gardens",width:8,points:source,bridges:[[4,5]]};
  const work={id:r.id,kind:"road",points:source.slice(0,5)};
  refineLocalRoads({region:{roads:[r]},earthworks:[work],settings:{maxRoadGrade:.08}},{waterLevel:()=>0});
  assert.ok(r.points.length>source.length);
  const [lo,hi]=r.bridges[0];
  assert.deepEqual(r.points.slice(lo,hi+1),source.slice(4,6));
  assert.equal(r.points[0],source[0]);assert.equal(r.points.at(-1),source.at(-1));
  assert.deepEqual(r.points.slice(0,lo+1),work.points);
  assert.ok(r.maxGrade<=.08);
  const heading=(a,b)=>Math.atan2(b[2]-a[2],b[0]-a[0]);
  for(let i=1;i<lo-1;i++)assert.ok(Math.abs(heading(r.points[i],r.points[i+1])-heading(r.points[i-1],r.points[i]))<.20);
});
