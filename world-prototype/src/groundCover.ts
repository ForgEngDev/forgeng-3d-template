import { terrainStep, WEST, NORTH, CHUNKS_PER_SIDE, CHUNK_SIZE, countrysideWeight } from "./terrain.ts";
import type { Terrain } from "./terrain.ts";
import type { V3, World } from "./contracts.ts";
import { clamp, fieldNoise, inside, mix, seedOf, smooth, transform } from "./math.ts";
import { isShrub, isTree, type Plant } from "./planting.ts";
import { fenceDistance } from "./fences.ts";
import { beachSand } from "./beachSand.ts";
import {lakeBeach} from "./lakeBasin.ts";

import { islandClimate, exposure, meadow, meadowOpening } from "./habitat.ts";

import {COVER_SIZE,GEO_SIZE,coverColumn,coverRow,coverX,coverZ} from "./materialAtlas.ts";
export {COVER_SIZE,GEO_SIZE} from "./materialAtlas.ts";
const ix=(x:number)=>coverColumn(x)-.5, jz=(z:number)=>coverRow(z)-.5;
const eastings=Float64Array.from({length:COVER_SIZE},(_,i)=>coverX(i+.5));
const northings=Float64Array.from({length:COVER_SIZE},(_,j)=>coverZ(j+.5));
export function groundCover(world: World, tiles:{data:{positions:ArrayLike<number>;normals:ArrayLike<number>}}[], plants: Plant[], terrain:Terrain) {
  const result = new Uint8Array(COVER_SIZE * COVER_SIZE * 4);
  const seed = seedOf(world.settings.seed, "ground");
  // Rasterize each footprint locally so woodland density does not multiply the cost of every texel.
  const bedding = new Uint8Array(COVER_SIZE * COVER_SIZE);
  for (const plant of plants) {
    if (!isTree(plant.kind) && !isShrub(plant.kind)) continue;
    const [cx,,cz] = plant.origin;
    const radius = isShrub(plant.kind) ? plant.scale * 0.85 + 0.6 : plant.scale * 0.70;
    const imin = Math.max(0, Math.ceil(ix(cx-radius)));
    const imax = Math.min(COVER_SIZE-1, Math.floor(ix(cx+radius)));
    const jmin = Math.max(0, Math.ceil(jz(cz-radius)));
    const jmax = Math.min(COVER_SIZE-1, Math.floor(jz(cz+radius)));
    for (let j=jmin; j<=jmax; j++) for (let i=imin; i<=imax; i++) {
      const d = Math.hypot(eastings[i]-cx,northings[j]-cz)/radius;
      const k = j*COVER_SIZE+i;
      const crown=1-smooth(d);
      bedding[k]+=Math.round((255-bedding[k])*crown);
    }
  }
  // Detached stones share a continuous gravel apron at the foot of their source.
  const scree=new Uint8Array(COVER_SIZE*COVER_SIZE);
  const reaches=new Set<V3>();
  for(const rock of world.region?.rocks ?? []){
    if(!rock.source)continue;
    const [cx,,cz]=rock.origin, radius=1.8+rock.length*1.65;
    if(!reaches.has(rock.source)){
      reaches.add(rock.source);
      const dx=cx-rock.source[0],dz=cz-rock.source[2], run=Math.hypot(dx,dz);
      if(run>1){
        // A tapered chute widens into a cone of debris beyond the cliff foot.
        for(let j=Math.max(0,Math.floor(jz(Math.min(cz,rock.source[2])-14)));j<=Math.min(COVER_SIZE-1,jz(Math.max(cz,rock.source[2])+14));j++)
        for(let i=Math.max(0,Math.floor(ix(Math.min(cx,rock.source[0])-14)));i<=Math.min(COVER_SIZE-1,ix(Math.max(cx,rock.source[0])+14));i++){
          const px=eastings[i]-rock.source[0],pz=northings[j]-rock.source[2];
          const along=(px*dx+pz*dz)/run;
          if(along<0 || along>run+9)continue;
          const across=Math.abs(px*dz-pz*dx)/run;
          const width=1.1+5*smooth(along/run)+1.8*fieldNoise(px/4,pz/4,seed);
          const apron=.91*smooth(along/(run*.65))*(1-smooth((along-run)/9))*(1-smooth(across/Math.max(width,.5)));
          const k=j*COVER_SIZE+i;
          scree[k]=Math.max(scree[k],Math.round(255*apron));
        }
      }
    }
    for(let j=Math.max(0,Math.ceil(jz(cz-radius)));j<=Math.min(COVER_SIZE-1,jz(cz+radius));j++)
      for(let i=Math.max(0,Math.ceil(ix(cx-radius)));i<=Math.min(COVER_SIZE-1,ix(cx+radius));i++){
        const dist=Math.hypot(eastings[i]-cx,northings[j]-cz);
        const k=j*COVER_SIZE+i;
        scree[k]=Math.max(scree[k],Math.round(210*(1-smooth(dist/radius))));
      }
  }
  const yards = world.parcels.filter(p => p.validation.accepted);
  const contacts=new Uint8Array(COVER_SIZE*COVER_SIZE);
  function groundEdge(a:[number,number],b:[number,number],radius:number,weight:number){
    const xmin=Math.max(0,Math.ceil(ix(Math.min(a[0],b[0])-radius)));
    const xmax=Math.min(COVER_SIZE-1,Math.floor(ix(Math.max(a[0],b[0])+radius)));
    const zmin=Math.max(0,Math.ceil(jz(Math.min(a[1],b[1])-radius)));
    const zmax=Math.min(COVER_SIZE-1,Math.floor(jz(Math.max(a[1],b[1])+radius)));
    for(let j=zmin;j<=zmax;j++)for(let i=xmin;i<=xmax;i++){
      const k=j*COVER_SIZE+i;
      const d=fenceDistance(eastings[i],northings[j],a,b);
      contacts[k]=Math.max(contacts[k],Math.round(255*weight*(1-smooth(clamp(d/radius,0,1)))));
    }
  }
  for(const f of world.fences) groundEdge(f.start,f.end,1.35,0.36);
  for(const b of world.buildings) b.footprint.forEach((p,i)=>groundEdge(p,b.footprint[(i+1)%b.footprint.length],2.3,0.65));
  for(const park of yards.filter(p=>p.use==="green")) for(const z of [-5,5]){
    const a=transform([-1,0,z],park.coordinates.origin,park.coordinates.yaw);
    const b=transform([1,0,z],park.coordinates.origin,park.coordinates.yaw);
    groundEdge([a[0],a[2]],[b[0],b[2]],1.5,0.72);
  }
  const verges=new Uint8Array(COVER_SIZE*COVER_SIZE);
  for(const road of [...world.roads,...world.region?.roads ?? []]) {
    for(let n=1;n<road.points.length;n++) {
      const [x,y,z]=road.points[n-1], [bx,by,bz]=road.points[n], r=road.width/2+0.8;
      if(road.tunnels?.some(([a,b])=>n>a && n<=b) &&
        terrain.height(x,z)-y>10 && terrain.height(bx,bz)-by>10)continue;
      for(let j=Math.max(0,Math.ceil(jz(Math.min(z,bz)-r)));j<=Math.min(COVER_SIZE-1,jz(Math.max(z,bz)+r));j++)
        for(let i=Math.max(0,Math.ceil(ix(Math.min(x,bx)-r)));i<=Math.min(COVER_SIZE-1,ix(Math.max(x,bx)+r));i++)
          if(fenceDistance(eastings[i],northings[j],[x,z],[bx,bz])<r) verges[j*COVER_SIZE+i]=1;
    }
  }
  const riverLevel=terrain.landscape.waterAt;
  for (let j=0; j<COVER_SIZE; j++) for (let i=0;i<COVER_SIZE;i++) {
    const x=eastings[i],z=northings[j],gx=x-WEST,gz=z-NORTH;
    const tile=tiles[Math.floor(gz / CHUNK_SIZE) * CHUNKS_PER_SIDE + Math.floor(gx / CHUNK_SIZE)].data;
    const sx=terrainStep(x), sz=terrainStep(z);
    const stride=CHUNK_SIZE/sx+1, col=(gx%CHUNK_SIZE)/sx, row=(gz%CHUNK_SIZE)/sz;
    const vertex=(Math.floor(row)*stride+Math.floor(col))*3;
    const uCell=col%1, vCell=row%1;
    const sample=(values:ArrayLike<number>,channel:number)=>{
      const a=vertex+channel,b=a+3,c=a+stride*3,d=c+3;
      return (1-vCell)*((1-uCell)*values[a]+uCell*values[b])+vCell*((1-uCell)*values[c]+uCell*values[d]);
    };
    const elevation=sample(tile.positions,1),height=elevation-world.settings.water;
    const nx=sample(tile.normals,0),nz=sample(tile.normals,2);
    const slope=Math.hypot(nx,nz)/sample(tile.normals,1);
    const warp=fieldNoise(x/90,z/90,seed+2)*12;
    const u=0.8*x+0.6*z, v=0.8*z-0.6*x;
    const fine=fieldNoise(u/5.3,v/5.3,seed);
    const broad=fieldNoise((u+warp)/29,(v-warp)/29,seed+1);
    const garden=Math.abs(x)<160 && Math.abs(z)<160 && yards.some(p=>inside([x,z],p.boundary));
    const verge=verges[j*COVER_SIZE+i];
    const lake=garden||verge?undefined:lakeBeach(terrain,x,z);
    const marine=garden||verge?0:beachSand(terrain,x,z,elevation,slope);
    const sand=Math.max(marine,lake?.sand??0);
    const outcropSlope=0.20+countrysideWeight(x,z)*(0.16+0.065*broad);
    let rock=smooth((slope+0.035*fine+0.06*broad-outcropSlope)/0.27)*(garden?0.12:1);
    let colluvium=0;
    if(height>60){
      // Converging normals mark a hollow where weathered material collects.
      // Use the existing mesh corners so the material follows the actual bank.
      const n=tile.normals, east=vertex+3, south=vertex+stride*3, diagonal=south+3;
      const curvature=mix(n[east]-n[vertex],n[diagonal]-n[south],vCell)/sx
        +mix(n[south+2]-n[vertex+2],n[diagonal+2]-n[east+2],uCell)/sz;
      colluvium=smooth((height-60)/55)*smooth((-curvature+.004)/.029)
        *(1-smooth((slope-.52)/.56));
      rock*=1-.61*colluvium;
      // One sheltered slope can carry turf from the forest up to the saddle.
      // Aspect and large patches break the uniform elevation/slope bands.
      const shelter=smooth((.34+.56*nz-.34*nx+warp*.043+broad*.19)/.80);
      rock*=1-.82*shelter*smooth((height-60)/54)*(1-smooth((slope-.46)/.47));
    }
    const wet=terrain.landscape.wetAt(x,z), bar=terrain.landscape.barAt(x,z);
    const open=exposure(height,nx,nz,broad,wet);
    const grassland=Math.max(meadowOpening(world.region?.meadow,x,z),meadow(height,slope,open,broad,wet));
    const litter=bedding[j*COVER_SIZE+i]/255;
    const contact=contacts[j*COVER_SIZE+i]/255;
    const earth=clamp((garden ? 0.08:0.13)+fine*0.10+broad*(garden?0.08:0.19)+0.88*litter+.32*wet-.17*grassland+0.32*contact+.55*colluvium+(verge?0.30:0),0,1);
    const index=(j*COVER_SIZE+i)*4;
    const shoreHeight=elevation-riverLevel(x,z);
    const gravel=1-smooth((shoreHeight-.35)/2.4);
    const debris=verge?0:Math.max(scree[j*COVER_SIZE+i]/255,.72*gravel,.94*bar);
    const cover=clamp(0.5+.22*grassland-.17*wet+0.30*broad+0.13*fine-0.30*litter-0.48*contact,0,1);
    // On the beach, alpha records how far the sand lies above the regular wash.
    const drySand=lake&&lake.sand>marine?smooth((lake.height+.09)/.86):smooth((height-.04+.16*broad+.06*fine)/1.4);
    result[index]=Math.round(255*sand);
    result[index+1]=Math.round(255*Math.max(rock,debris));
    result[index+2]=Math.round(255*Math.max(earth,debris*.69));
    result[index+3]=Math.round(255*mix(cover,drySand,sand));
  }
  return result;
}

