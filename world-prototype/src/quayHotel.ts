import type {GeometryData,InstancedMesh,Scene,SpotLight} from "forgeng";
import type {V3,World} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {CapeWalker} from "./capeCrossingWalkers.ts";
import type {TownModel} from "./townArchitecture.ts";
import {quayMatrix,type QuayBox} from "./quayVista.ts";
import {setInstanceMatrix} from "../../src/scene/instances.ts";
import {cabChoreography,ease} from "./quayCab.ts";
import {quayFrontage,frontage,type Place,type Plaque} from "./quayFrontage.ts";
export {quayContacts,quayPaving,handPosition,rightGrip} from "./quaySurface.ts";
export {cabCoatWGSL,quayCab} from "./quayCab.ts";
declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number;RENDER_ATTACHMENT:number};

type Skin=TownModel["skins"][number]["geometry"];
type Batch=(g:GeometryData|"cube",layer:"roads"|"buildings",color:string,poses?:Float32Array[],colors?:string[],shadow?:boolean)=>Promise<InstancedMesh|undefined>;

function selectedGlass(g:Skin,entry:number){
  const keep:number[]=[],selected:number[]=[];
  for(let i=0;i<g.indices.length;i+=3){
    const tri=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    const central=tri.every(id=>Math.abs(g.positions[id*3])<7.2 && Math.abs(g.positions[id*3+2]-entry)<.55 &&
      g.positions[id*3+1]>.15 && g.positions[id*3+1]<3.65);
    (central?selected:keep).push(...tri);
  }
  return {keep:new Uint32Array(keep),selected};
}

function clearGlass(door:Skin|undefined,glazing:Skin,selected:number[]):Skin{
  const positions=Array.from(door?.positions??[]),normals=Array.from(door?.normals??[]),colors=Array.from(door?.colors??[]);
  const uvs=Array.from(door?.uvs??[]),indices=Array.from(door?.indices??[]);
  const mapped=new Map<number,number>();
  for(const id of selected){
    if(!mapped.has(id)){
      mapped.set(id,positions.length/3);
      positions.push(...glazing.positions.subarray(3*id,3*id+3));
      normals.push(...glazing.normals.subarray(3*id,3*id+3));
      colors.push(1,1,1,1);uvs.push(-1,-1);
    }
    indices.push(mapped.get(id)!);
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Float32Array(colors),uvs:new Float32Array(uvs),indices:new Uint32Array(indices)};
}

