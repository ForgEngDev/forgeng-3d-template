import {englishLabel} from "./uiEnglish";
import {TEXTURE_CATALOG} from './textureCatalog.ts';
import {MINERAL_FACADE,type TextureRole,type TextureSelection} from './textures.ts';
import type {Scene,SceneCamera} from 'forgeng';
import type {Building} from './building.ts';
import type {OrbitCamera} from './camera.ts';
import type {Controller} from './controller.ts';
import {CollisionWorld,Walker,spawnPoint,matrixSolid,partSolids,type Solid} from './physics.ts';
import {LiftController,prepareLifts,liftCoordinates,liftDoorObstructed} from './lifts.ts';
import {leafMatrix} from './joineryData.ts';
import {DEFAULT_GROUPS} from './houseData.ts';
import {DEFAULT_LAYERS,isPartVisible,type Vec3} from './buildingData.ts';
import {PartRenderer} from './partRenderer.ts';
import {cityBlocks,visibleCity,proxyParts,type CityBlock} from './lod.ts';
import {exportGLB,exportRecipe,saveDownload} from './exporter.ts';
import type {Finish,JoineryMaterial} from './materials.ts';
import {nearbyRoomSwitch} from './roomLighting.ts';
import {interiorLampPlan} from './interiorData.ts';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const levelName=(n:number)=>n<0?'Basement '+(-n):n===0?'Ground floor':'Floor '+n;
export class GameRuntime {
 lifts=new LiftController([]);walker=new Walker(new CollisionWorld());walking=false;yaw=Math.PI/2;pitch=0;
 private liftRenderer=new PartRenderer();private cityRenderer=new PartRenderer();private blocks:CityBlock[]=[];private city=false;
 private savedView:{groups:Building['groups'];layers:Building['layers'];mode:Building['mode'];selectedLevel:number|null;separation:number;soilSection:boolean;joineryEnabled:boolean;glassEnabled:boolean}|null=null;
 private model:Building['model']|null=null;private cleanup=new AbortController();private keys=new Set<string>();private tick=0;private lastCity='';private dirty=true;
 private unsubscribeRoomLights=()=>{};
 private lastLiftKey='';private liftModel:Building['model']|null=null;
 constructor(private scene:Scene,private building:Building,private orbit:OrbitCamera,private controls:Controller,private camera:SceneCamera){}
 async build(){await this.liftRenderer.build(this.scene,6000,['cube']);await this.cityRenderer.build(this.scene,12000);this.bind();}
 private bind(){const signal=this.cleanup.signal,listen=(id:string,event:string,fn:(e:any)=>void)=>el(id).addEventListener(event,fn,{signal});
  listen('walk-toggle','click',()=>this.walking?this.stop():this.start());listen('walk-reset','click',()=>this.start());
  listen('finish','change',()=>{this.building.finish=el<HTMLSelectElement>('finish').value as Finish;this.building.refresh();this.dirty=true;});
  const lightingQuery=new URLSearchParams(location.search);
  this.building.night=lightingQuery.get('night')==='1';
  this.building.setAllLights(lightingQuery.has('lights')?lightingQuery.get('lights')==='1':this.building.night);
  const syncLighting=()=>{
   el('day-night-toggle').setAttribute('aria-checked',String(this.building.night));
   el('time-label').textContent=this.building.night?'Night':'Day';
   el('viewport').classList.toggle('is-night',this.building.night);
   el<HTMLInputElement>('interior-lights').checked=this.building.interiorLights;
   const rooms=this.building.roomLights,total=rooms.count;
   el<HTMLInputElement>('interior-lights').indeterminate=rooms.onCount!==(this.building.interiorLights?total:0);
   el('lighting-status').textContent=(this.building.night?'Night · sunlight is off. ':'Day · sunlight. ')+`Rooms: ${rooms.onCount}/${total} on · grounds: ${this.building.interiorLights?'on':'off'}.`+(total>115?' In large buildings, detailed lighting follows the selected floor and walkthrough.':'');
   const url=new URL(location.href);url.searchParams.set('night',this.building.night?'1':'0');url.searchParams.set('lights',this.building.interiorLights?'1':'0');history.replaceState(null,'',url);
  };
  syncLighting();
  this.unsubscribeRoomLights=this.building.roomLights.subscribe(syncLighting);
  listen('day-night-toggle','click',()=>{this.building.night=!this.building.night;this.building.setAllLights(this.building.night);syncLighting();});
  listen('interior-lights','change',()=>{this.building.setAllLights(el<HTMLInputElement>('interior-lights').checked);syncLighting();});
  const joinerySelect=el<HTMLSelectElement>('joinery-material'),requestedJoinery=new URLSearchParams(location.search).get('joinery-material');
  if(requestedJoinery==='wood'||requestedJoinery==='plastic')this.building.joineryMaterial=requestedJoinery;
  joinerySelect.value=this.building.joineryMaterial;this.building.refresh();
  listen('joinery-material','change',()=>{this.building.joineryMaterial=joinerySelect.value as JoineryMaterial;this.building.refresh();this.dirty=true;const url=new URL(location.href);url.searchParams.set('joinery-material',this.building.joineryMaterial);history.replaceState(null,'',url);});
  const roles:TextureRole[]=['facade','floor','roof'];let textureRevision=0;
  const textureNames:Record<string,string>={ucsmdjiew:'Red rounded roof tiles',vfgjddcew:'Dark Japanese roof tiles',tk4gcgldy:'Aged olive roof tiles',tlolfgwfw:'Black roof tiles',uekndggo:'Terracotta roof tiles',uekoaezo:'Grey roof tiles'};
  const textureStatus=el('texture-status');
  const updateStatus=()=>{if(roles.some(r=>this.building.textures.selection[r]&&!this.building.textures.active(r))){textureStatus.textContent='Textures failed to load. Select a material to retry.';return;}textureStatus.textContent=this.building.finish==='construction'?'Textures are hidden in the structural view.':'Materials applied · selections update immediately.';};
  for(const role of roles){
   const select=el<HTMLSelectElement>('texture-'+role);
   select.replaceChildren(new Option('No texture', ''),...(role==='facade'?[new Option('Mineral plaster (Obala)', MINERAL_FACADE)]:[]),...TEXTURE_CATALOG.filter(m=>(m.roles as readonly string[]).includes(role)).map(m=>new Option(textureNames[m.id]??m.name,m.id)));
   select.value=this.building.textures.selection[role];
   listen('texture-'+role,'change',async()=>{
    if(role==='floor')this.building.textures.floorAutomatic=false;
    const revision=++textureRevision,selection=Object.fromEntries(roles.map(r=>[r,el<HTMLSelectElement>('texture-'+r).value])) as TextureSelection;
    textureStatus.textContent='Loading selected materials…';
    try{if(!await this.building.textures.prepare(selection,()=>revision===textureRevision))return;
     this.building.refresh();this.dirty=true;updateStatus();const url=new URL(location.href);for(const r of roles)url.searchParams.set("texture-"+r,selection[r]);history.replaceState(null,"",url);
    }catch(error){if(revision!==textureRevision)return;for(const r of roles)el<HTMLSelectElement>('texture-'+r).value=this.building.textures.selection[r];textureStatus.textContent='Material failed to load. The previous selection is preserved; please retry.';console.error(error);}
   });
  }
  updateStatus();listen('finish','change',updateStatus);
  listen('material-relief','input',()=>{
   const value=Number(el<HTMLInputElement>('material-relief').value);
   this.building.textures.relief=value/100;el('material-relief-value').textContent=value+'%';this.building.refresh();this.dirty=true;
  });
  listen('daylight-exposure','input',()=>{
   const value=Number(el<HTMLInputElement>('daylight-exposure').value);
   (this.scene.getRenderApi().PostFx as unknown as {setToneExposure(v:number):void}).setToneExposure(value);
   el('daylight-exposure-value').textContent=value.toFixed(2);
  });
  listen('detail-mode','change',()=>this.dirty=true);
  listen('city-visible','change',()=>{this.city=el<HTMLInputElement>('city-visible').checked;if(this.city&&!this.blocks.length)this.blocks=cityBlocks(this.building.model);this.resetWorld();this.dirty=true;});
  listen('lift-select','change',()=>this.syncLiftFloors());
  listen('lift-call','click',()=>this.requestLift());listen('walk-lift-go','click',()=>this.requestLift(true));
  listen('lift-board','click',()=>{const d=this.selectedLift();if(!d)return;this.start();const s=this.lifts.states.find(s=>s.id===d.id)!;this.walker.spawn([d.center[0],s.y+.02,d.center[1]]);this.yaw=-d.yaw;this.lifts.request(d.id,s.level);});
  listen('export-glb','click',()=>void this.download('glb'));listen('export-json','click',()=>void this.download('json'));
  const canvas=el<HTMLCanvasElement>('game');let pointer:number|null=null,px=0,py=0;
  canvas.addEventListener('pointerdown',e=>{if(!this.walking||e.button!==0)return;pointer=e.pointerId;px=e.clientX;py=e.clientY;canvas.setPointerCapture(pointer);canvas.focus();},{signal});
  canvas.addEventListener('pointermove',e=>{if(!this.walking||e.pointerId!==pointer)return;this.yaw-=(e.clientX-px)*.004;this.pitch=Math.max(-1.4,Math.min(1.4,this.pitch-(e.clientY-py)*.004));px=e.clientX;py=e.clientY;},{signal});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>pointer=null,{signal});
  canvas.addEventListener('keydown',e=>{if(!this.walking)return;if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','Space','KeyE','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();this.keys.add(e.code);if(e.code==='Escape')this.stop();if(e.code==='KeyE'&&!e.repeat)this.interact();if(e.code==='ArrowLeft')this.yaw+=.12;if(e.code==='ArrowRight')this.yaw-=.12;if(e.code==='ArrowUp')this.pitch=Math.min(1.4,this.pitch+.1);if(e.code==='ArrowDown')this.pitch=Math.max(-1.4,this.pitch-.1);},{signal});
  window.addEventListener('keyup',e=>this.keys.delete(e.code),{signal});window.addEventListener('blur',()=>this.keys.clear(),{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.keys.clear();},{signal});
  listen('walk-interact','click',()=>this.interact());
  listen('walk-light','click',()=>this.toggleNearbyLight());
  for(const [id,key] of [['walk-forward','KeyW'],['walk-back','KeyS'],['walk-left','KeyA'],['walk-right','KeyD']]){
   let pressed=0;listen(id,'pointerdown',e=>{pressed=performance.now();this.keys.add(key);(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);});
   listen(id,'pointerup',()=>{this.keys.delete(key);if(performance.now()-pressed<160)this.move(.35,key);});listen(id,'pointercancel',()=>this.keys.delete(key));
  }
  this.building.openings.canMove=(d,angle)=>!this.walking||d.leaves.every(l=>!this.walker.intersects(matrixSolid(l.id,leafMatrix(l,angle,[l.width/2,l.height/2,0],[l.width,l.height,l.thickness]))));
  this.lifts.blocked=(d,s)=>this.walking&&liftDoorObstructed(d,s,this.walker.position);
 }
 private selectedLift(){return this.lifts.definitions.find(d=>d.id===el<HTMLSelectElement>('lift-select').value);}
 private focusLift(id:string){const select=el<HTMLSelectElement>('lift-select');if(select.value===id)return;const target=el<HTMLSelectElement>('lift-floor').value;select.value=id;this.syncLiftFloors();const d=this.selectedLift();if(d&&Number(target)>=d.first&&Number(target)<=d.last)el<HTMLSelectElement>('lift-floor').value=target;}
 private requestLift(local=false){const d=local&&this.walking?this.nearbyLift():this.selectedLift();if(d){if(local)this.focusLift(d.id);this.lifts.request(d.id,Number(el<HTMLSelectElement>('lift-floor').value));}}
 private syncLiftFloors(){const d=this.selectedLift(),select=el<HTMLSelectElement>('lift-floor');select.replaceChildren();if(d)for(let n=d.first;n<=d.last;n++)select.add(new Option(levelName(n),String(n)));select.value='0';}
 renderRevision=0;
 private resetWorld(){this.renderRevision++;this.walker.world.reset([...this.building.model.parts,...(this.city?this.blocks.flatMap(b=>b.parts):[])]);for(const d of this.building.joinery.openings.filter(o=>o.fixed))for(const l of d.leaves)this.walker.world.add(matrixSolid(l.id,leafMatrix(l,0,[l.width/2,l.height/2,0],[l.width,l.height,l.thickness])));}
 private rebuild(){this.savedView=null;this.stop();this.model=this.building.model;const floorSelect=el<HTMLSelectElement>('texture-floor');if(floorSelect)floorSelect.value=this.building.textures.selection.floor;this.lifts.reset(prepareLifts(this.model));el("total-count").textContent=String(this.model.parts.length+this.building.joinery.pieces.length+this.lifts.parts().length);this.blocks=this.city?cityBlocks(this.model):[];this.resetWorld();
  const select=el<HTMLSelectElement>('lift-select');select.replaceChildren(...this.lifts.definitions.map(d=>new Option(englishLabel(d.name),d.id)));this.syncLiftFloors();
  for(const id of ['lift-select','lift-floor','lift-call','lift-board','walk-lift-go'])(el(id) as HTMLButtonElement).disabled=!this.lifts.definitions.length;
  el('lift-controls').hidden=!this.lifts.definitions.length;el('no-lifts').hidden=!!this.lifts.definitions.length;
  const floors=el<HTMLSelectElement>('spawn-floor');floors.replaceChildren(...this.model.storeys.map(s=>new Option(englishLabel(s.name),String(s.elevation/(this.model!.profile?.pitch??3000)))));floors.value='0';
  this.building.refresh();this.dirty=true;
 }
 start(){if(!this.model)this.rebuild();if(!this.walking)this.savedView={groups:{...this.building.groups},layers:{...this.building.layers},mode:this.building.mode,selectedLevel:this.building.selectedLevel,separation:this.building.separation,soilSection:this.building.soilSection,joineryEnabled:this.building.joineryEnabled,glassEnabled:this.building.glassEnabled};this.building.onBeginWalk?.();this.walking=true;this.controls.enabled=false;this.keys.clear();this.pitch=0;this.yaw=Math.PI/2;this.walker.spawn(spawnPoint(this.building.model,Number(el<HTMLSelectElement>('spawn-floor').value)));
  Object.assign(this.building.groups,DEFAULT_GROUPS);Object.assign(this.building.layers,DEFAULT_LAYERS);this.building.mode='complete';this.building.selectedLevel=null;this.building.separation=0;this.building.soilSection=false;this.building.joineryEnabled=true;this.building.glassEnabled=true;this.building.lod=0;
  el('plan-view').hidden=true;el('viewport').classList.remove('is-plan');el('viewport').classList.add('is-walking');el('walk-hud').hidden=false;el('walk-toggle').textContent='Exit walkthrough';el<HTMLCanvasElement>('game').focus();this.dirty=true;
 }
 stop(){if(this.savedView){const {groups,layers,...values}=this.savedView;Object.assign(this.building.groups,groups);Object.assign(this.building.layers,layers);Object.assign(this.building,values);this.savedView=null;}this.walking=false;this.controls.enabled=true;this.keys.clear();this.building.walkingLevel=null;this.building.walkingPosition=null;el('viewport').classList.remove('is-walking');el('walk-hud').hidden=true;el('walk-toggle').textContent='Walk through building';this.dirty=true;}
 private dynamic():Solid[]{const y=this.walker.position[1],out:Solid[]=[];
  for(const d of this.building.joinery.openings)if(!d.fixed)for(const l of d.leaves)if(l.pivot[1]<y+2&&l.pivot[1]+l.height>y-.3&&Math.hypot(l.pivot[0]-this.walker.position[0],l.pivot[2]-this.walker.position[2])<4)out.push(matrixSolid(l.id,leafMatrix(l,this.building.openings.getAngle(d.id),[l.width/2,l.height/2,0],[l.width,l.height,l.thickness])));
  const level=Math.round((y-this.building.model.groundElevation/1000)/(this.building.model.profile?.pitch??3000)*1000);
  for(const p of this.lifts.parts(level)){for(const s of partSolids(p)){if(p.id.endsWith(':cabin-floor'))s.lift=p.id.split(':')[0];out.push(s);}}return out;
 }
 private move(amount:number,key:string){if(!this.walking)return;const direction=key==='KeyW'?0:key==='KeyS'?Math.PI:key==='KeyA'?Math.PI/2:-Math.PI/2;this.walker.update(1/60,Math.sin(this.yaw+direction)*amount,Math.cos(this.yaw+direction)*amount,false,this.dynamic());}
 private nearby(){const [x,y,z]=this.walker.position;let nearest:{id:string;distance:number;label:string}|undefined;
  for(const d of this.building.joinery.openings.filter(d=>!d.fixed))for(const l of d.leaves){const m=leafMatrix(l,this.building.openings.getAngle(d.id),[l.width/2,l.height/2,0],[1,1,1]),distance=Math.hypot(m[12]-x,m[13]-(y+1),m[14]-z);if(distance<2.4&&(!nearest||distance<nearest.distance))nearest={id:d.id,distance,label:englishLabel(d.label)};}return nearest;
 }
 private nearbyLift(){const [x,y,z]=this.walker.position;return this.lifts.definitions.find(d=>{const [u,v]=liftCoordinates(d,x,z);return Math.abs(u)<d.width/2+.2&&v>-d.depth/2-.2&&v<d.depth/2+d.landingOffset+1.4&&y>=d.ground+d.first*d.pitch-.3&&y<=d.ground+d.last*d.pitch+.3;});}
 private nearbySwitch(){return this.walking?nearbyRoomSwitch(this.building.roomLights.definitions,this.walker.position,[Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch),Math.cos(this.yaw)*Math.cos(this.pitch)]):undefined;}
 private toggleNearbyLight(){const s=this.nearbySwitch();if(!s)return false;this.building.roomLights.toggle(s.roomId);this.tick=1;return true;}
 private interact(){if(!this.walking)return;if(this.toggleNearbyLight())return;const lift=this.nearbyLift();if(lift){this.focusLift(lift.id);const state=this.lifts.states.find(s=>s.id===lift.id)!;if(state.phase!=="moving"||this.walker.supportLift!==lift.id)this.lifts.request(lift.id,Math.max(lift.first,Math.min(lift.last,Math.round((this.walker.position[1]-lift.ground)/lift.pitch))));return;}const door=this.nearby();if(door){const result=this.building.openings.toggle(door.id);el('walk-prompt').textContent=result.accepted?'Door is moving.':'Door is locked.';return;}
  for(const d of this.lifts.definitions){const [x,y,z]=this.walker.position,[u,v]=liftCoordinates(d,x,z);if(Math.abs(u)<1.4&&v>-d.depth/2-.2&&v<d.depth/2+d.landingOffset+2){const level=Math.max(d.first,Math.min(d.last,Math.round((y-d.ground)/d.pitch)));el<HTMLSelectElement>('lift-select').value=d.id;this.syncLiftFloors();el<HTMLSelectElement>('lift-floor').value=String(level);this.lifts.request(d.id,level);return;}}
 }
 private async download(type:'glb'|'json'){const status=el('export-status');status.textContent='Preparing file…';await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));try{
  const m=this.building.model,shell=el<HTMLSelectElement>('export-detail').value==='shell',parts=shell?proxyParts(m,1):m.parts,all=[...parts,...(this.city?this.blocks.flatMap(b=>b.parts):[])],name=`modul-${m.family??'house'}-${m.seed}`;
  if(type==='glb'){const bytes=exportGLB(m,this.building.joinery,this.building.openings,this.lifts,this.building.finish,all,!shell,this.building.joineryMaterial);saveDownload(bytes,name+(shell?'-lod':'')+'.glb','model/gltf-binary');status.textContent=`GLB downloaded · ${(bytes.length/1048576).toFixed(1)} MB`;}
  else{saveDownload(JSON.stringify({...exportRecipe(m,this.building.joinery,this.building.openings,this.lifts,this.building.finish,this.building.joineryMaterial),textures:this.building.textures.selection,lighting:{night:this.building.night,bulbs:this.building.interiorLights,rooms:this.building.roomLights.snapshot(),switches:this.building.roomLights.definitions,ceilingLights:interiorLampPlan(m).map(l=>({...l,roomId:l.id,type:'spot',direction:[0,-1,0],on:this.building.roomLights.isOn(l.id)}))},player:{position:this.walker.position,yaw:this.yaw,pitch:this.pitch}},null,2),name+'.json','application/json');status.textContent='JSON parameters, geometry and state downloaded.';}
 }catch(e){status.textContent='Export failed: '+englishLabel(String(e));}}
 update(dt:number){if(this.model!==this.building.model)this.rebuild();const delta=Math.min(.05,Math.max(0,dt));
  const support=this.walking&&this.walker.supportLift?this.lifts.states.find(s=>s.id===this.walker.supportLift):undefined,oldY=support?.y;this.lifts.update(delta);
  if(this.walking){
   if(support&&oldY!==undefined)this.walker.position[1]+=support.y-oldY;
   let forward=(this.keys.has('KeyW')?1:0)-(this.keys.has('KeyS')?1:0),side=(this.keys.has('KeyA')?1:0)-(this.keys.has('KeyD')?1:0),len=Math.hypot(forward,side)||1,speed=this.keys.has('ShiftLeft')?4.5:2.6;forward/=len;side/=len;
   this.walker.update(delta,(Math.sin(this.yaw)*forward+Math.cos(this.yaw)*side)*delta*speed,(Math.cos(this.yaw)*forward-Math.sin(this.yaw)*side)*delta*speed,this.keys.has('Space'),this.dynamic());this.keys.delete('Space');
   if(this.walker.position[1]<this.building.model.minY/1000-15)this.walker.spawn(spawnPoint(this.building.model));
   const level=Math.floor((this.walker.position[1]-this.building.model.groundElevation/1000+.08)/(this.building.model.profile?.pitch??3000)*1000);if(this.building.walkingLevel!==level){this.building.walkingLevel=level;this.dirty=true;}
   this.building.walkingPosition=[...this.walker.position];
   const [x,y,z]=this.walker.position,eye=y+1.62;this.camera.setPosition(x,eye,z);this.camera.setTarget(x+Math.sin(this.yaw)*Math.cos(this.pitch),eye+Math.sin(this.pitch),z+Math.cos(this.yaw)*Math.cos(this.pitch));this.camera.updateMatrix();
  }
  this.tick+=delta;
  if(this.tick>.15||this.dirty){this.tick=0;
   const select=el<HTMLSelectElement>('detail-mode').value,extent=Math.max(this.building.model.width,this.building.model.depth)/1000,requested=this.walking||!this.building.canSimplify?0:select==='full'?0:select==='shell'?1:(this.building.model.floorCount??2)<30&&this.orbit.distance<Math.max(250,extent*10)?0:this.orbit.distance>Math.max(300,extent*25)?2:this.orbit.distance>Math.max(120,extent*6)?1:0;
   if(requested!==this.building.lod){this.building.lod=requested as 0|1|2;this.dirty=true;}
   if(this.dirty){this.building.refresh();this.dirty=false;}
   const cityParts=this.city?visibleCity(this.blocks,this.camera.position,this.camera.target):[],cityKey=cityParts.map(p=>p.id).join(',')+this.building.finish;if(cityKey!==this.lastCity){this.cityRenderer.render(cityParts,this.building.finish,true);this.lastCity=cityKey;}
   el('runtime-metrics').textContent=`${this.walking?'Walkthrough':this.building.lod===0?'Full geometry':'LOD '+this.building.lod} · ${this.building.visibleCount+this.cityRenderer.count+this.liftRenderer.count} elements · ${this.city?48:0} neighboring buildings`;
   const state=this.lifts.states.find(s=>s.id===el<HTMLSelectElement>('lift-select').value),d=this.selectedLift();if(state&&d)el('lift-status').textContent=`${englishLabel(d.name)} · ${state.phase==='moving'?'Moving to '+levelName(state.target):levelName(state.level)+' · '+({open:'open',closed:'closed',opening:'opening',closing:'closing'} as Record<string,string>)[state.phase]} · doors ${Math.round(state.door*100)}%`;
   if(this.walking){el('walk-position').textContent=`${levelName(this.building.walkingLevel!)} · ${this.walker.position.map(v=>v.toFixed(2)).join(' / ')} m`;const nearby=this.nearby(),s=this.nearbySwitch(),action=s?(this.building.roomLights.isOn(s.roomId)?'Turn off':'Turn on')+' light · '+englishLabel(s.name):'';el('walk-light').hidden=!s;el('walk-light').textContent=action;el('walk-interact').textContent=s?'E · Light':'E · Open';el('walk-prompt').textContent=s?'E · '+action:this.nearbyLift()?'E · Open / call lift · select a destination in the panel':nearby?'E · '+nearby.label:'WASD · drag to look · E near a switch/door/lift · Esc to exit';}
   el('visible-count').textContent=String(this.building.visibleCount+this.cityRenderer.count+this.liftRenderer.count);
  }
  const liftLevel=this.walking?this.building.walkingLevel:this.building.selectedLevel;
  const liftKey=[this.lifts.renderKey,liftLevel,this.walking,this.building.lod,this.building.mode,this.building.selectedLevel,this.building.separation,this.building.finish,...Object.values(this.building.layers),...Object.values(this.building.groups)].join('|');
  if(this.liftModel!==this.building.model||liftKey!==this.lastLiftKey){this.liftModel=this.building.model;this.lastLiftKey=liftKey;
   const liftParts=(this.building.lod===0||this.walking||liftLevel!==null?this.lifts.parts(liftLevel):[]).filter(p=>this.walking||(this.building.isLevelVisible(p.level)&&isPartVisible(p,this.building.mode,this.building.layers)&&(!p.group||this.building.groups[p.group])));
   this.liftRenderer.render(this.building.separation?liftParts.map(p=>({...p,center:p.center.map(v=>v*(1+this.building.separation)) as Vec3})):liftParts,this.building.finish);
  }
 }
 destroy(){this.unsubscribeRoomLights();this.cleanup.abort();this.liftRenderer.destroy();this.cityRenderer.destroy();this.building.openings.canMove=()=>true;}
}
