import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {Road,V3,XZ} from "./contracts.ts";
import {cityWalkWidth,subtract,type CivicBlock} from "./cityPavement.ts";
import {inside,segment} from "./math.ts";

interface Block {center:XZ;polygon:XZ[];streets:Road[];landmark:boolean}
type Grade=(x:number,z:number)=>number;
const lerp=(a:XZ,b:XZ,f:number):XZ=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const distance=(a:XZ,b:XZ)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const xz=(p:V3):XZ=>[p[0],p[2]];

function parkBeam(district:string,furniture:BuildingPart[]){
  return function beam(name:string,a:V3,b:V3,width:number,thickness:number,color:string){
    const len=distance(xz(a),xz(b));if(len<.02)return;
    furniture.push({id:district+"-"+name,kind:"paving",variant:0,tint:color,
      center:[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],
      size:[len,thickness,width],yaw:Math.atan2(b[2]-a[2],b[0]-a[0]),shearYx:(b[1]-a[1])/len});
  }
}

/** Form the deck against the finished terrain after streets, pads and embankments have all been graded. */
export function finishPublicCrossings(civic:CivicBlock[],furniture:BuildingPart[],grade:Grade,trees:XZ[]=[]){
  for(const block of civic){
    if(!block.crossing)continue;
    const {district,paths}=block.crossing;
    const beam=parkBeam(district,furniture);
    const [first,last]=paths.map(p=>p.landing);
    // The avenue planting is laid out before the park is reserved. Leave the
    // width of the deck plus a mature crown clear across both sidewalks.
    const toes=paths.map(({toe}):V3=>[toe[0],0,toe[1]]);
    for(let i=trees.length-1;i>=0;i--){
      if(segment(...trees[i],toes[0],toes[1]).distance<5.5)trees.splice(i,1);
    }
    let top=-Infinity;
    for(let i=0;i<=10;i++)top=Math.max(top,grade(...lerp(first,last,i/10))+6.15);
    const raised=(p:XZ,y:number):V3=>[p[0],y,p[1]];
    const deck=(a:V3,b:V3,width:number,rails:boolean)=>{
      beam("park-span",a.map((v,i)=>v-(i===1?.19:0)) as V3,b.map((v,i)=>v-(i===1?.19:0)) as V3,width,.38,"#a59a87");
      if(!rails)return;
      const len=distance(xz(a),xz(b)),nx=(a[2]-b[2])/len,nz=(b[0]-a[0])/len;
      for(const side of [-1,1]){
        const at=(f:number,h:number):V3=>[a[0]+(b[0]-a[0])*f+nx*side*(width/2-.10),
          a[1]+(b[1]-a[1])*f+h,a[2]+(b[2]-a[2])*f+nz*side*(width/2-.10)];
        for(const [h,thick] of [[.20,.30],[.59,.07],[1.07,.085]])beam("park-railing",at(0,h),at(1,h),.105,thick,"#495e58");
        const posts=Math.ceil(len/3.2);
        for(let k=0;k<posts;k++)furniture.push({id:district+"-park-post",kind:"column",variant:0,size:[.095,1.04,.095],center:at(k/posts,.53),tint:"#485a54"});
      }
    };
    for(const path of paths){
      const len=distance(path.toe,path.landing), foot=raised(path.toe,grade(...path.toe)+.055);
      const face=path.landing,to=raised(face,top);
      if((top-foot[1])/len<=.09)deck(foot,to,3.6,true);
      else{
        // Shorter, steeper blocks use separate walking treads; the street crossing stays open.
        const steps=1+Math.ceil((top-foot[1])/.15),riser=(top-foot[1])/(steps-1);
        for(let i=0;i<steps;i++){
          const p=lerp(path.toe,face,i/steps),q=lerp(path.toe,face,(i+1)/steps),h=foot[1]+i*riser;
          deck(raised(p,h),raised(q,h),3.6,false);
        }
        // Side stringers run outside the tread faces.
        const dx=(face[0]-path.toe[0])/len,dz=(face[1]-path.toe[1])/len;
        for(const s of [-1,1])for(const h of [.25,1])beam("park-stair-rail",
          [foot[0]-dz*s*1.6,foot[1]+h,foot[2]+dx*s*1.6],[to[0]-dz*s*1.6,top+h,to[2]+dx*s*1.6],.10,h===1?.09:.38,"#495e58");
      }
      for(const f of [.38,.72,1]){
        const p=lerp(path.toe,path.landing,f),bottom=grade(...p)-.14,y=foot[1]+(top-foot[1])*f-.38;
        if(y>bottom+.2)furniture.push({id:district+"-park-pier",kind:"column",variant:0,size:[.9,y-bottom,1.12],center:raised(p,(y+bottom)/2),tint:"#908b7a"});
      }
    }
    const [l,r]=paths.map(p=>p.landing);
    deck(raised(l,top),raised(r,top),3.6,true);

    const gate=civic.find(b=>b.publicView?.district===district&&b.publicView.kind==="greenway")?.publicView;
    if(gate){gate.point[1]=grade(gate.point[0],gate.point[2])+.055;gate.ahead[1]=top;}
  }
}