function glazeSite(solidRegion:Region,glassRegion:Region,id:number){
  const site=solidRegion.sites[id];if(!site)return;
  const model=solidRegion.models[site.model],pane=model?.skins?.find(s=>s.finish==="street-glazing");
  if(!pane||!model.entry)return;
  const entry=model.entry[1],{keep,selected}=selectedGlass(pane.geometry,entry);if(!selected.length)return;
  const middle=pane.middle??pane.geometry;
  const skins=model.skins.map(s=>s===pane?{...s,distant:s.distant??s.geometry,middle:{...middle,indices:selectedGlass(middle,entry).keep},geometry:{...s.geometry,indices:keep}}:s);
  const door=model.skins.find(s=>s.finish==="entry-glazing"),glazing=clearGlass(door?.geometry,pane.geometry,selected);
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  for(const stream of [glazing.positions,glazing.normals])for(let i=0;i<stream.length;i+=3){
    const x=stream[i],z=stream[i+2];stream[i]=c*x-s*z;stream[i+2]=s*x+c*z;
  }
  solidRegion.sites[id]={...site,model:solidRegion.models.length};
  solidRegion.models.push({...model,opaqueStreetGlazing:false,glassInMiddle:true,skins});
  glassRegion.sites[id]={...site,yaw:0,model:glassRegion.models.length};
  glassRegion.models.push({...model,skins:[...skins.filter(s=>s!==door),{finish:"entry-glazing",geometry:glazing,distant:undefined}]});
  return {site,model,entry,c,s};
}
export function quayHotel(world:World,avenueActive=false){
  const region=world.region;if(!region)return;
  const id=region.sites.findIndex(s=>s.civicParcel==="Cape North Avenue 14-2"&&Math.hypot(s.origin[0]-6028,s.origin[2]+225)<2);
  const clone=()=>({...region,sites:region.sites.slice(),models:region.models.slice()});
  const solidRegion=clone(),glassRegion=clone(),lobby=glazeSite(solidRegion,glassRegion,id);
  if(!lobby)return;
  const {site,model,entry,c,s}=lobby;
  const street=quayFrontage(region);glazeSite(solidRegion,glassRegion,street.id);
  if(avenueActive)for(const parcel of ["D3","G2"])
    glazeSite(solidRegion,glassRegion,region.sites.findIndex(s=>s.civicParcel===parcel));
  const point=(u:number,h:number,v:number):V3=>[site.origin[0]+c*u-s*(entry+v),site.origin[1]+model.entryHeight+h,site.origin[2]+s*u+c*(entry+v)];
  const boxes:QuayBox[]=[];
  function box(u:number,h:number,v:number,w:number,t:number,d:number,tint:string){
    boxes.push({center:point(u,h,v),size:[w,t,d],yaw:site.yaw,tint});
  }
  // A low desk leaves an unobstructed view through the actual street windows.
  box(-3.9,1.63,3.58,5.6,3.26,.13,"#b6926a");
  box(-3.95,.47,1.34,3.1,.91,.7,"#73513a");
  for(let i=0;i<28;i++)box(-5.45+i*.112,.49,.972,.038,.81,.065,"#a4784d");
  box(-3.95,.99,1.33,3.32,.105,.86,"#e9d5af");
  box(-4.72,1.16,1.32,.12,.26,.11,"#373e40");box(-4.72,1.39,1.39,.48,.32,.055,"#303839");
  for(const x of [-4.9,-2.9]){
    box(x,2.91,1.26,.025,.62,.025,"#765e43");box(x,2.53,1.26,.46,.18,.4,"#fde1a0");
  }
  box(3.9,.3,1.8,2.5,.4,.84,"#b8886d");box(3.9,.65,2.14,2.5,.51,.21,"#ac7961");
  for(const x of [2.7,5.1])box(x,.48,1.82,.15,.41,.81,"#8e644f");
  box(.0,.022,-.91,1.76,.032,1.82,"#544f44");
  // The sign is mounted below the canopy at the real outer edge.
  box(0,2.87,-5.15,5.18,.59,.15,"#343e39");
  box(0,2.56,-5.15,5.18,.035,.17,"#b39666");
  const road=region.roads.find(r=>r.id===site.frontStreet)??world.roads.find(r=>r.id===site.frontStreet);
  const anchor=point(4.4,0,-12);
  let best=Infinity,taxiX=4.4,taxiV=-12,taxiH=-.16,taxiGrade=0;
  if(road)for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    if(!len)continue;
    const t=Math.max(0,Math.min(1,((anchor[0]-a[0])*dx+(anchor[2]-a[2])*dz)/(len*len)));
    const x=a[0]+dx*t,z=a[2]+dz*t,dist=Math.hypot(x-anchor[0],z-anchor[2]);
    if(dist>=best)continue;
    best=dist;
    const offset=Math.max(0,road.width/2-1.05),u=point(0,0,0);
    taxiX=(x-u[0])*c+(z-u[2])*s;
    taxiV=-(x-u[0])*s+(z-u[2])*c+offset;
    taxiH=a[1]+(b[1]-a[1])*t+.055-u[1];
    taxiGrade=(b[1]-a[1])/len*Math.sign(dx*c+dz*s);
  }
  const taxiPose=quayMatrix({center:point(taxiX,taxiH,taxiV),size:[1,1,1],yaw:site.yaw,tint:"#ffffff"});
  const taxiAngle=Math.atan(taxiGrade),cg=Math.cos(taxiAngle),sg=Math.sin(taxiAngle);
  taxiPose[0]=c*cg;taxiPose[1]=sg;taxiPose[2]=s*cg;
  taxiPose[4]=-c*sg;taxiPose[5]=cg;taxiPose[6]=-s*sg;
  const parked=taxiPose.slice();
  const path=[[taxiX-.72,taxiV+1.2],[taxiX-.74,taxiV+2.25],[2.35,-5.5],[.04,-1.55],[.02,1.35],[-1.95,1.73]];
  const lengths=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1]));
  const total=lengths.reduce((a,b)=>a+b,0);
  const guest={stage:"approach",grip:[NaN,NaN,NaN],variant:42,position:point(path[0][0],taxiH,path[0][1]),heading:0,gait:0} as CapeWalker;
  let motion=cabChoreography(0);
  const baggage={position:point(taxiX-.72,taxiH+.015,taxiV+1.28),heading:0};
  function step(seconds:number){
    motion=cabChoreography(seconds);const {t,travel,lane,emerge,grab}=motion;
    street.act(seconds);
    for(let k=0;k<3;k++)taxiPose[12+k]=parked[12+k]+travel*parked[k]+lane*parked[8+k];
    const metres=Math.min(total,Math.max(0,(t-14)*1.26));
    let rem=metres,i=0;while(i<lengths.length-1&&rem>lengths[i])rem-=lengths[i++];
    const a=path[i],b=path[i+1],f=rem/lengths[i];
    let u=a[0]+(b[0]-a[0])*f,v=a[1]+(b[1]-a[1])*f;
    if(t>35){const hide=ease((t-35)/7);u+=1.9*hide;v+=5.5*hide;}
    if(t<14){u=taxiX-.72+travel;v=taxiV+.44+emerge*.76+lane;}
    const h=taxiH*Math.min(1,Math.max(0,(-v-1)/Math.max(1,-path[0][1]-1)))+.015;
    guest.seatBlend=1-emerge;
    guest.position=point(u,h+(travel*taxiGrade-.15)*(1-emerge),v);
    guest.heading=Math.atan2(b[0]-a[0],b[1]-a[1])-site.yaw;
    guest.moving=t>35&&t<42||t>=9.6&&t<11.7||metres>0&&metres<total;
    guest.walkMetres=emerge*.66+metres+5.8*ease((t-35)/7);
    const co=Math.cos(guest.heading),si=Math.sin(guest.heading),start=point(taxiX-.72+.32,taxiH+.012,taxiV+1.26);
    baggage.position=[start[0]*(1-grab)+(guest.position[0]+co*.32-si*.24)*grab,start[1]*(1-grab)+guest.position[1]*grab,
      start[2]*(1-grab)+(guest.position[2]-si*.32-co*.24)*grab];
    baggage.heading=guest.heading;
    return guest;
  }
  const actors=[guest,...street.actors];step(0);
  return {id,site,solidRegion,glassRegion,point,boxes,taxiPose,guest,actors,street,baggage,step,get motion(){return motion;}};
}

