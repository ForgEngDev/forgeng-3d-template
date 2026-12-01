import type {World,V3,XZ} from "./contracts.ts";
import {indexPeninsulaPlan,locatePlanBlock,planUses,type MappedBlock} from "./peninsulaPlan.ts";
import {planBlockGround} from "./blockGround.ts";
import {canalDescription,canalPoints,drawCanal,nearCanal} from "./canalMap.ts";
import {metroBand,metroCentre} from "./metroZoning.ts";
import {urbanPlanPlaces} from "./urbanPlanPlaces.ts";
import {airportDimensions,airportPoint} from "./islandAir.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {growthColors,growthUseAt,growthUses} from "./peninsulaGrowth.ts";
import {drawGrowth,growthDrawing} from "./growthDrawing.ts";
import {peninsulaEnvelopes} from "./peninsulaFrontage.ts";
import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import {motorwayDriveStops} from "./motorwayDriveStops.ts";
import {regionalRoadPlaces} from "./regionalRoadViews.ts";
import {inside,mix,segment} from "./math.ts";
import {GEO_BASE,GEO_RANGE} from "./groundCover.ts";
import {coverColumn,coverRow,COVER_SIZE,GEO_SIZE} from "./materialAtlas.ts";
import {MAP_SIZE,NORTH,WEST} from "./terrain.ts";
import {coastalViews} from "./coastalHeights.ts";
import {capeCentralParkId,capeCentralParkName} from "./capeCentralPark.ts";
import {capeSportsId,capeSportsName} from "./capeSportsDistrict.ts";
import {capeWaterfrontId,capeWaterfrontName} from "./capeWaterfront.ts";
import {whiteCityAddresses,whiteCityStreet,type WhiteCityAddress} from "./whiteCityAddresses.ts";
import {whiteCityDistrictNames,whiteCityName} from "./whiteCityNames.ts";
import type {Region} from "./region.ts";

const colors={road:"#ad541e",highway:"#216988",regional:"#653c88",branch:"#18847b",lowerTerrace:"#315bb1",works:"#a06a20",metro:"#006358",air:"#336e98"};
const paper="#f5f2e6";
interface Marker {point:V3;name:string;id:string;kind:"regional"|"metro"|"air"|"city"|"road"|"highway"}
const reliefSize=512;
type ChartRegion=Pick<Region,"roads"|"islandRail"|"airports"|"transit"|"capeCentralPark"|"capeSportsDistrict"|
  "capeWaterfront"|"blockCourts"|"peninsulaLake"|"peninsulaGrowth">&{
    gardenCourts?:NonNullable<NonNullable<Region["capeGardenHeights"]>["publicRealm"]>["parks"];
  };
export interface TransportChart {
  format:1;
  region?:ChartRegion;
  blocks:MappedBlock[];
  pilotDistricts:string[];
  centre?:XZ;
  places:ReturnType<typeof urbanPlanPlaces>;
  routes:ReturnType<typeof regionalRoadPlaces>;
  markers:Marker[];
  alleys:ReturnType<typeof planBlockGround>["alleys"];
  addresses:WhiteCityAddress[];
  relief:Uint8Array;
}

export function makeTransportChart(world:World,geology:Uint8Array):TransportChart{
  const r=world.region, plan=r&&indexPeninsulaPlan(r);
  const region=r&&{
    roads:r.roads,islandRail:r.islandRail,airports:r.airports,transit:r.transit,blockCourts:r.blockCourts,
    capeCentralPark:r.capeCentralPark,capeSportsDistrict:r.capeSportsDistrict,capeWaterfront:r.capeWaterfront,
    peninsulaLake:r.peninsulaLake,peninsulaGrowth:r.peninsulaGrowth,
    gardenCourts:r.capeGardenHeights?.publicRealm?.parks,
  };
  return {
    format:1,region,blocks:plan?.blocks??[],pilotDistricts:[...plan?.pilotDistricts??[]],centre:r&&metroCentre(r),
    places:r?urbanPlanPlaces(r):[],routes:regionalRoadPlaces(r),markers:transportPlaces(world),
    alleys:r?(r.blockAlleys??planBlockGround(r).alleys):[],addresses:r?whiteCityAddresses(r):[],relief:reliefPixels(geology,world.settings.water),
  };
}

export function transportPlaceLabel(place:Marker){
  return place.kind==="regional"||place.kind==="metro"?"Stanica · "+place.name:place.name;
}

export function transportPlaces(world:World):Marker[]{
  const r=world.region;
  const routes=r?.islandRail?.lines.filter(l=>l.kind==="regional")??[];
  const stations=r?.islandRail?.stations??[];
  return [
    ...regionalRoadPlaces(r),
    ...(r?.roads?motorwayDriveStops(r.roads):[]),
    ...(r?.airports?.airports??[]).map(a=>({point:a.center,name:a.name,id:a.id,kind:"air" as const})),
    ...(r?.vipCoast?[{point:r.vipCoast.terraces[1].street,name:coastalViews["coastal-heights"],id:"coastal-heights",kind:"city" as const},
      {point:r.vipCoast.outlook,name:coastalViews["coastal-lookout"],id:"coastal-lookout",kind:"city" as const}]:[]),
    ...stations.filter(s=>!s.parentStation).map(s=>{
      const platforms=new Set([s.id,...stations.filter(p=>p.parentStation===s.id).map(p=>p.id)]);
      const codes=routes.filter(l=>l.stations.some(id=>platforms.has(id))).map(l=>l.name.split(" · ")[0]);
      return {point:s.point,name:codes.length?codes.join(" / ")+" · "+s.name+(s.metro?" · Metro":""):s.name,id:"rail-"+s.id,
        kind:codes.length?"regional" as const:"metro" as const};
    }),
    ...(r?.settlements??[]).flatMap(s=>[s,...(s.neighborhoods??[]).filter(n=>r?.peninsulaBlocks?.some(b=>b.district===n.id)&&n.id!==s.id)]
      .map(place=>({point:place.focus,name:place.id==="cape"?whiteCityName:place.name,id:place.id,kind:"city" as const}))),
  ];
}

