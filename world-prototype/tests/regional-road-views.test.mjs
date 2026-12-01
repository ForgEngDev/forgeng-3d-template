import assert from "node:assert/strict";
import test from "node:test";
import {regionalRoadPlaces} from "../src/regionalRoadViews.ts";
import {transportPlaces,transportPlaceLabel} from "../src/transportMap.ts";

test("the regional map pin and walking view share an open section facing the signed destination",()=>{
  const approach={id:"existing",from:"town",to:"junction",points:[[3600,5,0],[600,5,0]]};
  const coast={id:"island-link-regional-bay",from:"harbor",to:"junction",
    points:[[0,5,0],[120,5,0],[250,5,0],[600,5,0]],bridges:[[0,2]]};
  const route={id:"southeast",code:"M2",name:"Jugoistočna magistrala",from:"town",to:"harbor",
    stops:["Grad","Luka"],roadIds:[approach.id,coast.id],length:3600};
  const region={roads:[approach,coast],regionalRoutes:[route]};
  const [view]=regionalRoadPlaces(region);
  assert.equal(view.id,"road-southeast");
  assert.deepEqual(view.point,[425,5,0]);
  assert.ok(view.ahead[0]<view.point[0]&&view.ahead[0]>250);
  const place=transportPlaces({region}).find(m=>m.id===view.id);
  assert.equal(place,view);
  assert.equal(transportPlaceLabel(place),"M2 · Jugoistočna magistrala");
  assert.deepEqual(regionalRoadPlaces({roads:[approach]}),[]);
});

test("M4 opens on the approach to the first tunnel mouth in its direction of travel",()=>{
  const points=Array.from({length:70},(_,i)=>[4*i,50,0]);
  const road={id:"island-link-terrace-valley",from:"M4",to:"M3",points,tunnels:[[18,49]]};
  for(const [from,to,stand,look] of [["M4","M3",16,19],["M3","M4",51,48]]){
    const route={id:"cross-island",code:"M4",name:"Poprečna magistrala",from,to,roadIds:[road.id]};
    const [view]=regionalRoadPlaces({roads:[road],regionalRoutes:[route]});
    assert.deepEqual(view.point,points[stand]);
    assert.deepEqual(view.ahead,points[look]);
  }
});