type Hotel=NonNullable<ReturnType<typeof quayHotel>>;

export function hotelArrivalCamera(region:Region){
  const site=region.sites.find(s=>s.civicParcel==="Cape North Avenue 14-2");if(!site)return;
  const model=region.models[site.model],p=frontage(site.origin,site.yaw),street=quayFrontage(region);
  const local=frontage(p.point(0,model.entryHeight,model.entry[1]),site.yaw);
  return (seconds:number)=>{
    const {t,travel}=cabChoreography(seconds);
    if(t>=45&&street.stop)return {eye:street.stop.point(-5.2+.17*(t-45),2.0,-8),look:street.stop.point(.2,1.18,0)};
    if(t>=32&&street.shops){
      const u=6.7-13.4*ease((t-32)/12);
      return {eye:street.shops.point(u-2.3,2.2,-12),look:street.shops.point(u,1.55,-.6)};
    }
    const sweep=ease((t-14)/9),pull=ease((t-23)/6),approach=ease(t/7);
    return {eye:local.point(-10+5.7*approach-5.7*sweep+4*pull,2.35+.75*sweep,-7.2-15*sweep-1.5*pull),
      look:local.point(3.75+.65*travel-4*sweep,.85+1.0*sweep-.065*travel,-11.6+10.7*sweep)};
  };
}