/** Find a crossing between two public blocks on an arterial. The ramp toes,
 * landings and structural supports all lie outside the through sidewalks. */
function crossing(a:Block,b:Block,road:Road,grade:Grade){
  const [p,q]=road.points,length=distance(xz(p),xz(q));
  if(length<55)return;
  const ux=(q[0]-p[0])/length,uz=(q[2]-p[2])/length;
  const side=(s:Block)=>Math.sign((s.center[1]-p[2])*ux-(s.center[0]-p[0])*uz);
  const sides=[side(a),side(b)];
  if(!sides[0]||sides[0]===sides[1])return;
  const offset=road.width/2+cityWalkWidth(road)+3.7;
  for(const fraction of [.48,.38,.62]){
    const along=fraction*length;
    const at=(u:number,v:number):XZ=>[p[0]+u*ux-v*uz,p[2]+u*uz+v*ux];
    const under=at(along,0);
    for(const tangent of [0,.45,-.45,.85,-.85]){
    const top=Math.max(...[-offset,-road.width/2,0,road.width/2,offset].map(v=>grade(...at(along+tangent*v,v))))+6.15;
    const paths=[a,b].map((block,i)=>{
      const landing=at(along+tangent*sides[i]*offset,sides[i]*offset);
      // Sightlines from the gate follow the long diagonal into the green.
      let best:{toe:XZ;landing:XZ;slope:number}|undefined;
        for(let v=22;v<=110;v+=4){
          const u=along+tangent*sides[i]*(offset+v),toe=at(u,sides[i]*(offset+v)),run=distance(toe,landing);
          if(!inside(toe,block.polygon)||block.streets.some(r=>segment(...toe,r.points[0],r.points[1]).distance<r.width/2+cityWalkWidth(r)+3.3))break;
          const slope=(top-grade(...toe)-.15)/run;
          if(slope>.14||slope<.008)continue;
          // The deck must clear the planted ground along the entire approach.
          if([.2,.4,.6,.8].some(f=>{const x=lerp(toe,landing,f);return grade(...x)>top-(1-f)*slope*run-.04;}))continue;
          if(!best||slope<best.slope)best={toe,landing,slope};
          if(slope<.072)break;
        }
      return best;
    });
    if(paths[0]&&paths[1])return {road,top,under,paths:[paths[0],paths[1]] as const};
    }
  }
}

export function parkBenches(district:string,furniture:BuildingPart[],grade:Grade){
  const height=(p:XZ,h:number):V3=>[p[0],grade(...p)+h,p[1]];
  const beam=parkBeam(district,furniture);
  return function bench(p:XZ,along:XZ){
    const n:XZ=[-along[1],along[0]];
    const point=(u:number,v:number,h:number)=>height([p[0]+along[0]*u+n[0]*v,p[1]+along[1]*u+n[1]*v],h);
    for(const u of [-.72,.72])beam("park-seat-foot",point(u,-.23,.34),point(u,.24,.34),.13,.54,"#555b56");
    for(const v of [-.17,0,.17])beam("park-seat-slat",point(-1.05,v,.65),point(1.05,v,.65),.145,.075,"#9b7654");
    for(const u of [-.72,.72])beam("park-seat-backpost",point(u,.25,.76),point(u+.09,.25,.76),.1,.59,"#555b56");
    beam("park-seat-back",point(-1.05,.25,.96),point(1.05,.25,.96),.09,.20,"#916d50");
  }
}

