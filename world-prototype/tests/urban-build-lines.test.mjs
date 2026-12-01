import assert from "node:assert/strict";
import test from "node:test";
import {fitUrbanBuildLines} from "../src/urbanBuildLines.ts";
import {usesStreetWall} from "../src/urbanFrontage.ts";

const road={id:"cape-apartment-street",from:"a",to:"b",width:8,points:[[0,18,0],[92,20,0]]};
const apartment={family:"residential",floors:4,width:10,depth:8,entry:[0,-4],exit:[0,-1]};
const house={...apartment,family:"house",floors:2};
function fixture(){
  const site={origin:[28,19,19],yaw:0,model:0,frontStreet:road.id,suburban:true};
  const detached={origin:[53,19,19],yaw:0,model:1,frontStreet:road.id,suburban:true};
  const walks=[28,53].map(x=>[[x,19,15],[x,19,14.3],[x,19,5]]);
  const pad={id:"cape-pad-3",kind:"pad",points:[[28,18.9,19]],halfWidth:5.85,halfDepth:4.85};
  const entry={id:"cape-entry-3",kind:"access",points:walks[0]};
  const world={roads:[],earthworks:[pad,entry],region:{roads:[road],models:[apartment,house],
    sites:[site,detached],walks,gardens:[],trees:[],furniture:[]}};
  return {site,detached,pad,entry,world};
}

test("apartments share the back-of-sidewalk building line while detached houses keep their front gardens",()=>{
  const {world,site,detached,pad,entry}=fixture();
  fitUrbanBuildLines(world);
  const sidewalk=4+3.2;
  assert.ok(Math.abs(site.origin[2]-4-sidewalk-.58)<1e-8);
  assert.equal(pad.points[0][2],site.origin[2]);
  assert.deepEqual(world.region.walks[0],entry.points);
  assert.equal(entry.points[1][2],sidewalk);
  assert.equal(detached.origin[2],19);
  assert.equal(usesStreetWall({...site,civicParcel:"C1"},apartment),false);
  assert.equal(usesStreetWall({...site,frontStreet:"vip-bay-road"},apartment),false);
});

test("an apartment cannot be moved across a protected route or onto another building or planting bed",()=>{
  for(const obstacle of ["rail","road","building","bed"]){
    const {world,site,detached}=fixture();
    if(obstacle==="rail")world.region.islandRail={stations:[],lines:[{points:[[0,17,9],[92,17,9]]}]};
    if(obstacle==="road")world.roads.push({...road,id:"A1-ramp",width:5,points:[[0,18,10],[92,18,10]]});
    if(obstacle==="building")detached.origin=[28,19,9];
    if(obstacle==="bed")world.region.gardens.push([[23,8],[33,8],[33,10],[23,10]]);
    fitUrbanBuildLines(world);
    assert.equal(site.origin[2],19,obstacle);
    assert.equal(world.region.sites.length,2);
  }
});

test("a high side street leaves room for a bank along a corner house without increasing its front garden",()=>{
  const {world,detached}=fixture();
  world.region.roads.push({id:"cape-upper-lane",from:"north",to:"south",width:8,
    points:[[65.5,22,0],[65.5,22,80]]});
  const along=detached.origin[2],front=detached.origin[0];
  fitUrbanBuildLines(world);
  assert.equal(detached.origin[2],along);
  assert.ok(detached.origin[0]<front-1.5);
  assert.ok(65.5-7.2-(detached.origin[0]+house.width/2)>=2.4);
});