// Two physical plaques share a texture page and a single draw.
export async function lobbySigns(hotel:Hotel,scene:Scene,batch:Batch){
  const hotelPlace:Place={point:hotel.point,yaw:hotel.site.yaw};
  const signs:Plaque[]=[
    {place:hotelPlace,u:0,h:2.87,v:-5.235,w:5.12,t:.55,text:"H O T E L   M A R E A",ink:"#efdcab",ground:"#273b36"},
    {place:hotelPlace,u:-3.9,h:1.98,v:3.495,w:3.6,t:.46,text:"R E C E P C I J A",ink:"#ffe5ae",ground:"#866646"},
    ...hotel.street.signs];
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=128*signs.length;
  const ctx=canvas.getContext("2d")!,p:number[]=[],n:number[]=[],uv:number[]=[],idx:number[]=[];
  for(const [row,sign] of signs.entries()){
    const {u,h,v,w,t,place}=sign,start=p.length/3;
    ctx.fillStyle=sign.ground;ctx.fillRect(0,row*128,1024,128);
    ctx.fillStyle=sign.ink;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font=row<4?"500 76px Georgia,serif":"600 66px Arial,sans-serif";
    const scaleX=w<1?8*t/w:1;
    ctx.save();ctx.scale(scaleX,1);ctx.fillText(sign.text,512/scaleX,row*128+66,949/scaleX);ctx.restore();
    for(const [x,y,tu,tv] of [[1,1,0,0],[-1,1,1,0],[-1,-1,1,1],[1,-1,0,1]]){
      p.push(...place.point(u+x*w/2,h+y*t/2,v));n.push(Math.sin(place.yaw),0,-Math.cos(place.yaw));uv.push(tu,(row+tv*.98+.01)/signs.length);
    }
    idx.push(start,start+1,start+2,start,start+2,start+3,start,start+2,start+1,start,start+3,start+2);
  }
  const mesh=await batch({positions:new Float32Array(p),normals:new Float32Array(n),uvs:new Float32Array(uv),indices:new Uint32Array(idx)},"buildings","#ffffff",undefined,undefined,false);
  if(!mesh)return;
  const device=scene.getEngine().getDevice();
  const tex=device.createTexture({size:[canvas.width,canvas.height],format:"rgba8unorm-srgb",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
  device.queue.copyExternalImageToTexture({source:canvas},{texture:tex},[canvas.width,canvas.height]);
  const mat=mesh.getMaterial() as {setAlbedoTexture(t:GPUTextureView):void;setEmissiveTexture(t:GPUTextureView):void;setEmissive(x:number):void;setRoughness(x:number):void};
  const view=tex.createView();mat.setAlbedoTexture(view);mat.setEmissiveTexture(view);mat.setEmissive(.35);mat.setRoughness(.76);
  (mesh as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();return tex;
}

export function lobbyLight(hotel:Hotel,scene:Scene){
  const style=(p:Place,u:number,v:number,power:number,color:V3,reach:number)=>{
    const head=p.point(u,2.85,v);
    const light=scene.add.spotLight({position:head,direction:[Math.sin(p.yaw)*.49,-.87,-Math.cos(p.yaw)*.49],
      color,intensity:0,innerAngle:31,outerAngle:64,range:reach}) as SpotLight&{setShadowParticipation(v:boolean):void;setEnabled(v:boolean):void;setIntensity(v:number):void};
    light.setShadowParticipation(false);light.setAttenuation(1,.15,.075);light.setEnabled(false);
    return {light,head,power,last:0};
  };
  const fixtures=[style({point:hotel.point,yaw:hotel.site.yaw},-.95,-.35,5.6,[1,.68,.37],9)];
  if(hotel.street.shops)fixtures.push(style(hotel.street.shops,4.2,-.55,4.4,[1,.68,.42],7),style(hotel.street.shops,-4.1,.35,3.8,[1,.84,.62],7));
  if(hotel.street.stop)fixtures.push(style(hotel.street.stop,.4,-.05,2.8,[.81,.90,1],6));
  return {update(eye:ArrayLike<number>,day:boolean,enabled:boolean){
    for(const f of fixtures){
      const distance=Math.hypot(f.head[0]-eye[0],f.head[1]-eye[1],f.head[2]-eye[2]);
      const value=enabled?Math.round(32*f.power*(day?.24:1)*(1-ease((distance-62)/22)))/32:0;
      if(value===f.last)continue;f.last=value;f.light.setIntensity(value);f.light.setEnabled(value>0);
    }
  },destroy(){for(const {light} of fixtures){light.setEnabled(false);scene.getRenderApi().unregisterLight(light);}}};
}

export async function rollingCase(hotel:Hotel,batch:Batch){
  const parts:[number,number,number,number,number,number,string][]=[
    [0,.29,0,.34,.48,.22,"#ae5c3f"],[0,.53,0,.34,.035,.22,"#d08c64"],
    [-.11,.7,0,.018,.34,.018,"#bfb29b"],[.11,.7,0,.018,.34,.018,"#bfb29b"],[0,.87,0,.24,.03,.035,"#54443d"],
    [-.12,.035,0,.061,.07,.08,"#393735"],[.12,.035,0,.061,.07,.08,"#393735"]];
  const poses=parts.map(()=>new Float32Array(16));
  function update(){
    const {position,heading}=hotel.baggage,grip=hotel.guest.grip;
    const contact=grip&&Number.isFinite(grip[0])?hotel.motion.grab:0;
    const co=Math.cos(heading),si=Math.sin(heading);
    for(const [i,[x,y,z,w,h,d]] of parts.entries()){
      const a=x,b=z,m=poses[i];m[0]=co*w;m[2]=-si*w;m[5]=h;m[8]=si*d;m[10]=co*d;m[15]=1;
      m[12]=position[0]+co*a+si*b;m[13]=position[1]+y;m[14]=position[2]-si*a+co*b;
      if(i>=2&&i<=4&&contact&&grip){
        const q=i===4?1:.5,dx=grip[0]-position[0],dy=grip[1]-position[1]-.87,dz=grip[2]-position[2];
        m[12]+=q*dx*contact;m[13]+=q*dy*contact;m[14]+=q*dz*contact;
        if(i!==4){m[4]=dx*contact;m[5]=h+dy*contact;m[6]=dz*contact;}
      }
      if(hotel.motion.t<10.8||!hotel.motion.visible){m[0]=0;m[2]=0;m[4]=0;m[5]=0;m[6]=0;m[8]=0;m[10]=0;}
    }
  }
  update();const mesh=await batch("cube","roads","#ffffff",poses,parts.map(p=>p[6]),true);
  return ()=>{if(mesh){update();for(let i=0;i<poses.length;i++)setInstanceMatrix(mesh,i,poses[i]);}};
}
