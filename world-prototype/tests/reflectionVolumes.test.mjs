import assert from "node:assert/strict";
import test from "node:test";
import {reflectionVolumes} from "../src/reflectionVolumes.ts";
import {reflectionField} from "../src/reflectionField.ts";

test("a setback keeps the source building identity and the neighbour's real roof heights",()=>{
  const deck=(x,y,w)=>({id:"weather-roof:"+x,center:[x,y-.1,0],size:[w,.2,14]});
  const model={family:"tower",width:30,depth:14,skyline:[deck(-7.5,28,15),deck(7.5,62,15)]};
  const sites=[{origin:[122,17,121],yaw:0,model:0},{origin:[156,20,105],yaw:Math.PI/2,model:0}];
  const data=reflectionVolumes({models:[model],sites},0,0);
  const pair=p=>[data[4*p]*256+data[4*p+1],data[4*p+2]*256+data[4*p+3]];
  const [start,count]=pair(3+2*64);
  const owners=[];
  for(let j=0;j<count;j++){
    const idx=pair(start+(j>>1))[j%2],record=512*512-5*(idx+1);
    owners.push({origin:pair(record+4).map(n=>n/16-128),high:pair(record+2)[1]/16-128});
  }
  assert.ok(owners.some(o=>o.origin[0]===122&&o.high===79));
  assert.ok(owners.some(o=>o.origin[0]===156&&o.high===82));
  assert.ok(owners.some(o=>o.origin[0]===156&&o.high===48));
  assert.equal(pair(40+40*64)[1],0);
});

test("both banks share a fixed-size reflection atlas containing their own roads and adjacent buildings",()=>{
  const cities=[{id:"cape",center:[5760,30,0]},{id:"terraces",center:[6400,60,-4700]}];
  for(const c of cities){const [x,,z]=c.center;c.boundary=[[x-500,z-400,x+500,z-400],[x+500,z+400,x-500,z+400]];}
  const model={family:"residential",facade:"sexkaitb",width:24,depth:16,skyline:[{center:[0,14,0],size:[24,28,16]}]};
  const sites=cities.flatMap(c=>[0,52].map(dx=>({model:0,origin:[c.center[0]+dx,c.center[1],c.center[2]],yaw:.65,frontStreet:c.id+"-main"})));
  const roads=cities.map(c=>{const [x,y,z]=c.center;return {id:c.id+"-main",width:22,points:[[x,y,z+100],[x,y,z+56],[x+140,y,z+56]]};});
  const region={center:cities[0].center,settlements:cities,sites,roads,models:[model]};
  const {left,top,size,scale,data}=reflectionField(region,{surface:()=>12,waterLevel:()=>0});
  const grid=data[5],step=size*scale/grid,volumes=reflectionVolumes(region,left,top,scale);
  const pair=p=>[volumes[4*p]*256+volumes[4*p+1],volumes[4*p+2]*256+volumes[4*p+3]];
  assert.equal(size,512);assert.ok(scale>5 && grid===128);
  for(const {origin:[x,y,z]} of sites){
    const cell=Math.floor((x-left)/step)+grid*Math.floor((z-top)/step),[start,count]=pair(cell);
    assert.ok(count>0);
    const hits=Array.from({length:count},(_,i)=>{
      const box=size*size-5*(1+pair(start+(i>>1))[i%2]);
      const owner=pair(box+4).map((k,j)=>(k/16-128)*(scale/5)+(j?top:left));
      assert.ok(pair(box+3)[1]>>8>0,"reflected wall records carry their exterior material");
      return Math.hypot(owner[0]-x,owner[1]-z)<.2 && Math.abs(pair(box+2)[1]/16-128-y-28)<.1;
    });
    assert.ok(hits.includes(true),"oriented volume available at "+z);
    const i=Math.floor((x+45-left)/scale),j=Math.floor((z+56-top)/scale);
    assert.equal(data[(i+j*size)*4+2],60,"pavement visible in reflection on both shores");
  }
});
