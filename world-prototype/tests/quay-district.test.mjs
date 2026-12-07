import test from "node:test";
import assert from "node:assert/strict";
import {bayCoverageMip} from "../src/bayCoverage.ts";
import {districtElevations,districtTour,quayFinish} from "../src/quayDistrict.ts";
import {frontage,quayFrontage} from "../src/quayFrontage.ts";

const roof={id:"weather-roof:0",center:[0,17.87,0],size:[32,.26,26]};
const sites=[14,13,12,11].map((block,i)=>({origin:[6028-102*i,16+3*i,-225-27*i],yaw:.262,model:0,civicParcel:"Cape North Avenue "+block+"-2"}));
const region={sites,models:[{skyline:[roof],width:32,depth:26,floors:5}]};

test("all coverage mip levels preserve the measured opening fraction and leave ambient occlusion neutral",()=>{
  for(const size of [128,64,32,16,8,4,2,1]){
    const data=bayCoverageMip(size);
    for(let y=0;y<size;y++){
      let glass=0;
      for(let x=0;x<size;x++){
        const offset=(y*size+x)*4;
        assert.deepEqual([...data.subarray(offset,offset+3)],[255,255,255]);
        glass+=data[offset+3]/255;
      }
      assert.ok(Math.abs(glass/size-(y+.5)/size)<=1/510+.000001);
    }
  }
});

test("the three fronts use distinct architecture and spare the neighbouring block and ground-floor entries",()=>{
  assert.equal(quayFinish(sites[3].civicParcel),undefined);
  assert.equal(new Set(sites.slice(0,3).map(s=>quayFinish(s.civicParcel).face)).size,3);
  for(const [i,parts] of districtElevations(region).entries()){
    assert.ok(parts.length>=10);
    for(const box of parts){
      assert.ok(box.center[1]-box.size[1]/2-sites[i].origin[1]>3.3);
      assert.ok(box.size.every(v=>v>0));
    }
  }
});
test("the daylight tour opens against the shop glass and finishes over the bay",()=>{
  const camera=districtTour(region,{point:[6589,2,-1615]});
  assert.deepEqual(camera(-5),camera(0));
  assert.deepEqual(camera(40),camera(32));
  assert.ok(camera(32).eye[2]<-1000);
  assert.ok(Math.hypot(...camera(0).eye.map((n,i)=>n-camera(0).look[i]))<10);
  for(const t of [5,10,16,21,26,32])assert.ok(camera(t-.001).eye.every((n,i)=>Math.abs(n-camera(t+.001).eye[i])<.001));
});

test("rooflines vary within each block and the residential roof slopes meet at the ridge",()=>{
  const boxes=(site,lot,group)=>districtElevations({...region,sites:[{...site,civicParcel:site.civicParcel.replace(/-2$/, "-"+lot)}]})[group];
  for(const [i,site] of sites.slice(0,3).entries()){
    const top=(parts)=>Math.max(...parts.map(p=>p.center[1]+p.size[1]/2));
    const a=boxes(site,1,i),b=boxes(site,2,i);
    if(i<2)assert.ok(top(b)>top(a)+1);
    else {
      assert.equal(a.filter(p=>p.pitch).length,2);
      const slopes=b.filter(p=>p.pitch);
      assert.equal(slopes.length,4);
      const [left,right]=slopes;
      const halfRun=left.size[2]*Math.cos(left.pitch)/2;
      assert.ok(Math.abs(Math.hypot(left.center[0]-right.center[0],left.center[2]-right.center[2])-2*halfRun)<1e-6);
      assert.ok(left.pitch<0&&right.pitch===-left.pitch);
    }
  }
});

test("the office address follows the door normal on rotated side-entry lots",()=>{
  const site=sites[1],model={...region.models[0],entry:[16,0],entryHeight:.4,exit:[1,0]};
  const signs=quayFrontage({sites:[site],models:[model]}).signs;
  const office=signs.find(s=>s.text==="POMORSKI BIRO");
  const center=office.place.point(office.u,office.h,office.v);
  const expected=frontage(site.origin,site.yaw).point(16-office.v,.4+office.h,0);
  assert.ok(center.every((value,i)=>Math.abs(value-expected[i])<1e-6));
});
