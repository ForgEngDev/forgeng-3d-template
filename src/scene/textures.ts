import type {Scene,StandardMesh} from 'forgeng';
import type {BuildingPart} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';
import {TEXTURE_CATALOG} from './textureCatalog.ts';
import {acquireMineralFacadeMaps} from './proceduralFacade.ts';

export type TextureRole='facade'|'floor'|'roof';
export type SurfaceRole=TextureRole|'timber'|'interior'|'terrace'|'joinery'|'wetFloor'|'utilityFloor';
export const MINERAL_FACADE='mineral-render';
export const ROOF_TIMBER='vlznbajfw';
export const TERRACE_TILES='umekaebfw';
export const WET_TILES='umekaebfw';
export const UTILITY_FLOOR='wckscdz';
export type TextureSelection=Record<TextureRole,string>;
export const DEFAULT_TEXTURES:TextureSelection={facade:MINERAL_FACADE,floor:'thxkdinl',roof:'ucsmdjiew'};
export const materialBaseUrl=(base:string,pageUrl:string,id:string)=>new URL(base+'materials/'+id+'/',pageUrl).href;
export function textureRole(p:BuildingPart,exterior:ReadonlySet<string>):SurfaceRole|undefined {
 if(p.kind==='frame'&&p.openingId)return 'joinery';
 if(p.kind==='roofing')return p.roofFinish?undefined:'roof';
 if(p.kind==='floor'&&!['terrace','yard','roof','foundation'].includes(p.group??''))return 'floor';
 if(p.kind==='wall'&&((p.wallId&&exterior.has(p.wallId))||/^oval:.*:outer/.test(p.id)||p.id.includes('side-cap-')||p.id.startsWith('low-roof:gable')))return 'facade';
}
export function exteriorWalls(model:SiteModel){return new Set(model.walls.filter(w=>w.exterior).map(w=>w.id));}
type Loaded={view:GPUTextureView;sampler:GPUSampler};
interface TextureEngine {textureManager:{load(url:string,options:{srgb:boolean;generateMipmaps:boolean}):Promise<Loaded>}}
interface TextureMaterial {
 setAlbedoTexture(v:GPUTextureView|null):void;setNormalTexture(v:GPUTextureView|null):void;
 setMetallicRoughnessTexture(v:GPUTextureView|null):void;setAOTexture(v:GPUTextureView|null):void;
 setTextureSampler(v:GPUSampler):void;setUvTransform(scale:number[]):void;
 setNormalStrength(v:number):void;setAOIntensity(v:number):void;setRoughness(v:number):void;setMetallic(v:number):void;
 setHeightTexture(v:GPUTextureView|null):void;setHeightScale(v:number):void;setParallaxSettings(mode:number,min:number,max:number,refine:number):void;
}
type LoadedSet={id:string;maps:Loaded[];metres:readonly number[];heightMetres:number;reduceRepeat:boolean;masonryAtlas:boolean;stochasticStone:boolean;roofAtlas:boolean;roofStagger:boolean};
/** Pinned ForgeNG 3.4.2 public runtime APIs omitted from its declaration file. */
type TextureLayout = 'elements' | 'continuous';
type CatalogEntry = (typeof TEXTURE_CATALOG)[number];

export function buildingMapFiles(item: CatalogEntry, layout: TextureLayout) {
 const elements = layout === 'elements';
 const prefix = elements && item.roofAtlas ? 'roof-' : elements && item.masonryAtlas ? 'brick-' : '';
 const albedo = !prefix && item.reduceRepeat ? 'color-even' : prefix + 'color';
 const channels = [albedo, prefix + 'normal', prefix + 'orm'];
 if (elements) channels.push(prefix + 'height');
 return channels;
}

