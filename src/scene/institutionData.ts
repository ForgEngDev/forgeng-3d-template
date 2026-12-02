import {wallCells,type BuildingPart,type Rect} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

/** A seeded architectural grammar: facade rhythm, giant order, pavilions and roof hierarchy. */
export function dressInstitution(m:SiteModel):SiteModel {
  const style=m.settings.institutionStyle!,c=m.profile!.frame,pitch=m.profile!.pitch;
  const floors=m.floorCount!,roof=m.groundElevation+floors*pitch,centerBay=Math.floor((m.axesX.length-1)/2);
  const a=m.axesX[centerBay]+c/2,b=m.axesX[centerBay+1]-c/2,center=(a+b)/2;
  const stone=['#dcd5c4','#e4ded0','#d5cfbd'][m.seed%3],trim='#f0e8d7',metal=['#577a70','#667b88','#797360'][m.seed%3];
  const iron='#2b3138',brass='#b39052',shadowStone='#cfc7b4';
  m.parts=m.parts.filter(p=>!p.id.startsWith('civic-roof:')&&!p.id.startsWith('portico:column')&&!p.id.startsWith('portico:beam')&&!p.id.startsWith('portico:canopy'));
  for(const p of m.parts)if(p.kind==='wall'||p.kind==='column'||p.kind==='beam'||p.kind==='joint')p.tint=stone;else if(p.kind==='frame')p.tint='#655f51';
  const add=(id:string,kind:BuildingPart['kind'],r:Rect,bottom:number,top:number,extra:Partial<BuildingPart>={})=>{
    if(r.x1-r.x0<.01||r.z1-r.z0<.01||top-bottom<.01)throw Error('Invalid architectural element '+id);
    const p:BuildingPart={id:'institution:'+id,kind,group:'roof',variant:0,tint:trim,size:[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000],center:[(r.x0+r.x1-m.width)/2000,(bottom+top)/2000,(r.z0+r.z1-m.depth)/2000],...extra};
    m.parts.push(p);return p;
  };
  const cube=(id:string,kind:BuildingPart['kind'],x:number,z:number,sx:number,sz:number,bottom:number,top:number,extra:Partial<BuildingPart>={})=>add(id,kind,{x0:x-sx/2,x1:x+sx/2,z0:z-sz/2,z1:z+sz/2},bottom,top,extra);
  const order=Math.min(2,floors),grand=style!=='expressive';
  // Elements sit outside the wall face, not in coincident overlay planes.
  for(const w of m.walls.filter(w=>w.exterior)) {
    const level=w.openings[0]?.level??Number(w.id.match(/^L(-?\d+):/)?.[1]);if(!Number.isInteger(level)||level<0)continue;
    const y=m.groundElevation+level*pitch,along=w.axis==='x';
    const room=m.rooms.find(r=>r.id===w.rooms[0])!;
    const sign=(along?(room.z0+room.z1)/2:(room.x0+room.x1)/2)>w.at?-1:1;
    const frontCenter=along&&w.at===0&&w.start>=a-c/2&&w.end<=b+c/2;
    const ext=(u0:number,u1:number,near:number,far:number):Rect=>{
      const v0=w.at+sign*(w.thickness/2+near),v1=w.at+sign*(w.thickness/2+far);
      return along?{x0:u0,x1:u1,z0:Math.min(v0,v1),z1:Math.max(v0,v1)}:{x0:Math.min(v0,v1),x1:Math.max(v0,v1),z0:u0,z1:u1};
    };
    const extra={group:level?'upper' as const:'ground' as const,level};
    const u0=w.start+c/2+460,u1=w.end-c/2-460;
    if(grand&&frontCenter&&level<order)continue;
    // Rusticated plinth, ground rustication bands, floor stringcourse, entablature, corbels and stepped cornice.
    const baseCuts=w.openings.filter(o=>o.sill===0).map(o=>({u0:o.offset-60,u1:o.offset+o.width+60,v0:0,v1:350}));
    wallCells(u0,u1,350,baseCuts).forEach((r,i)=>add(w.id+':plinth'+i,'wall',ext(r.u0,r.u1,0,160),y+r.v0,y+r.v1,{...extra,tint:'#aaa595'}));
    add(w.id+':frieze','beam',ext(u0,u1,0,160),y+pitch-300,y+pitch-180,{...extra,tint:shadowStone});
    add(w.id+':cornice','beam',ext(u0,u1,0,300),y+pitch-180,y+pitch-40,extra);
    if(style!=='expressive') {
      add(w.id+':crown-lip','beam',ext(u0,u1,0,380),y+pitch-40,y+pitch,extra);
      const corbelStep=900,corbelSpan=u1-u0-500,corbelCount=Math.max(2,Math.floor(corbelSpan/corbelStep));
      for(let i=0;i<=corbelCount;i++) {
        const cu=u0+250+(corbelCount?i*corbelSpan/corbelCount:0);
        add(w.id+':corbel'+i,'joint',ext(cu-55,cu+55,160,280),y+pitch-295,y+pitch-180,extra);
      }
      // Corner quoins (alternating wide/narrow ashlar blocks framing each facade bay, clear of concave corners).
      const quoinH=420,quoinBot=y+380,quoinTop=y+pitch-420,qL=w.start+c/2+120,qR=w.end-c/2-120;
      for(let qi=0,qy=quoinBot;qy+quoinH<=quoinTop;qy+=quoinH+60,qi++) {
        const qw=qi%2===0?300:190;
        if(qL+qw<u0-20&&w.openings.every(o=>qL+qw+240<=o.offset))add(w.id+':quoinL'+qi,'wall',ext(qL,qL+qw,0,95),qy,qy+quoinH,{...extra,tint:qi%2?trim:shadowStone});
        if(qR-qw>u1+20&&w.openings.every(o=>qR-qw-240>=o.offset+o.width))add(w.id+':quoinR'+qi,'wall',ext(qR-qw,qR,0,95),qy,qy+quoinH,{...extra,tint:qi%2?trim:shadowStone});
      }
    }
    const doors=w.openings,positions=[u0+220,u1-220,...doors.slice(1).map((o,i)=>(doors[i].offset+doors[i].width+o.offset)/2)];
    const pilasterXs:number[]=[];
    if(style!=='expressive')for(const [i,u] of positions.entries()) {
      if(u<u0+200||u>u1-200||doors.some(o=>u>o.offset-500&&u<o.offset+o.width+500))continue;
      pilasterXs.push(u);
      add(w.id+':pilaster'+i,'column',ext(u-180,u+180,0,240),y+350,y+pitch-850,extra);
      add(w.id+':capital'+i,'joint',ext(u-270,u+270,0,320),y+pitch-850,y+pitch-600,extra);
      add(w.id+':abacus'+i,'joint',ext(u-320,u+320,0,360),y+pitch-600,y+pitch-400,extra);
    }
    // Ground-floor horizontal rustication courses between pilasters and openings.
    if(style!=='expressive'&&level===0) {
      const rustCuts=[
        ...w.openings.map(o=>({u0:o.offset-220,u1:o.offset+o.width+220,v0:0,v1:pitch})),
        ...pilasterXs.map(u=>({u0:u-360,u1:u+360,v0:0,v1:pitch})),
      ];
      for(let ri=0,ry=y+460;ry+240<=y+pitch-900;ry+=380,ri++) {
        wallCells(u0+40,u1-40,240,rustCuts).forEach((r,ci)=>
          add(w.id+':rust'+ri+'-'+ci,'wall',ext(r.u0,r.u1,0,80),ry,ry+240,{...extra,tint:shadowStone}));
      }
    }
    for(const o of w.openings.filter(o=>o.type==='window')) {
      const head=y+o.sill+o.height,bottom=y+o.sill,midU=o.offset+o.width/2;
      add(o.id+':sill-stone','wall',ext(o.offset-160,o.offset+o.width+160,0,250),bottom-160,bottom-20,extra);
      if(style!=='expressive'&&bottom-340>=y+360) {
        add(o.id+':sill-corbel0','joint',ext(o.offset-110,o.offset+10,0,210),bottom-340,bottom-160,{...extra,tint:shadowStone});
        add(o.id+':sill-corbel1','joint',ext(o.offset+o.width-10,o.offset+o.width+110,0,210),bottom-340,bottom-160,{...extra,tint:shadowStone});
      }
      for(const [i,u] of [o.offset-100,o.offset+o.width].entries())add(o.id+':surround'+i,'frame',ext(u,u+100,0,130),bottom,head,extra);
      add(o.id+':lintel','wall',ext(o.offset-160,o.offset+o.width+160,0,200),head,head+120,extra);
      // Piano nobile (level 1) windows get crisp triangular pediments; other floors get arches + keystones.
      if(style!=='expressive'&&level===1&&head+780<y+pitch-320) {
        add(o.id+':pediment-cornice','beam',ext(o.offset-220,o.offset+o.width+220,0,280),head+120,head+210,extra);
        add(o.id+':pediment','wall',ext(o.offset-200,o.offset+o.width+200,0,220),head+210,head+740,{...extra,shape:'gable',yaw:along?0:Math.PI/2,
          ...(!along?{size:[(o.width+400)/1000,.53,.22]}:{})});
      } else if(style!=='expressive'&&head+850<y+pitch-320) {
        add(o.id+':arch','wall',ext(o.offset-160,o.offset+o.width+160,0,180),head+120,head+820,{...extra,shape:'arch',yaw:along?0:Math.PI/2,
          // The mesh's width follows its own X axis even on a Z facade.
          ...(!along?{size:[(o.width+320)/1000,.7,.18]}:{})});
        add(o.id+':keystone','joint',ext(midU-90,midU+90,180,250),head+600,head+840,{...extra,tint:trim});
      } else if(style!=='expressive'&&head+260<y+pitch-320) {
        add(o.id+':hood','beam',ext(o.offset-200,o.offset+o.width+200,0,260),head+120,head+220,extra);
      }
      // Wrought-iron French balcony with brass medallion on upper-floor windows.
      if(style!=='expressive'&&level>=1&&o.height>=900) {
        const b0=o.offset-90,b1=o.offset+o.width+90,railTop=bottom+740;
        add(o.id+':balc-bot','railing',ext(b0,b1,155,215),bottom-20,bottom+15,{...extra,tint:iron});
        add(o.id+':balc-top','railing',ext(b0,b1,155,215),railTop-35,railTop,{...extra,tint:iron});
        add(o.id+':balc-ret0','railing',ext(b0,b0+35,135,155),railTop-35,railTop,{...extra,tint:iron});
        add(o.id+':balc-ret1','railing',ext(b1-35,b1,135,155),railTop-35,railTop,{...extra,tint:iron});
        const bars=Math.max(4,Math.min(12,Math.round((b1-b0)/180)));
        for(let bi=0;bi<=bars;bi++) {
          const bu=b0+24+bi*(b1-b0-48)/bars;
          add(o.id+':balc-bar'+bi,'railing',ext(bu-12,bu+12,173,197),bottom+15,railTop-35,{...extra,tint:iron});
        }
        add(o.id+':balc-medallion','joint',ext(midU-45,midU+45,197,225),bottom+315,bottom+405,{...extra,tint:brass});
      }
    }
  }
  // A broad, full-height central portico. Its middle bay stays clear of the main door.
  const orderTop=m.groundElevation+order*pitch-600;
  if(grand) {
    const count=6+2*(m.seed%2),xs=Array.from({length:count},(_,i)=>a+600+i*(b-a-1200)/(count-1)).filter(x=>Math.abs(x-center)>1800);
    for(const [i,x] of xs.entries()) {
      cube('portico:base'+i,'joint',x,-2800,950,750,m.groundElevation,m.groundElevation+300,{group:'ground',level:0});
      cube('portico:shaft'+i,'column',x,-2800,640,640,m.groundElevation+300,orderTop-350,{shape:'roundColumn',group:'ground',level:0});
      cube('portico:capital'+i,'joint',x,-2800,950,750,orderTop-350,orderTop,{group:'ground',level:0});
    }
    add('portico:architrave','beam',{x0:a-100,x1:b+100,z0:-3400,z1:-c/2},orderTop,orderTop+350,{group:'ground',level:0});
    add('portico:cornice','roofing',{x0:a-200,x1:b+200,z0:-3500,z1:-c/2},orderTop+350,orderTop+600,{group:'ground',level:0});
    add('portico:pediment','wall',{x0:a-200,x1:b+200,z0:-3500,z1:-3300},orderTop+600,orderTop+600+(b-a)*.18,{shape:'gable',group:'ground',level:0});
  } else {
    add('entry:canopy','roofing',{x0:a,x1:b,z0:-1350,z1:-c/2},m.groundElevation+pitch-800,m.groundElevation+pitch-650,{group:'ground',level:0,tint:metal});
  }
  const topCells=(m.massing??[]).filter(v=>Math.abs(v.top-roof)<1);
  const dome=(id:string,x:number,z:number,d:number,h:number)=>{
    cube(id+':drum','column',x,z,d,d,roof,roof+1400,{shape:'roundColumn'});
    cube(id+':ring','column',x,z,d+300,d+300,roof+1400,roof+1650,{shape:'roundColumn'});
    cube(id+':dome','roofing',x,z,d+300,d+300,roof+1650,roof+1650+h,{shape:'dome',tint:metal});
    cube(id+':lantern','column',x,z,500,500,roof+1650+h,roof+2250+h,{shape:'roundColumn',tint:metal});
  };
  const gable=(id:string,r:Rect,h:number)=>{
    const x=(r.x0+r.x1)/2,z=(r.z0+r.z1)/2,w=r.x1-r.x0,d=r.z1-r.z0,base=roof+1000,slope=h/(w/2);
    for(const [i,zz] of [r.z0+100,r.z1-100].entries())cube(id+':gable'+i,'wall',x,zz,w,200,base,base+h,{shape:'gable'});
    for(const [i,x0,x1] of [[0,r.x0,x],[1,x,r.x1]])add(id+':roof'+i,'roofing',{x0,x1,z0:r.z0,z1:r.z1},base+h/2,base+h/2+120,{shearYx:i?-slope:slope,tint:metal});
    // Low attic walls below the roof are hollow, not a filled block.
    for(const [i,xx] of [r.x0,r.x1].entries())cube(id+':side'+i,'wall',xx,z,180,d-400,roof,base);
    for(const [i,zz] of [r.z0+100,r.z1-100].entries())cube(id+':end'+i,'wall',x,zz,w,200,roof,base);
  };
  if(style==='expressive') {
    for(const [i,v] of topCells.filter(v=>v.rect.z0===0).entries()) {
      const r=v.rect,w=r.x1-r.x0-1200,d=r.z1-r.z0-1600,h=w*(.45+(i+m.seed)%3*.15);
      cube('shell'+i,'roofing',(r.x0+r.x1)/2,(r.z0+r.z1)/2,w,d,roof,roof+h,{shape:'vault',tint:i%2?'#e1ddce':'#c8d8d0'});
    }
  } else {
    if(style==='classical'||style==='courtyard')dome('central',center,m.axesZ[1]/2,Math.min(10500,b-a-1800),4200+(m.seed%3)*600);
    for(const [i,v] of topCells.filter(v=>v.rect.z0!==m.axesZ[1]).entries()) {
      const r=v.rect,front=r.z0===0,central=r.x0===m.axesX[centerBay],corner=r.x0===0||r.x1===m.width;
      if(central&&front&&['classical','courtyard'].includes(style))continue;
      if(style==='fortress') {
        if(corner){dome('turret'+i,(r.x0+r.x1)/2,(r.z0+r.z1)/2,Math.min(r.x1-r.x0-1800,4500),2200);}
      } else if(style==='campus'&&central&&front) {
        const x=(r.x0+r.x1)/2,z=(r.z0+r.z1)/2;
        for(const dx of [-1900,1900])for(const dz of [-1900,1900])cube(`belvedere:${dx}:${dz}`,'column',x+dx,z+dz,650,650,roof,roof+6000);
        cube('belvedere:cornice','floor',x,z,4800,4800,roof+6000,roof+6350);
        cube('belvedere:crown','roofing',x,z,4800,4800,roof+6350,roof+9000,{shape:'dome',tint:metal});
      } else {
        gable('pavilion'+i,{x0:r.x0+700,x1:r.x1-700,z0:r.z0+700,z1:r.z1-700},corner?2800:1900);
      }
    }
  }
  if(style==='fortress')for(const w of m.walls.filter(w=>w.exterior&&w.openings[0]?.level===floors-1)) {
    for(let u=w.start+900;u<w.end-900;u+=1200) {
      const r=w.axis==='x'?{x0:u-260,x1:u+260,z0:w.at-c/2,z1:w.at+c/2}:{x0:w.at-c/2,x1:w.at+c/2,z0:u-260,z1:u+260};
      add(w.id+':merlon'+u,'wall',r,roof+1000,roof+1750);
    }
  } else if(style!=='expressive') {
    // Classical stone roof balustrade seated cleanly atop the roof parapet.
    for(const w of m.walls.filter(w=>w.exterior&&w.openings[0]?.level===floors-1)) {
      const along=w.axis==='x',u0=w.start+c/2+320,u1=w.end-c/2-320;
      if(u1-u0<1400)continue;
      const strip=(a0:number,a1:number,halfT:number):Rect=>along?{x0:a0,x1:a1,z0:w.at-halfT,z1:w.at+halfT}:{x0:w.at-halfT,x1:w.at+halfT,z0:a0,z1:a1};
      add(w.id+':balus-rail','beam',strip(u0,u1,140),roof+1520,roof+1660,{tint:trim});
      add(w.id+':balus-pier0','joint',strip(u0,u0+320,170),roof+1000,roof+1520,{tint:trim});
      add(w.id+':balus-pier1','joint',strip(u1-320,u1,170),roof+1000,roof+1520,{tint:trim});
      const innerSpan=u1-u0-760,count=Math.max(3,Math.min(14,Math.floor(innerSpan/420)));
      for(let bi=0;bi<=count;bi++) {
        const bu=u0+380+(count?bi*innerSpan/count:0);
        add(w.id+':baluster'+bi,'column',strip(bu-55,bu+55,55),roof+1000,roof+1520,{shape:'roundColumn',tint:trim});
      }
    }
  }
  m.height=Math.max(m.height,...m.parts.map(p=>(p.center[1]+p.size[1]/2+Math.abs(p.shearYx??0)*p.size[0]/2)*1000));
  return m;
}
