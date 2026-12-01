import assert from "node:assert/strict";
import test from "node:test";
import {motorwayDetails} from "../src/geometry.ts";
import {highwayCollision} from "../src/highwayStructures.ts";
import {motorwaySection} from "../src/motorwayFormation.ts";
import {motorwayAtlasFilter,motorwayPaintLayout,motorwayPaintMarks} from "../src/motorwayPaintLayout.ts";
import {circleContact} from "../../src/scene/physics.ts";

const top=12,pavedHalf=10.9;
const terrain={surface:()=>11.6,surfaceNormal:()=>[0,1,0],waterLevel:()=>0,detailStep:()=>8};
function mainline(from,to,x1,z1,x2,z2,spans={}){
  const steps=Math.round(Math.hypot(x2-x1,z2-z1)/10);
  const points=Array.from({length:steps+1},(_,i)=>[x1+(x2-x1)*i/steps,top,z1+(z2-z1)*i/steps]);
  return {id:"ring-"+from,from,to,width:2*pavedHalf,motorway:true,points,...spans};
}
const loop=[
  mainline("ring-km0","exit",0,0,200,0),
  mainline("exit","east",200,0,600,0,{bridges:[[17,20]],tunnels:[[26,30]]}),
  mainline("east","south",600,0,600,600),
  mainline("south","west",600,600,0,600),
  mainline("west","ring-km0",0,600,0,0)
];
const ramp={id:"ring-ramp-one",from:"exit",to:"town",width:7,points:[[200,top,0],[223,top,18],[245,top,32]]};
const roads=[...loop,ramp],scene=motorwayDetails(roads,terrain,true),collision=highwayCollision(roads,terrain);

test("a driver-height grazing pixel can average the length of the road without blurring the width of the edge line",()=>{
  const {width,height,maxAnisotropy}=motorwayAtlasFilter;
  const across=width/motorwayPaintLayout.width,along=height/motorwayPaintLayout.period;
  // Ground footprints in metres per pixel in the 50–100 m range. With a
  // square-metre texel density, the longitudinal mip footprint also blurred
  // 30 to 100 cm across the pavement, even on a resolvable 20 cm stripe.
  for(const [lateral,longitudinal] of [[.074,2.4],[.10,4.4],[.165,8.26]]){
    const longitudinalMip=Math.max(1,longitudinal*along/maxAnisotropy);
    assert.ok(longitudinalMip/across<=lateral);
  }
  assert.ok(2.7*along>=32,"retain the start and end of short merge dashes");
});

// Interpolate the rendered attributes at an actual location on the road,
// including where the shoulder widens on just one side of the carriageway.
function sample(mesh,x,z){
  const {indices,positions,uvs}=mesh;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const ox=positions[a*3],oz=positions[a*3+2];
    const ax=positions[b*3]-ox,az=positions[b*3+2]-oz,bx=positions[c*3]-ox,bz=positions[c*3+2]-oz;
    const det=ax*bz-bx*az;
    if(Math.abs(det)<1e-9)continue;
    const p=((x-ox)*bz-bx*(z-oz))/det,q=(ax*(z-oz)-(x-ox)*az)/det,r=1-p-q;
    if(Math.min(p,q,r)<-1e-7)continue;
    return {y:positions[a*3+1]*r+positions[b*3+1]*p+positions[c*3+1]*q,
      u:uvs[a*2]*r+uvs[b*2]*p+uvs[c*2]*q,v:uvs[a*2+1]*r+uvs[b*2+1]*p+uvs[c*2+1]*q};
  }
}
function hasPaint(hit){
  assert.ok(hit,"asphalt covers the test position");
  const lateral=hit.u*motorwayPaintLayout.width,station=hit.v*motorwayPaintLayout.period;
  return motorwayPaintMarks.some(mark=>{
    const phase=((station-mark.start)%mark.pitch+mark.pitch)%mark.pitch;
    return Math.abs(lateral-mark.center)<mark.width/2 && phase<mark.length;
  });
}

test("both directions retain two full traffic lanes and a clear 2.5 m paved shoulder across bridges, tunnels and exits",()=>{
  const section=motorwaySection(pavedHalf);
  assert.ok(Math.abs(section.laneDivider-section.median-3.75)<1e-7);
  assert.ok(Math.abs(section.edgeLine-section.laneDivider-3.75)<1e-7);
  assert.ok(Math.abs(pavedHalf-section.shoulderStart-2.5)<1e-7);
  for(const x of [145,330,385,485]){
    const pavement=x===485?scene.tunnelAsphalt:scene.asphalt;
    for(const side of [-1,1]){
      const extra=x===145&&side===1?3.2:0;
      for(const offset of [.03,1.25,2.47]){
        const z=side*(section.shoulderStart+extra+offset);
        const surface=sample(pavement,x,z);
        assert.ok(surface,`paved shoulder at ${x}, ${z}`);
        assert.ok(Math.abs(surface.y-(top+.035-Math.abs(z)*.025))<1e-6);
        assert.ok(Math.abs(collision.floor(x,z,top,-4)-surface.y)<1e-6);
        const blocked=collision.solids(x,z).some(s=>s.bottom<top+.4&&s.top>top+.4&&circleContact(s.points,x,z,.01));
        assert.equal(blocked,false,"parapets, walls and fences stay outside the full paved shoulder");
        assert.equal(hasPaint(surface),false,"emergency stopping space is free of lane lines");
      }
      assert.equal(sample(pavement,x,side*(pavedHalf+extra+.03)),undefined,"asphalt ends before the gravel or curb");
    }
  }
});

test("raster markings sit on the pavement in the open and in a bore, and leave the exit mouth open",()=>{
  for(const [x,pavement] of [[335,scene.asphalt],[385,scene.asphalt],[485,scene.tunnelAsphalt]]){
    for(const side of [-1,1]){
      assert.equal(hasPaint(sample(pavement,x,side*8.30)),true,"continuous outer edge");
      assert.equal(hasPaint(sample(pavement,x,side*.80)),true,"continuous median edge");
      assert.equal(hasPaint(sample(pavement,x,side*8.53)),false,"unpainted shoulder beside edge line");
      assert.equal(sample(scene.paint,x,side*8.30),undefined,"there is no raised polygon over the edge line");
    }
  }
  for(const z of [-4.55,4.55]){
    assert.equal(hasPaint(sample(scene.asphalt,338,z)),true,"5 m lane dash");
    assert.equal(hasPaint(sample(scene.asphalt,344,z)),false,"gap between lane dashes");
  }
  assert.equal(hasPaint(sample(scene.asphalt,145,8.30+3.20)),true,"outer line moves around the auxiliary lane");
  assert.equal(hasPaint(sample(scene.asphalt,215,8.30+3.20)),false,"ramp mouth is open");
  assert.ok(scene.paint.indices.length>0,"the separate, local feeder retains its own markings");
});
