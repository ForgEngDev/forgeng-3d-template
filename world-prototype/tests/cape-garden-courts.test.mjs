import test from "node:test";
import assert from "node:assert/strict";
import {addCapeGardenCourt} from "../src/capeGardenCourts.ts";
import {capeCoreLocal,capeCorePoint} from "../src/capeCoreStreets.ts";
import {capeCoreWalkPatches,civicMeshes} from "../src/civicInfrastructure.ts";
import {civicBuildingFootprints} from "../src/civicBuildings.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {sitePoint} from "../src/townPlan.ts";
import {townCourtResidences} from "../src/townArchitecture.ts";
import {inside} from "../src/math.ts";

const at=(u,v)=>capeCorePoint(u,v,20), local=point=>capeCoreLocal([point[0],point[2]]);
const road=(id,a,b)=>({id,points:[a,b],width:7.2,sidewalkWidth:3.6});

test("garden courts put homes on both sidewalks and turn entrances toward opposite garage bays",()=>{
  const outer=road("garden-drive",at(0,-563.2),at(110,-563.2));
  const inner=road("vista",at(0,-463.2),at(110,-463.2));
  const cross=road("side-street",at(0,-463.2),at(0,-563.2));
  const models=[{family:"residential",width:17.4,depth:15,entry:[0,-7.34],exit:[0,-1],entryHeight:.35},
    {family:"garageRow",width:19.8,depth:6.5,entry:[-8.25,-3.16],exit:[0,-1],entryHeight:.35}];
  const world={region:{models,sites:[],walks:[],capeCoreAprons:[]},earthworks:[]};
  addCapeGardenCourt(world,0,1,9,101,outer,inner,cross,true,()=>20);
  const {sites,walks}=world.region,homes=sites.filter(s=>models[s.model].family==="residential"),
    garages=sites.filter(s=>models[s.model].family==="garageRow");
  const mid=(-563.2-463.2)/2;
  assert.equal(homes.filter(s=>s.frontStreet===outer.id).length,3);
  assert.equal(homes.filter(s=>s.frontStreet===inner.id).length,3);
  for(const street of [outer.id,inner.id]){
    const row=homes.filter(s=>s.frontStreet===street).map(s=>local(s.origin)[0]);
    for(let i=1;i<row.length;i++)assert.ok(row[i]-row[i-1]-models[0].width>=4.5-1e-8);
  }
  for(const s of homes){
    const [u,v]=local(s.origin),[eu,ev]=capeCoreLocal(sitePoint(s,...models[s.model].entry));
    assert.ok(Math.abs(eu-u)<.01&&Math.abs(ev-mid)<Math.abs(v-mid));
    const back=sitePoint(s,0,models[s.model].depth/2),[,edge]=capeCoreLocal(back);
    const street=s.frontStreet===outer.id?-563.2:-463.2;
    assert.ok(Math.abs(Math.abs(edge-street)-7.50)<.015);
    const start=walks[sites.indexOf(s)][0];
    assert.ok(Math.abs(start[1]-(s.origin[1]+models[s.model].entryHeight))<1e-8);
  }
  assert.ok(garages.length>=4&&garages.length%2===0);
  for(let i=0;i<garages.length;i+=2){
    const [a,b]=garages.slice(i,i+2),[u,v]=local(a.origin),[w,z]=local(b.origin);
    assert.ok(Math.abs(u-w)<.001&&Math.abs(z-v-(models[1].depth+.14))<.001);
    assert.ok(capeCoreLocal(sitePoint(a,0,-models[1].depth/2))[1]<v);
    assert.ok(capeCoreLocal(sitePoint(b,0,-models[1].depth/2))[1]>z);
  }
  assert.equal(cross.driveways.length,1);
  assert.ok(world.region.capeCoreAprons.length>0);
});

test("the vehicle apron is guarded along its drop and open along its approach",()=>{
  const slab=(x0,x1,z0,z1,a,b=a)=>[[x0,a,z0],[x1,a,z0],[x1,b,z1],[x0,b,z1]];
  const drives=[slab(0,10,0,4,10),slab(5,10,4,12,10,9.5)];
  const lowWalk=slab(0,5,4,12,8);
  const ground=(x,z)=>z<=4?10:x<=5?8:10-(z-4)*.5/8;
  const {layers,guardColliders}=civicMeshes({surface:ground},[],false,[lowWalk],[],
    undefined,undefined,[],undefined,[],undefined,drives,[[[0,10,4],[10,10,4],[0,-1]]]);
  const edge=guardColliders.filter(p=>Math.abs(p.center[2]-3.895)<.01);
  assert.ok(layers.roads.indices.length>0&&edge.some(p=>p.center[0]<5));
  assert.ok(edge.every(p=>p.center[0]<5),"rails must leave the level approach clear");
});

