import test from "node:test";
import assert from "node:assert/strict";
import {planRegionalRoutes} from "../src/regionalRoutes.ts";

test("the north shore itinerary signs only exits encountered on its own carriageway",()=>{
  function link(id,from,to,x1,x2){
    return {id,from,to,points:[[x1,10,0],[x2,10,0]]};
  }
  const region={settlements:[],roads:[
    link("island-link-northern-shore","terrace","north-shore-interchange",0,450),
    link("island-link-northern-shore-section-1","north-shore-interchange","northern-shore",450,850),
    link("other-region","north-shore-interchange","airport-junction",450,6400),
  ]};
  const [route]=planRegionalRoutes(region);
  assert.deepEqual(route.stops,["Terase","Priključak na A1","Severna obala"]);
  assert.equal(route.length,850);
  assert.deepEqual(route.roadIds,region.roads.slice(0,2).map(r=>r.id));
  region.roads.pop();
  region.roads.splice(1,1);
  assert.deepEqual(planRegionalRoutes(region),[]);
});
