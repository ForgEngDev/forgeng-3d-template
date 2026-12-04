import test from "node:test";
import assert from "node:assert/strict";
import {obalaPlantTier} from "../src/treesAdapter.ts";
import {groundSeasonTint,seasonNativeSurface} from "../src/vegetationSeason.ts";

const triangle={positions:new Float32Array([0,5,0,1,6,0,0,6,1]),indices:new Uint32Array([0,1,2]),colors:new Float32Array(12).fill(1)};
const legacy={getBotanicalAsset:()=>({obalaScale:10,obalaMaterials:{bark:"bark",foliage:"canopy"},bark:triangle,foliage:triangle,blossom:null})};
test("the published legacy API still supports seasonal foliage in Obala",()=>{
  const summer=obalaPlantTier(legacy,"hornbeam","middle","summer");
  const autumn=obalaPlantTier(legacy,"hornbeam","middle","autumn");
  const winter=obalaPlantTier(legacy,"hornbeam","middle","winter");
  assert.deepEqual(autumn[0].mesh.positions,summer[0].mesh.positions);
  assert.notDeepEqual(autumn[1].mesh.colors,summer[1].mesh.colors);
  assert.deepEqual(winter.map(surface=>surface.texture),["trees-bark"]);
  assert.ok(obalaPlantTier(legacy,"fir","near","winter").some(surface=>surface.texture==="trees-foliage"));
});

test("the adapter passes the chosen season and recognizes the restored flowering cherry",()=>{
  const api={OBALA_SEASONAL_GEOMETRY:true,getBotanicalAsset(kind,seed,options){
    assert.equal(kind,"blossoming_cherry");
    assert.deepEqual(options,{lod:"forest",season:"spring"});
    return {obalaScale:10,bark:triangle,foliage:triangle,blossom:triangle};
  }};
  const cherry=obalaPlantTier(api,"cherry","middle","spring");
  assert.deepEqual(cherry.map(surface=>surface.texture),["trees-bark","trees-foliage","trees-blossom"]);
  assert.equal(cherry.at(-1).treesFinish,undefined);
});

test("distant trees stay visible through winter and flower selectively",()=>{
  const proxy={kind:"cherry",far:true,texture:"crown",mesh:triangle,color:"#ffffff"};
  const winter=seasonNativeSurface(proxy,"winter")[0];
  const spring=seasonNativeSurface(proxy,"spring")[0];
  assert.equal(winter.texture,undefined);
  assert.equal(winter.mesh.indices.length/3,10);
  assert.ok(spring.mesh.indices.length>winter.mesh.indices.length);
  assert.equal(seasonNativeSurface({...proxy,kind:"fir"},"winter")[0].mesh,triangle);
  assert.notDeepEqual(groundSeasonTint("winter"),groundSeasonTint("summer"));
});