test("garden courtyard paving owns the recess and Park Road has a surveyed sidewalk to the edge of its asphalt",()=>{
  const outer=road("garden-drive",at(0,-563.2),at(106,-563.2));
  const inner=road("vista",at(0,-463.2),at(106,-463.2));
  const cross=road("side-street",inner.points[0],outer.points[0]);
  const park={...road("cape-waterfront-park-edge",inner.points[1],outer.points[1]),points:[inner.points[1],
    capeCorePoint(106,-513.2,18),outer.points[1]]};
  const models=[{family:"residential",width:17.4,depth:15,entry:[-4,-7.34],exit:[0,-1],entryHeight:.35,
    envelope:{plates:[[[-8.7,-1],[8.7,-1],[8.7,7.5],[-8.7,7.5]],
      [[-8.7,-7.5],[0,-7.5],[0,-1],[-8.7,-1]]]}},
    {family:"garageRow",width:19.8,depth:6.5,entry:[-8.25,-3.16],exit:[0,-1],entryHeight:.35}];
  const world={region:{models,sites:[],walks:[],capeCoreAprons:[]},earthworks:[]};
  addCapeGardenCourt(world,0,1,9,98.95,outer,inner,cross,true,()=>20,undefined,undefined,park);
  const floor=walkFromGrid(packCityWalk(capeCoreWalkPatches(world.region.capeCoreAprons)),true);
  const home=world.region.sites.find(s=>s.model===0),point=sitePoint(home,4,-3);
  assert.ok(Math.abs(floor(...point)-(home.origin[1]+.35))<1e-8);
  assert.ok(civicBuildingFootprints(world).every(p=>!inside(point,p)),"a courtyard is outside the building cut");
  for(const u of [100.72,101.4,102.38]){
    const [x,,z]=at(u,-513.2);
    assert.ok(Math.abs(floor(x,z)-18.15)<1e-8,"paving uses the park road break in grade across its entire width");
  }
});

test("the sole ground entrance of each court residence faces the garage, including the door inside the U",()=>{
  const models=townCourtResidences(42);
  assert.equal(models.length,4);
  for(const model of models){
    const leaves=model.near.filter(p=>p.id.startsWith("open-leaf/L0:"));
    const doors=new Set(leaves.map(p=>p.id.split(":opening")[0]));
    assert.equal(doors.size,1);
    assert.deepEqual(model.exit,[0,-1]);
    assert.equal(model.near.filter(p=>p.id.endsWith(":infill")).length,2);
  }
  const u=models[0],[x,z]=u.entry;
  assert.ok(z>-u.depth/2+5,"the entrance sits at the back of the recess");
  assert.ok(!u.envelope.plates.some(plate=>inside([x,-u.depth/2+.5],plate)),"the center stays open to the garages");
  assert.ok(u.envelope.plates.some(plate=>inside([x+3.1,-u.depth/2+.5],plate)));
  assert.ok(u.envelope.plates.some(plate=>inside([x-3.1,-u.depth/2+.5],plate)));
});