export class BuildingTextures {
 private readonly layout: TextureLayout;
 constructor(layout: TextureLayout = 'elements') { this.layout = layout; }
 selection:TextureSelection={...DEFAULT_TEXTURES};
 floorAutomatic=true;
 relief=1;
 private loaded=new Map<string,LoadedSet>();private pending=new Map<string,Promise<LoadedSet>>();
 private applied=new WeakMap<StandardMesh,string>();private scene?:Scene;
 private revision=0;
 initialize(scene:Scene){this.scene=scene;
  const query=new URLSearchParams(typeof location==='undefined'?'':location.search);
  this.floorAutomatic=!query.has('texture-floor');
  for(const role of ['facade','floor','roof'] as const){const id=query.get('texture-'+role);if(id!==null&&(id===''||(role==='facade'&&id===MINERAL_FACADE)||TEXTURE_CATALOG.some(m=>m.id===id&&(m.roles as readonly string[]).includes(role))))this.selection[role]=id;}
 }
 private load(id:string):Promise<LoadedSet> {
  if(this.loaded.has(id))return Promise.resolve(this.loaded.get(id)!);
  if(this.pending.has(id))return this.pending.get(id)!;
  if(id===MINERAL_FACADE&&this.scene){
   const engine=this.scene.getEngine() as unknown as {getDevice?:()=>GPUDevice};
   const device=engine.getDevice?.();
   const proc=device?acquireMineralFacadeMaps(device):{maps:[{view:null as unknown as GPUTextureView,sampler:null as unknown as GPUSampler},{view:null as unknown as GPUTextureView,sampler:null as unknown as GPUSampler},{view:null as unknown as GPUTextureView,sampler:null as unknown as GPUSampler}],metres:[2.2,2.2] as const};
   const result:LoadedSet={id,maps:proc.maps,metres:proc.metres,heightMetres:0,reduceRepeat:false,masonryAtlas:false,stochasticStone:false,roofAtlas:false,roofStagger:false};
   this.loaded.set(id,result);return Promise.resolve(result);
  }
  const item=TEXTURE_CATALOG.find(m=>m.id===id);if(!item||!this.scene)return Promise.reject(new Error('Nepoznat materijal'));
  const manager=(this.scene.getEngine() as unknown as TextureEngine).textureManager;
  // ForgeNG's asset resolver treats a leading slash as an asset-relative path.
  // Supply a fully qualified URL so release/current routing cannot rebase it.
  const base=materialBaseUrl(import.meta.env?.BASE_URL??'/',typeof location==='undefined'?'http://localhost/':location.href,id);
  const elements=this.layout==='elements';
  const roofAtlas=elements && item.roofAtlas, masonryAtlas=elements && item.masonryAtlas;
  // In an island-wide shot a pixel spans multiple bricks. The continuous
  // photograph has real mortar and neighbouring bricks in every filtered mip.
  const useKtx2=Boolean((manager as {__obalaKtx2Ready?:boolean}).__obalaKtx2Ready);
  const loadChannel=(map:string,srgb:boolean)=>{
   if(!useKtx2)return manager.load(base+map+'.webp',{srgb,generateMipmaps:true});
   return manager.load(base+map+'.ktx2',{srgb,generateMipmaps:true}).catch(()=>
    manager.load(base+map+'.webp',{srgb,generateMipmaps:true}));
  };
  const promise=Promise.all(buildingMapFiles(item,this.layout).map((map,i)=>loadChannel(map,i===0))).then(maps=>{
   const result={id,maps,metres:roofAtlas?item.roofPitch:masonryAtlas?item.atlasPitch:item.metres,
    heightMetres:elements?item.heightMetres:0,reduceRepeat:elements&&item.reduceRepeat,masonryAtlas,
    stochasticStone:elements&&item.stochasticStone,roofAtlas,roofStagger:item.roofStagger};this.loaded.set(id,result);this.pending.delete(id);return result;
  }).catch(error=>{this.pending.delete(id);throw error;});
  this.pending.set(id,promise);return promise;
 }
 async prepare(selection:TextureSelection,isCurrent:()=>boolean=()=>true):Promise<boolean>{
  const revision=++this.revision;
  for(const role of ['facade','floor','roof'] as const){const id=selection[role];if(id&&!(role==='facade'&&id===MINERAL_FACADE)&&!TEXTURE_CATALOG.some(m=>m.id===id&&(m.roles as readonly string[]).includes(role)))throw new Error('Materijal ne odgovara površini');}
  await Promise.all([...new Set(Object.values(selection).filter(Boolean))].map(id=>this.load(id)));
  if(revision!==this.revision||!isCurrent())return false;
  this.selection={...selection};return true;
 }
 async prepareTimber(){await this.load(ROOF_TIMBER);}
 async prepareFamily(family:string,isCurrent:()=>boolean=()=>true){
  if(!this.floorAutomatic)return;
  const floor=family==='supertall'?'uismeddl':DEFAULT_TEXTURES.floor;
  if(this.selection.floor!==floor)await this.prepare({...this.selection,floor},isCurrent);
 }
 async prepareTerrace(){await this.load(TERRACE_TILES);}
 async prepareInterior(){await Promise.all([this.load(WET_TILES),this.load(UTILITY_FLOOR)]);}
 private assetId(role:Exclude<SurfaceRole,'interior'>){return role==='timber'||role==='joinery'?ROOF_TIMBER:role==='terrace'?TERRACE_TILES:role==='wetFloor'?WET_TILES:role==='utilityFloor'?UTILITY_FLOOR:this.selection[role];}
 active(role?:SurfaceRole){return !!role&&role!=='interior'&&!!this.loaded.get(this.assetId(role));}
 isTinted(role?:SurfaceRole){return role==='facade'&&this.selection.facade===MINERAL_FACADE;}
 apply(mesh:StandardMesh,role?:SurfaceRole,enabled=true,metricUvs=false){
  const asset=enabled&&role&&role!=='interior'?this.loaded.get(this.assetId(role)):undefined,key=asset?asset.id+':'+role+':'+metricUvs:'';
  const material=mesh.getMaterial() as TextureMaterial;
  if(asset){material.setRoughness(1);material.setMetallic(0);}
  const relief=Number.isFinite(this.relief)?Math.max(0,Math.min(1.5,this.relief)):1;
  material.setNormalStrength(asset?relief:1);
  material.setHeightScale(asset&&role!=='joinery'?Math.min(role==='terrace'||role==='wetFloor'?.003:.07,asset.heightMetres*.75)*relief:0);
  material.setParallaxSettings(asset&&role!=='joinery'&&asset.heightMetres>.002&&relief>0?1:0,12,40,4);
  if(this.applied.get(mesh)===key)return;
  this.applied.set(mesh,key);
  material.setAlbedoTexture(asset?.maps[0].view??null);material.setNormalTexture(asset?.maps[1].view??null);
  material.setMetallicRoughnessTexture(asset?.maps[2].view??null);material.setAOTexture(asset?.maps[2].view??null);
  material.setHeightTexture(asset?.maps[3]?.view??null);
  // Shared world projection: 2 standard, 3 roof pitch, 4 conditioned masonry, 5 individual element atlas, 6 stochastic irregular stone.
  (mesh as unknown as {setSurfaceMode(v:number):void}).setSurfaceMode(asset && !metricUvs?(role==='joinery'?0:role==='timber'?8:role==='roof'?(asset.roofAtlas?(asset.roofStagger?9:7):3):asset.stochasticStone?6:asset.masonryAtlas?5:asset.reduceRepeat?4:2):0);
  // Elevation meshes carry local metre coordinates along the wall. This keeps
  // brick courses their true length on oblique streets and round corners.
  const unit=metricUvs?1:.55;
  material.setUvTransform(asset&&role!=='joinery'?[1/(unit*asset.metres[0]),1/(unit*asset.metres[1])]:[1,1]);
  material.setAOIntensity(asset?.35:1);
  if(asset)material.setTextureSampler(asset.maps[0].sampler);
  // Raw materials do not notify StandardMesh when texture views change.
  (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
 }
}