export function planPublicGardens<T extends Block>(district:string,wards:T[],square:T|undefined,reserved:Set<T>,grade:Grade,allowCrossing=true){
  const blocks=new Set<T>(),beds:XZ[][]=[],trees:XZ[]=[],furniture:BuildingPart[]=[],civic:CivicBlock[]=[];
  const height=(p:XZ,h:number):V3=>[p[0],grade(...p)+h,p[1]];
  const bench=parkBenches(district,furniture,grade);
  const beam=parkBeam(district,furniture);
  function plantBlock(block:T,garden:boolean,path?:{toe:XZ;landing:XZ}){
    const local:XZ[][]=[],{polygon,center}=block;
    const walks:XZ[][]=[];
    if(path){
      for(const [a,b] of [[path.landing,path.toe],[path.toe,center]]){
        const len=distance(a,b);if(len<.01)continue;
        const nx=(b[1]-a[1])/len*2.1,nz=(a[0]-b[0])/len*2.1;
        walks.push([[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz],[a[0]-nx,a[1]-nz]]);
      }
    }
    const usable=(p:XZ)=>!path||segment(...p,height(path.toe,0),height(path.landing,0)).distance>4.2;
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],len=distance(a,b);
      if(len<24||(!garden&&i%2===1))continue;
      const along:XZ=[(b[0]-a[0])/len,(b[1]-a[1])/len];
      // A radial path at each end links the sidewalk to the open central court.
      const point=(u:number,v:number)=>lerp(center,lerp(a,b,u),v);
      const depth=distance(center,lerp(a,b,.5));
      const outer=Math.min(.82,1-(block.streets[i].width/2+cityWalkWidth(block.streets[i])+3)/Math.max(1,depth));
      const inner=garden?.16:.46;
      if(outer-inner<.13)continue;
      const from=Math.min(.22,4/len+.055),to=1-from;
      // Clipped corners keep the planting islands convex and leave room to turn.
      const poly=[point(from+.06,outer),point(to-.06,outer),point(to,outer-.045),point(to-.045,inner+.05),
        point(to-.14,inner),point(from+.14,inner),point(from+.045,inner+.05),point(from,outer-.045)];
      let pieces=[poly];for(const walk of walks)pieces=pieces.flatMap(p=>subtract(p,walk));
      local.push(...pieces);beds.push(...pieces);
      const count=Math.max(2,Math.floor(len*(to-from)*outer/(garden?10.8:12.5)));
      for(let k=0;k<count;k++){
        const u=from+(to-from)*(k+.5)/count;
        const tree=point(u,inner+(outer-inner)*(.65+.095*Math.sin(k*1.7+i)));
        if(usable(tree)&&!walks.some(p=>inside(tree,p)))trees.push(tree);
        if(garden&&k%2===0&&depth*(outer-inner)>18){
          const grove=point(u+.024,inner+(outer-inner)*.26);if(usable(grove)&&!walks.some(p=>inside(grove,p)))trees.push(grove);
        }
      }
      const seat=point(.52,inner-1.05/depth);if(usable(seat))bench(seat,along);
    }
    const record:CivicBlock={corners:polygon,roads:block.streets.map(s=>s.id),beds:local};
    blocks.add(block);civic.push(record);return record;
  }
  if(square){
    const c=plantBlock(square,false);
    if(district==="cape"||district==="terraces"){
      // An open market loggia sits at the paved edge; the centre stays free for events.
      const edge=square.polygon.map((a,i)=>({i,a,b:square.polygon[(i+1)%square.polygon.length]}))
        .filter(e=>e.i%2===1).sort((x,y)=>distance(y.a,y.b)-distance(x.a,x.b))[0];
      if(edge){
        const len=distance(edge.a,edge.b),ux=(edge.b[0]-edge.a[0])/len,uz=(edge.b[1]-edge.a[1])/len;
        const origin=lerp(square.center,lerp(edge.a,edge.b,.5),.48),half=Math.min(11,len*.18);
        const at=(u:number,v:number):XZ=>[origin[0]+u*ux-v*uz,origin[1]+u*uz+v*ux];
        const top=Math.max(...[-half,0,half].flatMap(u=>[-2.1,2.1].map(v=>grade(...at(u,v)))))+3.15;
        const p=(u:number,v:number,y:number):V3=>[at(u,v)[0],y,at(u,v)[1]];
        const timber=district==="cape"?"#9b7958":"#77654b";
        for(const v of [-1.86,1.86]){
          beam("loggia-beam",p(-half-.4,v,top),p(half+.4,v,top),.17,.26,timber);
          for(const u of [-half,0,half]){
            const x=at(u,v),base=grade(...x)+.14;
            furniture.push({id:district+"-loggia-column",kind:"column",variant:0,
              center:[x[0],(base+top)/2,x[1]],size:[.26,top-base,.26],shape:"roundColumn",tint:"#a59d88"});
          }
        }
        if(district==="cape"){
          const count=Math.ceil(2*half/.52);
          for(let i=0;i<=count;i++){
            const u=-half+2*half*i/count;
            beam("pergola-rafter",p(u,-2.28,top+.22),p(u,2.28,top+.22),.15,.20,timber);
          }
          bench(at(-half*.57,0),[ux,uz]);bench(at(half*.57,0),[ux,uz]);
        }else{
          for(const side of [-1,1])beam("market-awning",p(0,0,top+.78),p(0,side*2.32,top+.16),2*half+.85,.11,"#738b80");
          for(const u of [-half*.55,half*.55]){
            const base=grade(...at(u,0));
            beam("market-counter",p(u-half*.32,0,base+1.07),p(u+half*.32,0,base+1.07),1.15,.16,"#b59978");
            for(const x of [u-half*.26,u+half*.26])beam("counter-base",p(x,-.44,base+.60),p(x,.44,base+.60),.16,.90,timber);
          }
        }
      }
    }
    c.publicView={kind:"square",district,point:height(square.center,.16),ahead:height(lerp(square.center,square.polygon[0],.64),.16)};
  }
  if(!allowCrossing)return {blocks,beds,trees,furniture,civic};
  const available=wards.filter(w=>!reserved.has(w)&&w!==square&&!w.landmark);
  const frontages=new Map<Road,T[]>();for(const w of available)for(const r of w.streets){
    if(r.width<12)continue;const pair=frontages.get(r)??[];pair.push(w);frontages.set(r,pair);
  }
  const options=[...frontages].filter(([,w])=>w.length===2).sort((a,b)=>{
    const ref=square?.center??wards[0].center;
    return Number(b[0].width>=17)-Number(a[0].width>=17)||distance(a[1][0].center,ref)-distance(b[1][0].center,ref);
  });
  for(const [road,[a,b]] of options){
    const bridge=crossing(a,b,road,grade);if(!bridge)continue;
    const parks=[plantBlock(a,true,bridge.paths[0]),plantBlock(b,true,bridge.paths[1])];
    parks[0].crossing={district,paths:bridge.paths.map(path=>({toe:path.toe,landing:path.landing}))};
    const [p,q]=road.points,dr=distance(xz(p),xz(q)),along:XZ=[(q[0]-p[0])/dr,(q[2]-p[2])/dr];
    const under=bridge.under,side=road.width/2+cityWalkWidth(road)*.58;
    const sidewalk=(d:number):XZ=>[under[0]+along[0]*d-along[1]*side,under[1]+along[1]*d+along[0]*side];
    parks[0].publicView={kind:"passage",district,point:height(sidewalk(-16),.15),ahead:height(sidewalk(12),.15)};
    parks[1].publicView={kind:"greenway",district,point:height(bridge.paths[1].toe,.14),ahead:[bridge.paths[1].landing[0],bridge.top,bridge.paths[1].landing[1]]};
    break;
  }
  return {blocks,beds,trees,furniture,civic};
}