test("a U-shaped courtyard meets the garage terrace at the same grade without a guard across the entrance",()=>{
  const y=(u,v)=>20+.025*u+.13*(v+513.2);
  const p=(u,v)=>capeCorePoint(u,v,y(u,v));
  const outer=road("garden-drive",p(0,-563.2),p(110,-563.2));
  const inner=road("vista",p(0,-463.2),p(110,-463.2));
  const west=road("west",inner.points[0],outer.points[0]);
  const east=road("east",inner.points[1],outer.points[1]);
  const base={family:"residential",width:17.4,depth:15,entry:[.6,-1.04],exit:[0,-1],entryHeight:.35};
  const plates=[[[-8.7,-7.5],[-2.1,-7.5],[-2.1,-1.2],[-8.7,-1.2]],
    [[-8.7,-1.2],[8.7,-1.2],[8.7,7.5],[-8.7,7.5]]];
  const models=[{...base,envelope:{plates:[...plates,[[3.3,-7.5],[8.7,-7.5],[8.7,-1.2],[3.3,-1.2]]]}},
    {...base,entry:[-4,-7.34],envelope:{plates}}, {family:"garageRow",width:19.8,depth:6.5,entry:[-8.25,-3.16],exit:[0,-1],entryHeight:.35}];
  const world={region:{models,sites:[],walks:[],capeCoreAprons:[]},earthworks:[]};
  addCapeGardenCourt(world,0,2,9,101,outer,inner,west,true,y,east);
  const {capeCoreAprons,sites}=world.region;
  const streetSlabs=[[-563.2,1],[-463.2,-1]].map(([v,side])=>
    [[9,3.6],[101,3.6],[101,7.2],[9,7.2]].map(([u,setback])=>capeCorePoint(u,v+side*setback,y(u,v)+.15)));
  const paved=[...capeCoreAprons,...streetSlabs];
  const floor=walkFromGrid(packCityWalk(capeCoreWalkPatches(paved)),true);
  const {guardColliders}=civicMeshes({surface:(x,z)=>y(...capeCoreLocal([x,z]))},[],false,paved);
  for(const home of sites.filter(s=>s.model===0)){
    const level=home.origin[1]+base.entryHeight;
    for(let zLocal=-9;zLocal<-1.22;zLocal+=.05){
      const [x,z]=sitePoint(home,base.entry[0],zLocal),height=floor(x,z);
      assert.ok(Math.abs(height-level)<.001,"the patio and the terrace share the threshold level");
      const blocking=guardColliders.find(({center,size,yaw})=>{
        const dx=x-center[0],dz=z-center[2],c=Math.cos(yaw),s=Math.sin(yaw);
        return Math.abs(dx*c+dz*s)<=size[0]/2+.28&&Math.abs(-dx*s+dz*c)<=size[2]/2+.28;
      });
      assert.equal(blocking,undefined,`no fence crosses the walking line at ${home.civicParcel} ${zLocal}`);
    }
  }
});