// The geology atlas already holds the final terrain. Its inner and outer
// sectors have different texel sizes, while this chart uses one metric scale.
function reliefPixels(geology:Uint8Array,water:number){
  const size=reliefSize,pixels=new Uint8ClampedArray(size*size*4);
  const column=Array.from({length:size},(_,i)=>Math.floor(coverColumn(WEST+(i+.5)*MAP_SIZE/size)*GEO_SIZE/COVER_SIZE));
  const row=Array.from({length:size},(_,i)=>Math.floor(coverRow(NORTH+(i+.5)*MAP_SIZE/size)*GEO_SIZE/COVER_SIZE));
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=row[y]*GEO_SIZE+column[x],offset=(GEO_SIZE*GEO_SIZE+k)*4;
    const h=GEO_BASE+GEO_RANGE*(256*geology[offset]+geology[offset+1])/65535;
    const i=(y*size+x)*4,sea=h<=water;
    const shade=sea?Math.min(19,(water-h)*.32):Math.min(30,geology[k*4]*.18)+Math.min(21,Math.max(0,h)/22);
    pixels[i]=(sea?186:233)-shade;
    pixels[i+1]=(sea?217:232)-shade;
    pixels[i+2]=(sea?224:207)-shade;
    pixels[i+3]=255;
  }
  return new Uint8Array(pixels.buffer);
}
function reliefMap(bytes:Uint8Array){
  const tile=document.createElement("canvas");
  tile.width=tile.height=reliefSize;
  const ctx=tile.getContext("2d")!,pixels=ctx.createImageData(reliefSize,reliefSize);
  pixels.data.set(bytes);
  ctx.putImageData(pixels,0,0);
  return tile;
}

export class TransportMap {
  private world?:World;
  private relief?:HTMLCanvasElement;
  private chart?:TransportChart;
  private markers:Marker[]=[];
  private routes:ReturnType<typeof regionalRoadPlaces>=[];
  private routeRoads=new Set<string>();
  private planning=false;
  private locateBlock?:ReturnType<typeof locatePlanBlock<MappedBlock>>;
  private block?:MappedBlock;
  private prospect?:XZ[];
  private outfall?:number;
  private growthPaths:Path2D[]=[];
  private growth=document.querySelector<HTMLInputElement>("#plan-growth")!;
  private outlines=document.querySelector<HTMLInputElement>("#plan-buildings")!;
  private left=WEST;
  private top=NORTH;
  private span=MAP_SIZE;
  private dialog=document.querySelector<HTMLDialogElement>("#transport-map")!;
  private canvas=document.querySelector<HTMLCanvasElement>("#transport-chart")!;
  private places=document.querySelector<HTMLSelectElement>("#transport-place")!;
  private itinerary=document.querySelector<HTMLElement>("#regional-itinerary")!;
  private addressBox=document.querySelector<HTMLElement>("#white-city-addresses")!;
  private addressSearch=document.querySelector<HTMLInputElement>("#white-city-search")!;
  private addressResults=document.querySelector<HTMLSelectElement>("#white-city-results")!;
  private addresses:WhiteCityAddress[]=[];
  private districts:Marker[]=[];
  private address?:WhiteCityAddress;

