import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {capeCorePoint as at,capeCoreYaw} from "./capeCoreStreets.ts";
import {addCapeSportsInterchange,capeSportsRampTerminals} from "./capeSportsInterchange.ts";
import {formedPad,smoothSportsRoad as smooth,sportsLevel as level,sportsPolygon as rect} from "./capeSportsDistrict.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {grade} from "./math.ts";
import type {SignPanel} from "./motorwaySign.ts";

const stone="#d2c9b5",metal="#4c646d",concrete="#aeb3ad",seat="#4a717f";
const xz=([x,,z]:V3):XZ=>[x,z];

export function applyCapeSportsExpansion(world:World){
  const region=world.region,district=region?.capeSportsDistrict,park=region?.capeCentralPark;
  if(!region||!district||!park||district.stadium)return;
  const motorwayAccess=addCapeSportsInterchange(world);
  const add=(id:string,kind:BuildingPart["kind"],u:number,v:number,y:number,size:V3,options:Partial<BuildingPart>={})=>
    region.furniture.push({id:`cape-sports-${id}`,kind,variant:0,center:at(u,v,y),size,yaw:capeCoreYaw,...options});
  const pad=(id:string,u0:number,u1:number,v0:number,v1:number,y:number,blend=14)=>
    world.earthworks.push(formedPad(id,u0,u1,v0,v1,y,blend));
  const plaza=(u0:number,u1:number,v0:number,v1:number)=>region.plazas.push(rect(u0,u1,v0,v1));
  const sign=(id:string,label:string,detail:string,u:number,v:number,y:number,yaw=capeCoreYaw+Math.PI/2)=>
    add(id,"frame",u,v,y,[Math.min(8.7,label.length*.37),.88,.075],{tint:stone,yaw,signFace:{kind:"station",label,detail}} as Partial<SignPanel>);
  const road=(id:string,from:string,to:string,points:V3[],width=7.4)=>{
    region.roads.push({id,from,to,points,width,sidewalkWidth:2.65,markCentreLine:true,
      surveyedSidewalk:id.startsWith("cape-")&&points.length===2,maxGrade:Math.max(...points.slice(1).map((b,i)=>grade(points[i],b)))});
    world.earthworks.push({id,kind:"road",points,halfWidth:width/2+2.65,pavementPriority:width/2+2.4,
      pavementHalfWidth:width/2+2.4,blend:14,surfaceStep:2,operation:"cut-fill"});
  };
  const walk=(id:string,points:V3[],width=4.4)=>{
    park.walks.push({points,width,paved:true});
    world.earthworks.push({id:`cape-sports-${id}`,kind:"road",points,halfWidth:width/2+.6,pavementPriority:width/2+.2,
      blend:10,surfaceStep:2,operation:"cut-fill"});
  };

  // Four covered stands leave the corners open for concourse access and sightlines.
  region.furniture=region.furniture.filter(p=>!/^cape-sports-(stand-|field-light-|field-lamp-)/.test(p.id));
  pad("stadium-platform",539,673,-609,-416,20,10);
  pad("stadium-south-platform",569,642,-424,-395,20,5);
  district.stadium=[rect(543,558,-557,-441),rect(652,668,-557,-441),rect(571,639,-411,-397),rect(571,639,-601,-587)];
  district.hardscape.push(...district.stadium);
  plaza(536,544,-572,-426);plaza(667,674,-572,-426);
  plaza(542,663,-581,-573);plaza(542,663,-424,-415);
  plaza(542,554,-596,-550);plaza(542,554,-450,-409);
  plaza(646,669,-588,-570);plaza(646,669,-428,-410);
  plaza(571,639,-605,-601);plaza(571,639,-397,-392);
  const stands=[
    {name:"west",u:558,v:-499,facing:0,span:116,bays:7},
    {name:"east",u:652,v:-499,facing:Math.PI,span:116,bays:7},
    {name:"south",u:605,v:-411,facing:-Math.PI/2,span:68,bays:4},
    {name:"north",u:605,v:-587,facing:Math.PI/2,span:68,bays:4},
  ];
  for(const {name,u,v,facing,span,bays} of stands){
    const c=Math.cos(facing),s=Math.sin(facing),yaw=capeCoreYaw+facing;
    const put=(id:string,kind:BuildingPart["kind"],inward:number,along:number,height:number,size:V3,options:Partial<BuildingPart>)=>
      add(`stadium-${name}-${id}`,kind,u+inward*c-along*s,v+inward*s+along*c,20+height,size,{yaw,...options});
    const bay=span/bays;
    for(let b=0;b<bays;b++){
      const along=(b+.5)*bay-span/2;
      for(let r=0;r<11;r++){
        const front=-3-r*.88,top=.48+r*.45;
        put(`tier-${b}-${r}`,"stairs",front-.44,along,top*.5,[.88,top,bay-1.55],{tint:concrete});
        put(`seats-${b}-${r}`,"frame",front-.58,along,top+.22,[.34,.42,bay-2.04],{tint:b%3===1?"#b7884b":seat});
      }
      put(`end-cap-${b}`,"wall",-12.6,along,2.55,[.30,4.8,bay-1.55],{tint:stone});
      put(`front-rail-${b}`,"railing",-2.15,along,.48,[.09,.96,bay-1.72],{tint:metal});
    }
    for(let b=0;b<=bays;b++){
      const along=b*bay-span/2;
      if(b>0&&b<bays)for(let step=0;step<33;step++)put(`aisle-${b}-${step}`,"stairs",-3-(step+.5)*.88/3,along,
        .08+step*.15,[.88/3,.16,1.52],{tint:"#ddd6c7"});
      put(`roof-post-${b}`,"column",-13.05,along,5.65,[.53,11.3,.58],{tint:metal});
      put(`roof-rib-${b}`,"beam",-6.95,along,10.65,[13.2,.62,.42],{tint:metal,shearYx:.15});
    }
    put("roof","roofing",-6.98,0,11.10,[13.4,.42,span+.8],{tint:"#a5b0b0",shearYx:.15});
    put("fascia","beam",-.29,0,12.10,[.27,.54,span+.85],{tint:metal});
    put("rear-rail","railing",-13.05,0,5.30,[.12,1.02,span],{tint:metal});
  }
  for(const u of [548,661])for(const v of [-576,-423]){
    add(`stadium-light-pole-${u}-${v}`,"column",u,v,30,[.56,20,.56],{shape:"roundColumn",tint:metal});
    add(`stadium-light-bank-${u}-${v}`,"frame",u,v,40.25,[3.4,1.16,.36],{tint:metal,yaw:capeCoreYaw+(u<600?0:Math.PI)});
    for(let n=-2;n<=2;n++)add(`stadium-light-lens-${u}-${v}-${n}`,"frame",u+n*.57,v+.22,40.25,[.44,.8,.11],{tint:"#e0dbca"});
  }
  for(const v of [-550,-449]){
    const back=v+Math.sign(v+499.5)*1.75;
    for(const u of [601.34,608.66]){
      add(`stadium-goal-${v}-${u}`,"column",u,v,21.22,[.12,2.44,.12],{tint:"#f3eee0"});
      add(`stadium-net-support-${v}-${u}`,"frame",u,back,20.88,[.045,1.76,.045],{tint:"#b8c0b9"});
    }
    add(`stadium-goal-crossbar-${v}`,"beam",605,v,22.44,[7.44,.12,.12],{tint:"#f3eee0"});
    for(let k=0;k<=16;k++)add(`stadium-net-u-${v}-${k}`,"frame",601.34+k*7.32/16,back,20.86,[.024,1.72,.024],{tint:"#cdd0c5"});
    for(let k=1;k<=5;k++)add(`stadium-net-y-${v}-${k}`,"frame",605,back,20+k*.345,[7.32,.023,.023],{tint:"#cdd0c5"});
  }
  sign("stadium-name","CAPE STADIUM","Main concourse · Grandstands",544,-500,26.4);

  // Compact extension, with the slip-road collector between the training and retail areas.
  pad("training-terrace",515,642,-759,-650,21.10,25);
  pad("market-terrace",511,610,-924,-845,21.50,24);
  pad("monument-terrace",424,511,-1032,-976,19.80,24);
  const nodes=[
    {id:"cape-sports-node-6",v:-626,y:level(-626)},
    {id:"cape-sports-training",v:-718,y:21.10},
    {id:"cape-sports-collector",v:-810,y:21.16},
    {id:"cape-sports-market",v:-884,y:21.50},
    {id:"cape-sports-garden-return",v:-946,y:21.20},
    {id:"cape-sports-plaza",v:-966,y:21.05},
  ];
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1],b=nodes[i];
    road(`cape-sports-extension-${i}`,a.id,b.id,[at(498,a.v,a.y),at(498,b.v,b.y)]);
  }
  road("cape-sports-garden-turn-west","cape-sports-plaza","cape-sports-garden-west",[at(498,-966,21.05),at(481,-966,21.05)],6.5);
  road("cape-sports-garden-turn-south","cape-sports-garden-west","cape-sports-garden-south",[at(481,-966,21.05),at(481,-946,21.20)],6.5);
  road("cape-sports-garden-turn-east","cape-sports-garden-south","cape-sports-garden-return",[at(481,-946,21.20),at(498,-946,21.20)],6.5);
  if(motorwayAccess){
    const collector=at(640,-810,10.6),id="cape-sports-ramp-collector";
    road("cape-sports-highway-access","cape-sports-collector",id,[at(498,-810,21.16),collector],8.0);
    // The same rounded roadbed owns the approach asphalt and clips the slip
    // lane at the join. City kerb mitres would end before the clipped asphalt.
    for(const [key,terminal] of Object.entries(capeSportsRampTerminals))road(`sports-ramp-terminal-${key}`,id,terminal.id,[collector,terminal.point],7.0);
  }

  district.trainingFields=[rect(526,574,-744,-663),rect(581,629,-744,-663)];
  district.hardscape.push(...district.trainingFields);
  plaza(515,637,-754,-744);plaza(514,523,-747,-663);
  const line=(u:number,v:number,w:number,d:number)=>district.markings.push(rect(u-w/2,u+w/2,v-d/2,v+d/2));
  const crosswalk=(u:number,v:number)=>{for(let x=u-3.3;x<u+3.6;x+=.84)line(x,v,.42,3.3);};
  for(const [i,u] of [550,605].entries()){
    for(const v of [-739,-704,-669])line(u,v,42,.15);
    for(const side of [-1,1]){
      line(u+side*21,-704,.15,70);
      const v=-704+side*35;
      for(const p of [-2.5,2.5])add(`training-${i}-${side}-${p}`,"column",u+p,v,22.05,[.13,1.9,.13],{tint:stone});
      add(`training-${i}-${side}-goal`,"beam",u,v,23.06,[5.13,.13,.13],{tint:stone});
    }
  }
  crosswalk(498,-749);crosswalk(498,-875);
  plaza(502,518,-752,-746);plaza(502,531,-878,-872);

  // A public square fronts the market; the three retail entrances face the sidewalk.
  const marketU=563,marketV=-884,y=21.50;
  district.market=rect(531,596,-913,-851);
  district.hardscape.push(district.market);
  plaza(505,532,-912,-851);plaza(531,603,-922,-913);
  add("market-floor","foundation",marketU,marketV,y-.19,[65,.38,62],{tint:concrete});
  add("market-roof","roofing",marketU,marketV,y+10.30,[65.9,.65,62.9],{tint:metal});
  add("market-clerestory","wall",marketU+3,marketV,y+10.85,[41,1.25,40],{tint:"#688591"});
  add("market-clerestory-roof","roofing",marketU+3,marketV,y+11.6,[42,.30,41],{tint:concrete});
  add("market-back","wall",595.8,marketV,y+5.15,[.5,10.30,61.65],{tint:stone});
  for(const v of [-913,-851])add(`market-end-${v}`,"wall",marketU,v,y+5.15,[65,10.30,.48],{tint:stone});
  add("market-fascia","wall",531.1,marketV,y+8.45,[.45,3.45,62],{tint:stone});
  add("market-porch","roofing",527.5,marketV,y+4.65,[8.2,.36,55],{tint:metal});
  for(let j=0;j<=12;j++){
    const v=-912.5+j*4.75;
    add(`market-mullion-${j}`,"column",531,v,y+3.36,[.40,6.72,.15],{tint:metal});
    if(j%3===0)add(`market-post-${j}`,"column",524,v,y+2.24,[.44,4.48,.44],{tint:concrete});
    if(j%4!==2)add(`market-window-${j}`,"frame",531.05,v+2.35,y+2.15,[.19,4.30,4.52],{tint:"#65808a"});
    if(j<12)add(`market-upper-window-${j}`,"frame",531.05,v+2.35,y+5.64,[.19,2.06,4.52],{tint:"#55727e"});
  }
  sign("market-name","CAPE MARKET HALL","Shopping · Food court",530.8,marketV,y+8.64);

  // Two open stone-and-metal arches frame the headland and the sea beyond.
  const monumentU=467,monumentV=-1005,platform=19.80;
  district.monument=rect(433,504,-1031,-981);district.hardscape.push(district.monument);
  plaza(433,504,-1031,-981);
  for(const {v,w,h,d,tint} of [{v:monumentV,w:39,h:33,d:4.7,tint:stone},
    {v:monumentV-5,w:33,h:28,d:2.2,tint:"#b49b6d"}]){
    add(`freedom-arch-${v}`,"wall",monumentU,v,platform+4+h/2,[w,h,d],{shape:"arch",tint});
    for(const side of [-1,1]){
      const u=monumentU+side*.445*w;
      add(`freedom-foot-${v}-${side}`,"column",u,v,platform+2,[w*.11,4,d],{tint});
      add(`freedom-plinth-${v}-${side}`,"foundation",u,v,platform+.23,[w*.11+.9,.46,d+1.1],{tint:concrete});
    }
  }
  add("freedom-marker","paving",449,-988,platform+.62,[6.1,1.24,1.1],{tint:stone});
  sign("freedom-name","GATE OF NEW HORIZONS","A door to a new life",449,-987.39,platform+.85,capeCoreYaw);
  plaza(460,475,-1027,-981);
  walk("plaza-walk",smooth([at(501,-959,21.08),at(507,-972,20.86),at(500,-986,20.30),at(477,-990,platform),at(467,-1006,platform)]),5.2);
  walk("training-walk",smooth([at(554,-636,level(-636)),at(526,-644,20.95),at(518,-666,21.10),at(518,-710,21.10),at(517,-747,21.10),at(503,-749,21.12)]));
  walk("market-walk",smooth([at(503,-837,21.29),at(507,-845,21.35),at(507,-884,21.50),at(506,-922,21.35),at(506,-950,21.16),at(501,-959,21.08)]));
  walk("lookout-walk",smooth([at(475,-1023,platform),at(497,-1019,19.65),at(521,-1004,19.20),at(548,-988,17.95),
    at(566,-958,19.2),at(559,-932,21.0),at(545,-917,21.5)]),4.2);

  // Group shade trees around the entrances and preserve the open view through the arches.
  for(const [u,v] of [[460,-670],[463,-721],[452,-768],[453,-821],[454,-877],[447,-926],[437,-966],
    [423,-1015],[455,-1043],[497,-1040],[527,-1023],[557,-1008],[574,-982],[583,-947],
    [618,-909],[614,-868],[635,-845],[644,-776],[642,-697],[651,-657],[517,-781]]){
    for(const [du,dv] of [[0,0],[6,8],[-6,13],[10,18],[-5,-9],[4,-14]])region.trees.push(xz(at(u+du,v+dv,0)));
  }
  for(const v of [-647,-677,-704,-731,-771,-837,-860,-909,-933,-954])region.trees.push(xz(at(510,v,0)));
  for(const [u,v] of [[514,-899],[520,-867],[520,-743],[443,-1010],[489,-1012],[535,-1005]])
    add(`garden-seat-${u}-${v}`,"paving",u,v,(v<-980?platform:v<-840?21.50:21.10)+.22,[2.35,.44,.54],{tint:"#98866f"});
  district.bounds=rect(414,695,-1054,-252);
  district.focus=at(553,-646,20);
}
