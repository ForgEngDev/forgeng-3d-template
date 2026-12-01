import test from "node:test";
import assert from "node:assert/strict";
import {Terrain,WEST,NORTH,CHUNK_SIZE} from "../src/terrain.ts";
import {terrainContact} from "../src/terrainContact.ts";
import {terrainOverview,waterSurface} from "../src/geometry.ts";
import {DEFAULTS} from "../src/contracts.ts";

test("the tidal channel and its offshore end stay open across the rendered terrain at low water",()=>{
  for(const seed of [DEFAULTS.seed,"coast"]){
    const sea=-2;
    const terrain=new Terrain({...DEFAULTS,seed,water:sea}).enableCache();
    const path=terrain.landscape.channels[0];
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(terrain.landscape.coreCoastDistance(a.x,a.z)>125)continue;
      // Continue beyond the final cross-section: treating the endpoint as a
      // circular bank used to close an otherwise correctly submerged centreline.
      const reach=len+(i===path.length-1?4*b.width:0);
      for(let along=0;along<=reach;along+=4){
        const x=a.x+along*dx/len,z=a.z+along*dz/len,f=Math.min(1,along/len);
        const width=a.width+f*(b.width-a.width);
        const stage=Math.max(sea,a.level+f*(b.level-a.level));
        for(const side of [-.5,0,.5]){
          const h=terrain.surface(x-side*width*dz/len,z+side*width*dx/len);
          assert.ok(h<stage-.6,`blocked estuary on ${seed} at ${x}, ${z}`);
        }
        for(const side of [-1.9,1.9]){
          const px=x-side*width*dz/len,pz=z+side*width*dx/len;
          if(terrain.landscape.coreCoastDistance(px,pz)<-50)
            assert.ok(terrain.surface(px,pz)<sea,`offshore embankment on ${seed} at ${px}, ${pz}`);
        }
      }
    }
  }
});

test("springs stay narrow and winding and both exterior banks rise out of the stream at every terrain LOD",()=>{
  const terrain=new Terrain(DEFAULTS).enableCache(),channels=terrain.landscape.channels;
  const retain=terrainContact({roads:[],parcels:[]},channels);
  let dryBanks=0,risingFlanks=0,flanks=0;
  for(const path of channels){
    const spring=path[0];
    assert.ok(spring.width*2<4 && path.at(-1).width>spring.width*5);
    const water=waterSurface([],0,[path]),start=water.positions.length/3-3*path.length;
    const cap=[start,...Array.from({length:7},(_,i)=>start-7+i),start+2];
    for(let i=1;i<cap.length;i++){
      const a=cap[i-1]*3,b=cap[i]*3;
      for(const t of [0,.5,1]){
        const x=water.positions[a]+t*(water.positions[b]-water.positions[a]);
        const z=water.positions[a+2]+t*(water.positions[b+2]-water.positions[a+2]);
        assert.ok(terrain.surface(x,z)>spring.level,"the entire spring rim is buried in its uphill bank");
      }
    }
    // Sample the triangle under the source, including the actual distant mesh.
    const cx=Math.floor((spring.x-WEST)/CHUNK_SIZE),cz=Math.floor((spring.z-NORTH)/CHUNK_SIZE);
    const tile=terrain.chunk(cx,cz,false),draw=terrainOverview(tile,CHUNK_SIZE,retain)?.mesh??tile;
    let drawnHeight;
    for(let k=0;k<draw.indices.length;k+=3){
      const vertices=draw.indices.slice(k,k+3).map(id=>draw.positions.slice(id*3,id*3+3)),[a,b,c]=vertices;
      const bx=b[0]-a[0],bz=b[2]-a[2],dx=c[0]-a[0],dz=c[2]-a[2],area=bx*dz-bz*dx;
      if(!area)continue;
      const ox=spring.x-a[0],oz=spring.z-a[2],u=(ox*dz-oz*dx)/area,v=(bx*oz-bz*ox)/area;
      if(u>=0 && v>=0 && u+v<=1){drawnHeight=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);break;}
    }
    assert.ok(Math.abs(drawnHeight-terrain.surface(spring.x,spring.z))<.001);
    const reach=path.slice(0,16),end=reach.at(-1);
    const dx=end.x-spring.x,dz=end.z-spring.z,len=Math.hypot(dx,dz);
    const excursion=Math.max(...reach.map(p=>Math.abs(dx*(p.z-spring.z)-dz*(p.x-spring.x))/len));
    assert.ok(excursion>2*spring.width,"the headwater bends within its valley");
    for(let i=0;i<path.length-1;i++){
      const a=path[i],b=path[i+1];
      if(a.level<1)continue;
      const tangent=k=>{
        const before=path[Math.max(0,k-1)],after=path[Math.min(path.length-1,k+1)];
        const dx=after.x-before.x,dz=after.z-before.z,run=Math.hypot(dx,dz);
        return [-dz/run,dx/run];
      };
      const na=tangent(i),nb=tangent(i+1);
      for(const t of [0,.5]){
        const stage=a.level+t*(b.level-a.level),cx=a.x+t*(b.x-a.x),cz=a.z+t*(b.z-a.z);
        assert.ok(terrain.surface(cx,cz)<stage,`streambed crosses water at ${i}`);
        for(const side of [-1,1]){
          const extent=side*1.45;
          const x=cx+extent*((1-t)*a.width*na[0]+t*b.width*nb[0]);
          const z=cz+extent*((1-t)*a.width*na[1]+t*b.width*nb[1]);
          assert.ok(retain(x,z),"the terrain overview keeps the native channel triangles");
          // At confluences a tributary opens into the receiving watercourse.
          if(Number.isFinite(terrain.landscape.waterAt(x,z)))continue;
          assert.ok(terrain.surface(x,z)>stage,`open bank at ${i} (${x}, ${z})`);
          dryBanks++;
          if(t===0){
            // The ravine must rise beyond the lip too. A narrow dyke in
            // the air could satisfy contact at the waterline alone.
            const d=side*(a.width+18),fx=a.x+d*na[0],fz=a.z+d*na[1];
            if(!Number.isFinite(terrain.landscape.waterAt(fx,fz))){
              flanks++;if(terrain.surface(fx,fz)>stage-1)risingFlanks++;
            }
          }
        }
      }
    }
  }
  assert.ok(dryBanks>1500);
  assert.ok(risingFlanks/flanks>.98,"the watercourse stays on the floor of its valley");
});