test("sloping courts join both public roads and every bay, with level pedestrian treads",()=>{
  const y=(u,v)=>20+.07*u+.08*(v+513.2);
  const p=(u,v)=>capeCorePoint(u,v,y(u,v));
  const outer=road("garden-drive",p(0,-563.2),p(110,-563.2));
  const inner=road("vista",p(0,-463.2),p(110,-463.2));
  const west=road("west",inner.points[0],outer.points[0]);
  const east=road("east",inner.points[1],outer.points[1]);
  const models=[{family:"residential",width:17.4,depth:15,entry:[0,-7.34],exit:[0,-1],entryHeight:.35},
    {family:"garageRow",width:19.8,depth:6.5,entry:[-8.25,-3.16],exit:[0,-1],entryHeight:.35}];
  const world={region:{models,sites:[],walks:[],capeCoreAprons:[]},earthworks:[]};
  addCapeGardenCourt(world,0,1,9,101,outer,inner,west,true,y,east);
  const {capeCourtDrives,capeCoreAprons,capeCourtMarkings,sites}=world.region;
  const surface=outlines=>walkFromGrid(packCityWalk(capeCoreWalkPatches(outlines)),true);
  const asphalt=surface(capeCourtDrives),foot=surface(capeCoreAprons);
  const sample=(get,u,v)=>{const [x,,z]=at(u,v);return get(x,z);};
  function sweep(a,b,offset=[0,0]){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(length/.10);
    let before;
    for(let i=0;i<=n;i++){
      const height=sample(asphalt,a[0]+(b[0]-a[0])*i/n+offset[0],a[1]+(b[1]-a[1])*i/n+offset[1]);
      assert.ok(height>0,"vehicle footprint leaves the asphalt");
      if(i)assert.ok(Math.abs(height-before)<=.19*length/n+1e-5,"vehicle route has a jump or steep break");
      before=height;
    }
  }
  const mid=-513.2;
  const garageRows=sites.filter(s=>s.model===1&&local(s.origin)[1]<mid);
  const outerV=Math.min(...capeCourtDrives.flatMap(outline=>outline.map(p=>local(p)[1])));
  const lowerLandings=capeCoreAprons.filter(outline=>{
    const [a,b,c]=outline.map(local);
    return Math.abs(b[0]-a[0]-1.35)<.001&&Math.abs(c[1]-outerV)<.001&&Math.abs(c[1]-a[1]-2.10)<.001;
  });
  assert.equal(lowerLandings.length,garageRows.length,"one stair on the lower side of every garage pair");
  for(let i=1;i<garageRows.length;i++){
    const a=garageRows[i-1],b=garageRows[i],end=local(a.origin)[0]+9.9,start=local(b.origin)[0]-9.9;
    for(const [f,s] of [[.25,a],[.75,b]]){
      const height=sample(foot,end+(start-end)*f,mid);
      assert.ok(Math.abs(height-s.origin[1]-.35)<.001,"the inter-garage strip meets its own foundation");
    }
    for(const side of [-1,1]){
      const u=(end+start)/2,v=mid+side*6.57;
      assert.ok(Math.abs(sample(foot,u,v)-sample(asphalt,u,v))<.001,"the joint closes before the driveway");
      assert.ok(Math.abs(sample(asphalt,u-.01,v+.2*side)-sample(asphalt,u+.01,v+.2*side))<.03,
        "no retaining edge extends into the apron");
    }
  }
  const {layers}=civicMeshes({surface:()=>20},[],false,capeCoreAprons,[],undefined,undefined,[],undefined,[],undefined,
    capeCourtDrives,[],capeCourtMarkings);
  assert.ok(capeCourtMarkings.length>0&&layers.cityCrossings.indices.length>0);
  const paint=layers.cityCrossings.positions;
  let painted=0;
  for(let i=0;i<paint.length;i+=3){
    const [u,v]=capeCoreLocal([paint[i],paint[i+2]]);
    if(u<0||u>110||v<mid-20||v>mid+20)continue;
    const floor=asphalt(paint[i],paint[i+2],paint[i+1]);
    assert.ok(Math.abs(paint[i+1]-floor-.014)<.001,"paint lies flush with the sloped road surface");
    painted++;
  }
  assert.ok(painted>0);
  for(const [side,r,u] of [[1,west,3.6],[-1,east,106.4]]){
    assert.equal(r.driveways.length,1);
    for(const dv of [-.95,0,.95]){
      sweep([u,mid],[u+side*7.7,mid],[0,dv]);
      assert.ok(Math.abs(sample(asphalt,u,mid+dv)-y(u-side*3.6,mid+dv))<.001);
    }
  }
  for(const side of [-1,1]){
    const lane=mid+side*(6.57+6.05+2.9);
    for(const dv of [-.95,0,.95])sweep([12,lane],[98,lane],[0,dv]);
    for(const u of [12,98])for(const du of [-.95,0,.95])sweep([u,mid],[u,lane],[du,0]);
    for(const bay of sites.filter(s=>s.model===1&&Math.sign(local(s.origin)[1]-mid)===side)){
      const [u]=local(bay.origin),floor=bay.origin[1]+models[1].entryHeight;
      for(const position of [-8.25,-4.95,-1.65,1.65,4.95,8.25])for(const du of [-.95,0,.95]){
        const doorU=u+position+du,doorV=mid+side*6.53;
        sweep([doorU,lane],[doorU,doorV]);
        assert.ok(Math.abs(sample(asphalt,doorU,doorV)-floor)<.001);
        assert.ok(Math.abs(sample(asphalt,doorU,doorV+side*.65)-floor)<.001);
      }
    }
  }
  for(const home of sites.filter(s=>s.model===0)){
    const [u,v]=capeCoreLocal(sitePoint(home,...models[0].entry)),floor=home.origin[1]+models[0].entryHeight;
    const side=Math.sign(v-mid);
    for(const du of [-.65,0,.65])for(const dv of [-4,-2,-.4])
      assert.ok(Math.abs(sample(foot,u+du,v+side*dv)-floor)<.01,"the landing should stay level through the entrance");
    assert.equal(Math.sign(floor-y(u,mid)),side);
  }
  for(const [street,side,v] of [[outer,-1,-563.2],[inner,1,-463.2]]){
    const [a,b]=sites.filter(s=>s.model===0&&s.frontStreet===street.id).map(s=>local(s.origin)[0]);
    const u=a+models[0].width/2+.2;
    assert.ok(u<b-models[0].width/2);
    const front=v-side*7.5,face=front-side*models[0].depth;
    assert.ok(Math.abs(sample(foot,u,front+side*.025)-sample(foot,u,front-side*.025))<.015);
    assert.ok(Math.abs(sample(foot,u,face+side*.025)-sample(foot,u,face-side*.025))<.015,
      "the passage joins the courtyard without a step at the rear wall");
  }
});