// Top half: grade, hardness, aridity, tropical climate. Bottom half: signed
// elevation in two bytes, mobile talus and wet bank. All fields are sampled
// in metres from the same cell centres on the final graded landscape.
export const GEO_BASE=-1024,GEO_RANGE=4096;
export function geologyMap(terrain:Terrain) {
  const cells=GEO_SIZE*GEO_SIZE,scale=COVER_SIZE/GEO_SIZE;
  const xs=Float64Array.from({length:GEO_SIZE},(_,i)=>coverX((i+.5)*scale));
  const zs=Float64Array.from({length:GEO_SIZE},(_,j)=>coverZ((j+.5)*scale));
  const data=new Uint8Array(cells*8),heights=new Float32Array(cells);
  const land=terrain.landscape;
  for(let j=0;j<GEO_SIZE;j++)for(let i=0;i<GEO_SIZE;i++){
    const x=xs[i],z=zs[j],k=j*GEO_SIZE+i;
    const h=heights[k]=terrain.height(x,z),wet=land.wetAt(x,z);
    const climate=islandClimate(x,z,h,wet,terrain.seed);
    data[k*4+1]=Math.round(land.rockStrengthAt(x,z)*255);
    data[k*4+2]=Math.round(climate.dry*255);data[k*4+3]=Math.round(climate.tropical*255);
    const q=Math.round(65535*clamp((h-GEO_BASE)/GEO_RANGE,0,1));
    const layer=(cells+k)*4;
    data[layer]=q>>>8;data[layer+1]=q&255;
    data[layer+2]=Math.round(255*land.talusAt(x,z));
    const stage=Math.max(terrain.settings.water,land.waterAt(x,z));
    data[layer+3]=Math.round(255*(1-smooth((h-stage-.12)/1.8))*Math.max(wet,1-smooth((h-terrain.settings.water)/1.8)));
  }
  // Reuse the sampled relief for slope, avoiding four additional full terrain
  // and earthwork queries per geology texel.
  for(let j=0;j<GEO_SIZE;j++)for(let i=0;i<GEO_SIZE;i++){
    const k=j*GEO_SIZE+i,l=Math.max(0,i-1),r=Math.min(GEO_SIZE-1,i+1),n=Math.max(0,j-1),s=Math.min(GEO_SIZE-1,j+1);
    const dx=(heights[j*GEO_SIZE+r]-heights[j*GEO_SIZE+l])/(xs[r]-xs[l]);
    const dz=(heights[s*GEO_SIZE+i]-heights[n*GEO_SIZE+i])/(zs[s]-zs[n]);
    data[k*4]=Math.round(255*clamp(Math.hypot(dx,dz),0,1));
  }
  return data;
}
