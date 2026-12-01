import assert from "node:assert/strict";
import test from "node:test";
import {canalDescription,canalPoints,nearCanal} from "../src/canalMap.ts";

test("the drainage map frames both sea outlets and picks buried pipes only in its detail view",()=>{
  const source=[0,12,0];
  const branches=[-1,1].map(sign=>({
    source,open:[source,[sign*100,5,0]],conduit:[[sign*100,4,0],[sign*200,1,50]],outlet:[sign*210,0,55]
  }));
  const d={branches,inlets:[]},points=canalPoints(d);
  assert.ok(branches.every(b=>points.includes(b.outlet)));
  for(const sign of [-1,1]){
    assert.ok(nearCanal(d,sign*50,0,2,false));
    assert.ok(nearCanal(d,sign*210,55,2,false));
    assert.equal(nearCanal(d,sign*150,25,2,false),false);
    assert.ok(nearCanal(d,sign*150,25,2,true));
    assert.equal(nearCanal(d,sign*150,35,2,true),false);
  }
  assert.match(canalDescription(d),/na dve strane/);
  assert.doesNotMatch(canalDescription({branches:branches.slice(0,1),inlets:[]}),/na dve strane/);
});