  constructor(openView:(id:string,polygon?:XZ[],address?:WhiteCityAddress)=>void,signal:AbortSignal,currentView:()=>string|undefined){
    document.querySelector("#network-view")!.addEventListener("click",()=>this.open(currentView()),{signal});
    document.querySelector("#plan-view")!.addEventListener("click",()=>this.openPlan(this.addresses.length?"white-city":undefined),{signal});
    this.outlines.addEventListener("change",()=>this.draw(),{signal});
    this.growth.addEventListener("change",()=>{
      if(this.prospect){this.selectBlock();this.places.value="peninsula";}
      this.draw();
    },{signal});
    const key=document.querySelector("#plan-uses")!;
    for(const {name,color} of [...Object.values(planUses),{name:"Aerodromski pojas",color:"#b9b4ad"},{name:"Kišni kanal",color:"#006b87"}]){
      const el=document.createElement("span");el.textContent=name;el.style.setProperty("--land-use",color);key.append(el);
    }
    const future=document.querySelector("#growth-uses")!;
    for(const [i,name] of growthUses.entries()){
      const el=document.createElement("span");el.textContent=name;el.style.setProperty("--land-use",growthColors[i]);future.append(el);
    }
    const limits=document.querySelector<HTMLTableSectionElement>("#plan-limits tbody")!;
    for(const [use,limit] of Object.entries(peninsulaEnvelopes)){
      const row=limits.insertRow();
      for(const value of [planUses[use].name,Math.round(100*limit.coverage)+"%",limit.plotRatio.toLocaleString("sr-Latn")])row.insertCell().textContent=value;
    }
    document.querySelector("#network-close")!.addEventListener("click",()=>this.dialog.close(),{signal});
    this.addressSearch.addEventListener("input",()=>this.showAddresses(),{signal});
    this.addressSearch.addEventListener("keydown",event=>{
      if(event.key!=="Enter")return;
      event.preventDefault();
      this.selectAddress(this.addressResults.options[1]?.value);
    },{signal});
    this.addressResults.addEventListener("change",()=>this.selectAddress(this.addressResults.value),{signal});
    this.places.addEventListener("change",()=>{
      if(this.planning){
        this.selectBlock();
        if(this.places.value==="peninsula"){this.openPlan();return;}
        if(this.selectWhiteCity(this.places.value))return;
        if(this.selectWaterfront(this.places.value))return;
        if(this.places.value==="canal"){this.selectCanal(true);return;}
        if(this.places.value==="airfield"){this.selectAirfield(true);return;}
        if(this.selectUrbanPlace(this.places.value))return;
        if(this.places.value==="lake-park")this.selectLake();
        if(this.places.value===capeCentralParkId){
          const point=this.chart?.region?.capeCentralPark?.focus;
          if(point)this.frame(point[0],point[2],.5,.5,1350/this.span);
          return;
        }
        if(this.places.value===capeSportsId){
          const point=this.chart?.region?.capeSportsDistrict?.focus;
          if(point)this.frame(point[0],point[2],.5,.5,850/this.span);
          return;
        }
        const point=this.places.value==="lake-park"?this.chart?.region?.peninsulaLake?.focus:this.markers.find(m=>m.id===this.places.value)?.point;
        if(point)this.frame(point[0],point[2],.5,.5,1400/this.span);
      }else this.showSelection(true);
    },{signal});
    document.querySelector("#network-go")!.addEventListener("click",()=>{
      this.dialog.close();
      const id=this.planning&&this.places.value==="canal"&&this.outfall!==undefined?"canal-outlet-"+(this.outfall+1):this.places.value;
      const polygon=this.block?.district===id?this.block.polygon:this.prospect;
      openView(id==="garden-villas"?capeWaterfrontId:id,this.planning?polygon:undefined,this.address);
    },{signal});
    const pointers=new Map<number,readonly [number,number]>();
    const location=(e:PointerEvent|WheelEvent)=>{
      const box=this.canvas.getBoundingClientRect();
      return [(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height] as const;
    };
    const gesture=()=>{
      const [p,q]=pointers.values();
      return q?{x:(p[0]+q[0])/2,z:(p[1]+q[1])/2,d:Math.hypot(p[0]-q[0],p[1]-q[1])}:{x:p[0],z:p[1],d:0};
    };
    let moved=0;
    this.canvas.addEventListener("pointerdown",e=>{
      if(pointers.size>=2 || e.button!==0)return;
      if(!pointers.size)moved=0;else moved=1;
      pointers.set(e.pointerId,location(e));this.canvas.setPointerCapture(e.pointerId);
    },{signal});
    this.canvas.addEventListener("pointermove",e=>{
      if(!pointers.has(e.pointerId))return;
      const a=gesture();pointers.set(e.pointerId,location(e));const b=gesture();
      moved+=Math.hypot(a.x-b.x,a.z-b.z);
      this.frame(this.left+a.x*this.span,this.top+a.z*this.span,b.x,b.z,a.d&&b.d?a.d/b.d:1);
    },{signal});
    this.canvas.addEventListener("lostpointercapture",e=>pointers.delete(e.pointerId),{signal});
    this.canvas.addEventListener("pointerup",e=>{
      if(!pointers.delete(e.pointerId) || moved>.014)return;
      const [u,v]=location(e),x=this.left+u*this.span,z=this.top+v*this.span;
      if(this.planning){
        const drainage=this.chart?.region?.transit?.drainage,airport=this.chart?.region?.airports?.airports.find(a=>a.id==="airfield");
        const pick=Math.max(8,6*this.span/this.canvas.getBoundingClientRect().width);
        if(this.span<=700){
          let closest:WhiteCityAddress|undefined,best=pick;
          for(const address of this.addresses){
            const [px,,pz]=address.entrance,distance=Math.hypot(x-px,z-pz);
            if(distance<best){best=distance;closest=address;}
          }
          if(closest){this.selectAddress(closest.id,false);return;}
        }
        if(drainage&&nearCanal(drainage,x,z,pick,this.places.value==="canal")){
          const i=drainage.branches.findIndex(b=>Math.hypot(b.outlet[0]-x,b.outlet[2]-z)<pick);
          this.selectCanal(false,i>=0?i:undefined);this.draw();return;
        }
        if(airport){
          const dx=x-airport.center[0],dz=z-airport.center[2],c=Math.cos(airport.yaw),s=Math.sin(airport.yaw);
          if(Math.abs(dx*c-dz*s)<airport.length/2+pick && Math.abs(dx*s+dz*c)<airport.width/2+pick){
            this.selectAirfield(false);this.draw();return;
          }
        }
        const sports=this.chart?.region?.capeSportsDistrict;
        if(sports&&inside([x,z],sports.bounds)){
          this.selectBlock();this.places.value=capeSportsId;
          document.getElementById("plan-block-info")!.textContent=`${capeSportsName} · ${sports.garageSpaces} parking mesta u dve garaže`;
          this.draw();return;
        }
        const block=this.locateBlock?.(x,z);
        this.selectBlock(block);
        if(!block)this.places.value="peninsula";
        if(!block&&lakeReserveAt(this.chart?.region?.peninsulaLake,x,z))this.selectLake();
        else if(!block&&this.growth.checked){
          const use=growthUseAt(this.chart?.region?.peninsulaGrowth,x,z);
          if(use){
            this.prospect=[[x-65,z-65],[x+65,z-65],[x+65,z+65],[x-65,z+65]];
            const nearest=this.markers.filter(m=>m.kind==="city"&&[...this.places.options].some(o=>o.value===m.id&&!o.hidden))
              .sort((a,b)=>Math.hypot(a.point[0]-x,a.point[2]-z)-Math.hypot(b.point[0]-x,b.point[2]-z))[0];
            if(nearest)this.places.value=nearest.id;
            document.getElementById("plan-block-info")!.textContent="Planirano proširenje · "+growthUses[use-1]+". U 3D prikazu vidi se današnji teren.";
          }
        }
        this.draw();return;
      }
      let best=18*this.span/this.canvas.getBoundingClientRect().width,chosen:Marker|undefined;
      for(const m of this.markers){
        const d=Math.hypot(x-m.point[0],z-m.point[2]);
        if(d<best){best=d;chosen=m;}
      }
      if(!chosen){
        best=8*this.span/this.canvas.getBoundingClientRect().width;
        for(const route of this.routes)for(const road of route.roads){
          for(let i=1;i<road.points.length;i++){
            const d=segment(x,z,road.points[i-1],road.points[i]).distance;
            if(d<best){best=d;chosen=route;}
          }
        }
      }
      if(chosen){this.places.value=chosen.id;this.showSelection(false);}
    },{signal});
    this.canvas.addEventListener("wheel",e=>{
      e.preventDefault();const [x,z]=location(e);
      this.frame(this.left+x*this.span,this.top+z*this.span,x,z,Math.exp(e.deltaY*.002));
    },{signal,passive:false});
    for(const [id,factor] of [["in",.5],["out",2]] as const){
      document.querySelector("#network-zoom-"+id)!.addEventListener("click",()=>{
        const p=this.planning?undefined:this.markers.find(m=>m.id===this.places.value)?.point;
        this.frame(p?.[0]??this.left+this.span/2,p?.[2]??this.top+this.span/2,.5,.5,factor);
      },{signal});
    }
  }
  private frame(x:number,z:number,u:number,v:number,factor:number){
    this.span=Math.max(MAP_SIZE/(this.planning?64:16),Math.min(MAP_SIZE,this.span*factor));
    this.left=Math.max(WEST,Math.min(WEST+MAP_SIZE-this.span,x-u*this.span));
    this.top=Math.max(NORTH,Math.min(NORTH+MAP_SIZE-this.span,z-v*this.span));
    this.draw();
  }
  private showSelection(fit:boolean){
    const selected=this.routes.find(r=>r.id===this.places.value);
    this.itinerary.hidden=!selected;
    if(selected){
      const km=(selected.route.length/1000).toLocaleString("sr-Latn",{maximumFractionDigits:1});
      this.itinerary.textContent=selected.route.stops.join(" → ")+" · "+km+" km";
      if(fit){
        let west=Infinity,north=Infinity,east=-Infinity,south=-Infinity;
        for(const road of selected.roads)for(const [x,,z] of road.points){
          west=Math.min(west,x);north=Math.min(north,z);east=Math.max(east,x);south=Math.max(south,z);
        }
        this.frame((west+east)/2,(north+south)/2,.5,.5,1.20*Math.max(east-west,south-north)/this.span);
        return;
      }
    }
    this.draw();
  }
  setWorld(world:World,geology:Uint8Array){
    if(this.world===world)return;
    this.world=world;
    this.setChart(makeTransportChart(world,geology));
  }
  setChart(chart:TransportChart){
    this.chart=chart;this.relief=undefined;
    const {blocks,region}=chart;
    this.locateBlock=locatePlanBlock(blocks,new Set(chart.pilotDistricts));
    this.addresses=chart.addresses;
    this.address=undefined;this.addressSearch.value="";this.showAddresses();
    this.districts=Object.entries(whiteCityDistrictNames).flatMap(([id,name])=>{
      const addresses=this.addresses.filter(address=>address.district===id);
      if(!addresses.length)return [];
      const point=addresses.reduce<V3>((sum,{entrance})=>[
        sum[0]+entrance[0]/addresses.length,sum[1]+entrance[1]/addresses.length,sum[2]+entrance[2]/addresses.length
      ],[0,0,0]);
      return [{id,name,kind:"city" as const,point}];
    });
    const future=region?.peninsulaGrowth?.hectares??[];
    const ha=blocks.reduce((sum,b)=>sum+b.area,0)/10000;
    document.getElementById("plan-extent")!.textContent="Osnovni plan obuhvata "+blocks.length+" blokova ("+ha.toLocaleString("sr-Latn",{maximumFractionDigits:1})+" ha). "+(future.length?"Za sledeću fazu izdvojeno je još "+Math.round(future.reduce((s,h)=>s+h,0))+" ha.":"");
    this.growthPaths=[];
    this.block=undefined;
    document.querySelector<HTMLButtonElement>("#plan-view")!.disabled=!blocks.length;
    this.left=WEST;this.top=NORTH;this.span=MAP_SIZE;
    this.markers=chart.markers;
    this.routes=chart.routes;
    this.routeRoads=new Set(this.routes.flatMap(r=>r.route.roadIds));
    this.itinerary.hidden=true;
    this.places.replaceChildren();
    if(region?.roads.some(r=>r.motorway))this.places.add(new Option("A1 · panoramska vožnja","drive"));
    if(region?.islandRail?.lines.some(l=>l.structures?.includes("formation")))
      this.places.add(new Option("R1 · otvorena pruga","rail-line"));
    for(const m of this.markers)this.places.add(new Option(transportPlaceLabel(m),m.id));
    if(blocks.length)this.places.add(new Option("Južno poluostrvo · panorama","peninsula"));
    for(const d of this.districts)this.places.add(new Option(d.name,d.id));
    for(const p of chart.places)this.places.add(new Option(p.name,p.id));
    if(region?.peninsulaLake)this.places.add(new Option("Peninsula Lake","lake-park"));
    if(region?.capeCentralPark)this.places.add(new Option(capeCentralParkName,capeCentralParkId));
    if(region?.capeSportsDistrict)this.places.add(new Option(capeSportsName,capeSportsId));
    if(region?.capeWaterfront)this.places.add(new Option(capeWaterfrontName,capeWaterfrontId));
    if(region?.transit?.drainage?.branches.length)this.places.add(new Option("Kišni kanal · od slivnika do mora","canal"));
    const button=document.querySelector<HTMLButtonElement>("#network-view")!;
    button.disabled=!this.places.options.length;
    const layers={road:region?.roads.some(r=>r.motorway),highway:!!this.routes.length,regional:region?.islandRail?.lines.some(l=>l.kind==="regional"),
      branch:region?.islandRail?.lines.some(l=>l.id==="west-inlet"),
      lowerTerrace:region?.islandRail?.lines.some(l=>l.id==="lower-terrace"),
      works:region?.islandRail?.lines.some(l=>l.id==="works"),
      metro:region?.transit || region?.islandRail?.lines.some(l=>l.kind==="metro"),
      air:region?.airports?.routes.some(r=>r.flight),airports:region?.airports?.airports.length};
    for(const el of this.dialog.querySelectorAll<HTMLElement>("[data-network]"))el.hidden=!layers[el.dataset.network as keyof typeof layers];
    if(this.dialog.open&&this.planning&&blocks.length){this.openPlan();return;}
    this.setMode(false);
    if(this.dialog.open)this.draw();
  }
  enableTravel(ready:boolean){
    const go=document.querySelector<HTMLButtonElement>("#network-go")!;
    go.disabled=!ready;go.textContent=ready?"Otvori pogled":"Učitavanje 3D…";
  }
  findAddress(id:string){
    return this.addresses.find(address=>address.id===id);
  }
  open(routeId?:string|null){
    if(!this.chart || !this.places.options.length)return;
    if(this.planning){
      this.left=WEST;this.top=NORTH;this.span=MAP_SIZE;this.setMode(false);
    }
    if(!this.dialog.open)this.dialog.showModal();
    const route=this.routes.find(r=>r.route.id===routeId||r.id===routeId);
    if(route)this.places.value=route.id;
    this.showSelection(!!route);
  }
  private setMode(planning:boolean){
    this.planning=planning;
    this.dialog.classList.toggle("city-plan",planning);
    this.dialog.querySelector<HTMLElement>("#network-title")!.textContent=planning?"Plan grada i ostrva":"Saobraćaj ostrva";
    this.dialog.querySelector<HTMLElement>(".network-legend")!.hidden=planning;
    for(const id of ["plan-key","plan-block-info"])document.getElementById(id)!.hidden=!planning;
    const districts=new Set(this.chart?.blocks.map(b=>b.district));
    const planOnly=new Set(["lake-park",capeCentralParkId,capeSportsId,capeWaterfrontId,"peninsula","canal",...this.districts.map(d=>d.id),
      ...this.chart?.places.map(p=>p.id)??[]]);
    for(const opt of this.places.options)opt.hidden=planOnly.has(opt.value)?!planning:
      planning&&opt.value!=="airfield"&&opt.value!=="cape"&&!districts.has(opt.value);
    this.addressBox.hidden=!planning||!this.addresses.length;
    if(!planning){this.address=undefined;this.addressResults.value="";}
    if(!planning&&this.places.selectedOptions[0]?.hidden)this.places.selectedIndex=0;
    this.canvas.setAttribute("aria-label",planning?"Karta gradskih četvrti, ulica i adresa. Izaberi odredište ispod karte.":"Karta saobraćaja ostrva");
  }
  private selectBlock(block?:MappedBlock){
    this.address=undefined;this.addressResults.value="";
    this.block=block;this.prospect=undefined;this.outfall=undefined;
    const info=document.getElementById("plan-block-info")!;
    if(!block){info.textContent="Dodirni blok za namenu, površinu i prikaz u 3D.";return;}
    this.places.value=block.district;
    const floors=block.buildings.map(b=>b.floors);
    const range=floors.length?Math.min(...floors)===Math.max(...floors)?String(floors[0]):Math.min(...floors)+"–"+Math.max(...floors):"";
    const names:Record<string,string>={university:"Univerzitet",theater:"Pozorište",assembly:"Gradska skupština"};
    const institution=block.buildings.find(b=>names[b.family]);
    const name=institution?names[institution.family]:planUses[block.use]?.name??block.use;
    info.textContent=name+" · "+(block.area/10000).toLocaleString("sr-Latn",{maximumFractionDigits:2})+" ha · objekata "+floors.length+(range?" · spratnost "+range:"");
    if(floors.length&&block.area>0)info.textContent+=" · zauzetost "+Math.round(100*block.footprint/block.area)+"% · indeks izgrađenosti "+(block.grossFloorArea/block.area).toLocaleString("sr-Latn",{maximumFractionDigits:2});
    if(block.dwellings&&block.area>0)info.textContent+=" · "+Math.round(block.dwellings*10000/block.area)+" stanova/ha";
    const centre=this.chart?.centre;
    if(centre){
      const point: XZ=[(block.west+block.east)/2,(block.north+block.south)/2];
      const belt={core:"Uži centar",urban:"Širi stambeni pojas",outer:"Gradski obod"}[metroBand(centre,point)];
      const distance=Math.hypot(point[0]-centre[0],point[1]-centre[1])/1000;
      info.textContent+=" · "+belt+" · "+distance.toLocaleString("sr-Latn",{maximumFractionDigits:1})+" km od glavnog tornja";
    }
  }
  private selectLake(){
    this.block=undefined;this.places.value="lake-park";
    document.getElementById("plan-block-info")!.textContent="Jezerski park · prirodna obala i pojas bez novih građevinskih parcela.";
  }
  private selectUrbanPlace(id:string){
    const place=this.chart?.places.find(p=>p.id===id);
    if(!place)return false;
    this.selectBlock(place.block);this.places.value=place.id;
    this.frame(place.point[0],place.point[1],.5,.5,620/this.span);
    return true;
  }
  private selectCanal(fit:boolean,outfall?:number){
    const d=this.chart?.region?.transit?.drainage;
    if(!d?.branches.length)return;
    this.block=undefined;this.prospect=undefined;this.outfall=outfall;this.places.value="canal";
    document.getElementById("plan-block-info")!.textContent=outfall===undefined?
      canalDescription(d)+" Strelice pokazuju smer toka, a isprekidana linija podzemni deo.":
      "Obalni ispust · ovde kišnica iz poslednjeg basena kroz podzemni kolektor stiže u more.";
    if(fit){
      const points=canalPoints(d),xs=points.map(p=>p[0]),zs=points.map(p=>p[2]);
      const w=Math.min(...xs),e=Math.max(...xs),n=Math.min(...zs),s=Math.max(...zs);
      this.frame((w+e)/2,(n+s)/2,.5,.5,1.25*Math.max(160,e-w,s-n)/this.span);
    }
  }
  private selectAirfield(fit:boolean){
    const a=this.chart?.region?.airports?.airports.find(a=>a.id==="airfield");
    if(!a)return;
    this.block=undefined;this.prospect=undefined;this.places.value=a.id;
    const centre=this.chart?.centre,distance=centre?Math.hypot(centre[0]-a.center[0],centre[1]-a.center[2])/1000:0;
    document.getElementById("plan-block-info")!.textContent=a.name+" · pista "+a.length+" m"+
      (distance?" · "+distance.toLocaleString("sr-Latn",{maximumFractionDigits:1})+" km od poslovnog centra":"")+". Prilazni put završava se kod terminala.";
    if(fit)this.frame(a.center[0],a.center[2],.5,.5,Math.max(900,a.length*1.7)/this.span);
  }
  private showAddresses(){
    const words=this.addressSearch.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches=this.addresses.filter(({number,streetName,district,landmark})=>{
      const name=(streetName+" "+whiteCityDistrictNames[district]+" "+(landmark??"")).toLowerCase();
      return words.every(word=>/^\d+$/.test(word)?String(number).startsWith(word):name.includes(word));
    });
    const options=matches.map(({id,label,landmark})=>new Option(landmark?landmark+" · "+label:label,id));
    this.addressResults.replaceChildren(new Option(matches.length?matches.length+" · Izaberi adresu":"Nema pronađenih adresa",""),...options);
    this.addressResults.disabled=!matches.length;
    if(this.address)this.addressResults.value=this.address.id;
  }
  private selectAddress(id?:string,fit=true){
    const address=id&&this.findAddress(id);
    if(!address)return false;
    this.selectBlock();this.address=address;
    this.places.value=address.district;
    this.showAddresses();
    if(this.addressResults.value!==address.id){this.addressSearch.value="";this.showAddresses();}
    document.getElementById("plan-block-info")!.textContent=
      [address.landmark,address.label,whiteCityDistrictNames[address.district],whiteCityName].filter(Boolean).join(" · ");
    if(fit)this.frame(address.entrance[0],address.entrance[2],.5,.5,400/this.span);
    else this.draw();
    return true;
  }
  private selectWhiteCity(id:string){
    if(id==="white-city")id="cape";
    const spot=this.districts.find(d=>d.id===id);
    const addresses=spot?this.addresses.filter(a=>a.district===id):id==="cape"?this.addresses:[];
    if(!addresses.length)return false;
    this.places.value=id;
    const xs=addresses.map(a=>a.entrance[0]),zs=addresses.map(a=>a.entrance[2]);
    const w=Math.min(...xs),e=Math.max(...xs),n=Math.min(...zs),s=Math.max(...zs);
    document.getElementById("plan-block-info")!.textContent=(spot?.name??whiteCityName)+" · "+addresses.length+" adresa";
    this.frame((w+e)/2,(n+s)/2,.5,.5,Math.max(430,1.22*Math.max(e-w,s-n))/this.span);
    return true;
  }
  private selectWaterfront(id:string){
    const point=this.chart?.region?.capeWaterfront?.focus;
    if(id!==capeWaterfrontId||!point)return false;
    this.places.value=id;
    document.getElementById("plan-block-info")!.textContent=capeWaterfrontName+" · "+whiteCityName;
    this.frame(point[0],point[2],.5,.5,1200/this.span);
    return true;
  }
  openPlan(feature?:string|null){
    const blocks=this.chart?.blocks;
    if(!blocks?.length)return;
    this.setMode(true);this.itinerary.hidden=true;this.selectBlock();this.places.value="peninsula";
    if(!this.dialog.open)this.dialog.showModal();
    if(feature&&(this.selectAddress(feature)||this.selectWhiteCity(feature)||this.selectWaterfront(feature)))return;
    if(feature==="canal"&&this.chart?.region?.transit?.drainage?.branches.length){this.selectCanal(true);return;}
    if(feature==="airfield"&&this.chart?.region?.airports?.airports.some(a=>a.id===feature)){this.selectAirfield(true);return;}
    if(feature&&this.selectUrbanPlace(feature))return;
    const a=this.chart?.region?.airports?.airports.find(a=>a.id==="airfield");
    const ends=a?[airportPoint(a,-a.length/2,0),airportPoint(a,a.length/2,0)]:[];
    const xs=ends.map(p=>p[0]),zs=ends.map(p=>p[2]);
    const west=Math.min(...blocks.map(b=>b.west),...xs),east=Math.max(...blocks.map(b=>b.east),...xs);
    const north=Math.min(...blocks.map(b=>b.north),...zs),south=Math.max(...blocks.map(b=>b.south),...zs);
    this.frame((west+east)/2,(north+south)/2,.5,.5,1.22*Math.max(east-west,south-north)/this.span);
  }
  private draw(){
    const chart=this.chart;
    if(!chart)return;
    const r=chart.region;
    this.dialog.classList.toggle("drainage-detail",this.planning&&this.places.value==="canal");
    this.relief??=reliefMap(chart.relief);
    const size=this.canvas.width,scale=size/this.span,ctx=this.canvas.getContext("2d")!;
    const px=size/(this.canvas.getBoundingClientRect().width||size);
    const xy=(p:V3)=>[(p[0]-this.left)*scale,(p[2]-this.top)*scale] as const;
    const texel=this.relief.width/MAP_SIZE;
    ctx.drawImage(this.relief,(this.left-WEST)*texel,(this.top-NORTH)*texel,this.span*texel,this.span*texel,0,0,size,size);
    document.querySelector<HTMLButtonElement>("#network-zoom-in")!.disabled=this.span<=MAP_SIZE/(this.planning?64:16);
    document.querySelector<HTMLButtonElement>("#network-zoom-out")!.disabled=this.span>=MAP_SIZE;
    function path(points:V3[],color:string,width:number){
      if(points.length<2)return;
      ctx.beginPath();ctx.moveTo(...xy(points[0]));
      for(let i=1;i<points.length;i++)ctx.lineTo(...xy(points[i]));
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    ctx.lineJoin="round";ctx.lineCap="round";ctx.setLineDash([]);
    const selectedRoute=this.planning?undefined:this.routes.find(route=>route.id===this.places.value);
    if(this.planning){
      const plan=r?.peninsulaGrowth;
      if(this.growth.checked&&plan){
        if(!this.growthPaths.length)this.growthPaths=growthDrawing(plan);
        drawGrowth(ctx,this.growthPaths,scale,this.left,this.top,px);
      }
      document.getElementById("growth-uses")!.hidden=!this.growth.checked;
      const fill=(polygon:XZ[],color:string,stroke=false)=>{
        ctx.beginPath();polygon.forEach(([x,z],i)=>i?ctx.lineTo((x-this.left)*scale,(z-this.top)*scale):ctx.moveTo((x-this.left)*scale,(z-this.top)*scale));
        ctx.closePath();ctx.fillStyle=color;ctx.fill();
        if(stroke){ctx.strokeStyle="#193d43";ctx.lineWidth=2*px;ctx.stroke();}
      };
      if(r?.peninsulaLake){
        fill(r.peninsulaLake.boundary,planUses.lakeside.color,this.places.value==="lake-park");
        fill(r.peninsulaLake.shore,"#a8ced9");
      }
      const park=r?.capeCentralPark;
      if(park){
        fill(park.boundary,"#91b284",this.places.value===capeCentralParkId);
        fill(park.shoreline,"#8ebfc9");
        for(const walk of park.walks)if(!walk.paved)path(walk.points,"#e6dbbd",Math.max(walk.width*scale,.9*px));
      }
      for(const b of chart.blocks){
        if(b.east<this.left||b.south<this.top||b.west>this.left+this.span||b.north>this.top+this.span)continue;
        fill(b.polygon,planUses[b.use]?.color??paper,b===this.block);
        if(this.outlines.checked)for(const building of b.buildings)for(const outline of building.outlines)fill(outline,"#57554be6");
      }
      for(const court of r?.gardenCourts??[]){
        fill(court.boundary,"#82ac77");
        for(const walk of court.paths)fill(walk,"#e9e1cf");
        if(court.playground)fill(court.playground,"#bd7966");
        if(court.square)fill(court.square,"#b3b2a5");
      }
      const sports=r?.capeSportsDistrict;
      if(sports){
        fill(sports.bounds,"#bdc3a3",this.places.value===capeSportsId);
        for(const polygon of sports.hardscape)fill(polygon,"#a6a595");
        path(sports.track,"#ad6351",Math.max(8.35*scale,.9*px));
        fill(sports.field,"#8bac75");
        for(const field of sports.trainingFields??[])fill(field,"#8bac75");
        if(sports.market)fill(sports.market,"#898e88");
        for(const stand of sports.stadium??[])fill(stand,"#737f82");
        if(sports.monument)fill(sports.monument,"#d5bf92");
        for(const court of sports.courts)fill(court,"#61888d");
        if(park)for(const walk of park.walks)if(walk.paved)path(walk.points,"#e6dbbd",Math.max(walk.width*scale,.9*px));
      }
      for(const reach of r?.transit?.reaches??[])fill(reach.outline,"#549aac");
      if(r&&this.outlines.checked&&this.span<1200){
        for(const court of r.blockCourts??[]){
          const b=chart.blocks[court.block];
          if(!b||b.east<this.left||b.south<this.top||b.west>this.left+this.span||b.north>this.top+this.span)continue;
          for(const bed of court.beds)fill(bed,"#99bb8d");
        }
        for(const alley of chart.alleys){
          const {from:a,to:b}=alley;
          if(Math.max(a[0],b[0])<this.left||Math.min(a[0],b[0])>this.left+this.span||
             Math.max(a[1],b[1])<this.top||Math.min(a[1],b[1])>this.top+this.span)continue;
          const color=alley.kind==="service"?"#87847e":"#e9e0ce";
          fill(alley.polygon,color);
          for(const bay of alley.bays??[])fill(bay,color);
        }
      }
      for(const a of r?.airports?.airports??[]){
        const d=airportDimensions(a.id==="airport",a.length);
        const rect=(l:number,h:number,lo:number,hi:number,color:string)=>fill(([[l,lo],[h,lo],[h,hi],[l,hi]] as XZ[]).map(([u,v])=>{const [x,,z]=airportPoint(a,u,v);return [x,z];}),color);
        rect(-a.length/2-45,a.length/2+45,-a.width/2-15,a.width/2+15,"#b9b4ad");
        rect(-d.apronHalf-7,d.apronHalf+7,0,d.back,"#b9b4ad");
        rect(-a.length/2,a.length/2,-a.width/2,a.width/2,"#6a6e6d");
      }
    }
    const roads=r?.roads??[];
    if(this.planning&&this.span<2500){
      for(const road of roads)if(isCityStreet(road.id))path(road.points,"#f2ede0",(road.width+2*cityWalkWidth(road))*scale);
    }
    for(const road of roads)if(!road.motorway&&!road.id.startsWith("ring-ramp-")&&!this.routeRoads.has(road.id))
      path(road.points,"#a29f86",this.planning?Math.max(1,road.width*scale):road.width>=10?1.7:.9);
    for(const road of roads)if(this.routeRoads.has(road.id))path(road.points,colors.highway,1.75*px);
    if(selectedRoute){
      for(const road of selectedRoute.roads)path(road.points,paper,5*px);
      for(const road of selectedRoute.roads)path(road.points,colors.highway,3*px);
    }
    const selectedNodes=new Set(selectedRoute?.roads.flatMap(road=>[road.from,road.to]));
    for(const road of roads)if(road.id.startsWith("ring-ramp-")){
      const joinsRoute=selectedNodes.has(road.from)||selectedNodes.has(road.to);
      path(road.points,colors.road,(joinsRoute?2.5:1.3)*px);
    }
    for(const road of roads)if(road.motorway&&!road.motorwayCode)path(road.points,colors.road,3*px);
    if(this.planning&&(this.address||this.places.value===capeWaterfrontId)){
      const streetName=this.address?.streetName??capeWaterfrontName,roadId=this.address?.roadId;
      for(const road of roads)if(road.id===roadId||whiteCityStreet(road)?.name===streetName)
        path(road.points,"#176370",Math.max(2*px,road.width*scale));
    }
    for(const line of r?.islandRail?.lines??[])
      path(line.points,colors[line.id==="works"?"works":line.id==="lower-terrace"?"lowerTerrace":line.singleTrack?"branch":line.kind],3);
    for(const reach of r?.transit?.reaches??[])path(reach.track,colors.metro,3);
    const airports=r?.airports;
    ctx.setLineDash([6,7]);
    for(const route of airports?.routes??[])if(!this.planning&&route.flight)path(route.flight.points,colors.air,2.4);
    ctx.setLineDash([]);
    const selection=this.markers.find(m=>m.id===this.places.value);
    const districts=this.planning&&this.span<2700?this.districts:[];
    const symbols=[...this.markers.filter(m=>m.kind!=="highway"),...this.routes,...districts].filter(m=>m!==selection);
    if(selection)symbols.push(selection);
    const extents:{x:number;y:number;width:number;height:number}[]=[
      {x:size-32*px,y:0,width:32*px,height:20*px},{x:0,y:size-26*px,width:49*px,height:26*px}];
    for(const m of symbols){
      const [x,y]=xy(m.point),selected=m===selection;
      if(m.kind==="highway"){
        const route=this.routes.find(r=>r.id===m.id)!;
        ctx.font="bold "+10*px+"px Arial, sans-serif";
        const label=route.route.code,w=ctx.measureText(label).width+6*px,h=13*px;
        ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,2*px);
        ctx.fillStyle=colors.highway;ctx.fill();ctx.strokeStyle=selected?"#152d36":paper;ctx.lineWidth=(selected?2:1)*px;ctx.stroke();
        ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.fillText(label,x,y+.5*px);ctx.textAlign="start";
        extents.push({x:x-w/2,y:y-h/2,width:w,height:h});
        continue;
      }
      const radius=px*(m.kind==="city"?2.3:m.kind==="air"?4.6:3.2);
      ctx.strokeStyle=selected?"#1c292d":paper;ctx.lineWidth=px*(selected?2:1.1);
      ctx.fillStyle=m.kind==="city"?"#474d46":colors[m.kind];
      ctx.beginPath();
      if(m.kind==="air"){ctx.moveTo(x,y-radius-1);ctx.lineTo(x+radius+1,y);ctx.lineTo(x,y+radius+1);ctx.lineTo(x-radius-1,y);ctx.closePath();}
      else ctx.arc(x,y,radius,0,Math.PI*2);
      ctx.fill();ctx.stroke();
    }
    const stops=this.markers.filter(m=>m.kind==="city"&&selectedRoute?.route.stops.includes(m.name));
    const labels=[...districts,...stops,...this.markers.filter(m=>m!==selection&&!stops.includes(m)&&
      (m.id==="cape"||m.id==="terraces"||this.planning&&m.kind==="city"||m.kind==="air"&&this.span<=MAP_SIZE/2))];
    for(const line of r?.islandRail?.lines??[])if(line.reservedStop){
      const point=line.points[line.reservedStop.index],[x,y]=xy(point);
      ctx.beginPath();ctx.arc(x,y,3.6*px,0,Math.PI*2);
      ctx.fillStyle=paper;ctx.fill();ctx.strokeStyle=colors.lowerTerrace;ctx.lineWidth=1.4*px;ctx.stroke();
      if(this.span<=MAP_SIZE/2)labels.push({point,name:line.reservedStop.name+" · Future stop",id:"bay-trail-reserve",kind:"regional"});
    }
    if(selection&&selection.kind!=="highway")labels.unshift(selection);
    if(this.planning&&this.span<=1400){
      const streetLabels=new Map<string,{point:V3;length:number}>();
      for(const road of roads){
        const street=whiteCityStreet(road);
        if(!street)continue;
        for(let i=1;i<road.points.length;i++){
          const a=road.points[i-1],b=road.points[i],length=Math.hypot(b[0]-a[0],b[2]-a[2]);
          const point:V3=[mix(a[0],b[0],.5),mix(a[1],b[1],.5),mix(a[2],b[2],.5)];
          const [x,y]=xy(point);
          if(x>=0&&y>=0&&x<=size&&y<=size&&length>(streetLabels.get(street.name)?.length??0))
            streetLabels.set(street.name,{point,length});
        }
      }
      for(const [name,{point}] of streetLabels)labels.push({id:name,name,point,kind:"road"});
    }
    if(this.planning&&this.span<=700)for(const address of this.addresses){
      const [x,y]=xy(address.entrance);
      if(x<0||y<0||x>size||y>size)continue;
      const selected=this.address===address;
      ctx.beginPath();ctx.arc(x,y,(selected?5:2.25)*px,0,Math.PI*2);
      ctx.fillStyle=selected?"#116675":"#433114";ctx.fill();
      ctx.strokeStyle=paper;ctx.lineWidth=(selected?2:1)*px;ctx.stroke();
      if(selected)labels.unshift({id:address.id,name:address.label,point:address.entrance,kind:"city"});
    }
    const font=11.5*px,margin=3*px;
    ctx.font="600 "+font+"px Arial, sans-serif";ctx.textBaseline="middle";
    for(const m of labels){
      const [x,y]=xy(m.point),w=ctx.measureText(m.name).width;
      if(x<0||y<0||x>size||y>size)continue;
      for(const [dx,dy] of [[8*px,-8*px],[-8*px-w,-8*px],[8*px,10*px],[-8*px-w,10*px]]){
        const left=Math.min(size-w-margin,Math.max(margin,x+dx)),top=Math.max(font,Math.min(size-font,y+dy));
        if(extents.some(r=>left<r.x+r.width+margin&&left+w+margin>r.x&&top-font*.55<r.y+r.height+margin&&top+font*.55+margin>r.y))continue;
        ctx.strokeStyle=paper;ctx.lineWidth=2.8*px;ctx.strokeText(m.name,left,top);
        ctx.fillStyle="#243534";ctx.fillText(m.name,left,top);
        extents.push({x:left,y:top-font*.55,width:w,height:font*1.1});break;
      }
    }
    const drainage=r?.transit?.drainage;
    if(this.planning&&drainage)drawCanal(ctx,drainage,xy,px,this.places.value==="canal");
    ctx.fillStyle="#294440";ctx.font=10*px+"px Arial, sans-serif";
    const metres=this.span>8000?1000:this.span>3000?500:this.span>1500?250:this.span>500?100:25;
    ctx.fillRect(8*px,size-8*px,metres*scale,1.8*px);ctx.fillText(metres===1000?"1 km":metres+" m",8*px,size-16*px);
    ctx.fillText("N ↑",size-24*px,12*px);
  }
}
