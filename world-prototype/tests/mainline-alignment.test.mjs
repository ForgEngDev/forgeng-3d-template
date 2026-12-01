import test from "node:test";
import assert from "node:assert/strict";
import {mainlineAlignment,simplifyRailSurvey} from "../src/islandRailAlignment.ts";
import {railProfile} from "../src/islandRailProfile.ts";

test("survey grid artifacts give way to a continuous transition into a sweeping mainline curve",()=>{
  const path=[[0,0],[64,0],[128,64],[192,64],[256,64],[320,64],[384,0],[448,0]];
  assert.deepEqual(simplifyRailSurvey(path,()=>true),[[0,0],[448,0]]);
  const blocked=(x,z)=>Math.hypot(x-220,z)>30;
  assert.ok(simplifyRailSurvey(path,blocked).length>2);
  const arc=mainlineAlignment([[-1500,0],[0,0],[0,1500]],()=>true);
  const bends=[];
  for(let i=1;i<arc.length-1;i++){
    const a=arc[i-1],b=arc[i],c=arc[i+1];
    const incoming=Math.atan2(b[1]-a[1],b[0]-a[0]),outgoing=Math.atan2(c[1]-b[1],c[0]-b[0]);
    const length=(Math.hypot(b[0]-a[0],b[1]-a[1])+Math.hypot(c[0]-b[0],c[1]-b[1]))/2;
    bends.push((outgoing-incoming)/length);
  }
  assert.ok(Math.max(...bends)<1/1000);
  assert.ok(Math.min(...bends)>-1e-8);
  assert.ok(Math.max(...bends.slice(1).map((k,i)=>Math.abs(k-bends[i])))<.00003);
});

test("running grade rounds undulations and preserves clearance over water and separation at a road",()=>{
  const route=Array.from({length:801},(_,i)=>[i*5,0]);
  const terrain={settings:{water:-8},waterLevel:()=>-8,surface:(x)=>x>1850&&x<2150?-12:8*Math.sin(x/230)+1.6*Math.sin(x/9)};
  const roadLevel=x=>Math.abs(x-3000)<14?11:-Infinity;
  const survey={roadGap:x=>Math.abs(x-3000)-7,roadLevel,otherTrack:()=>-Infinity,deck:()=>-Infinity};
  const stops=[20,780],p=railProfile("regional",route,stops,terrain,survey,-1,stops.map(i=>({access:terrain.surface(route[i][0]),metro:false})));
  const y=p.points.map(v=>v[1]);
  for(let i=1;i<y.length;i++){
    assert.ok(Math.abs(y[i]-y[i-1])<=.03*5+.00001);
    if(i>1)assert.ok(Math.abs(y[i]-2*y[i-1]+y[i-2])/25<1/1350);
    if(Math.abs(route[i][0]-3000)<14)assert.ok(Math.abs(y[i]-11)>6.9);
    if(route[i][0]>1850&&route[i][0]<2150){assert.ok(y[i]>=-8+6.2);assert.equal(p.structures[i],"viaduct");}
  }
  for(const i of stops)for(let k=i-4;k<=i+4;k++)assert.ok(Math.abs(y[k]-y[i])<1e-8);
  assert.ok(p.structures.includes("formation"));
});
