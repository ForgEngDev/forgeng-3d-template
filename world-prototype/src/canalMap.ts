import type {V3} from "./contracts.ts";
import {segment} from "./math.ts";
import type {Transit} from "./urbanTransit.ts";

type Drainage=NonNullable<Transit["drainage"]>;
type Screen=(p:V3)=>readonly [number,number];

export function canalPoints(d:Drainage){
  return d.branches.flatMap(b=>[b.source,...b.open,...b.conduit,b.outlet]);
}
export function nearCanal(d:Drainage,x:number,z:number,tolerance:number,showPipes:boolean){
  return d.branches.some(b=>{
    if(Math.hypot(x-b.outlet[0],z-b.outlet[2])<tolerance)return true;
    const path=showPipes?[...b.open,...b.conduit,b.outlet]:b.open;
    return path.slice(1).some((p,i)=>segment(x,z,path[i],p).distance<tolerance);
  });
}
export function canalDescription(d:Drainage){
  const ends=d.branches.length;
  return ends===2?"Slivnici dovode kišnicu sa ulica. Od razvođa voda teče kroz nizove basena na dve strane. Na kraju svake grane podzemni kolektor vodi do ispusta u more.":
    "Slivnici dovode kišnicu sa ulica u otvoreni kanal. Podzemni kolektor odvodi je iz poslednjeg basena do ispusta u more.";
}
export function drawCanal(ctx:CanvasRenderingContext2D,d:Drainage,screen:Screen,px:number,selected:boolean){
  const water="#006b87",pipe="#204d71";
  ctx.save();
  const line=(points:V3[],color:string,width:number)=>{
    if(points.length<2)return;
    ctx.beginPath();ctx.moveTo(...screen(points[0]));
    for(let i=1;i<points.length;i++)ctx.lineTo(...screen(points[i]));
    ctx.strokeStyle=color;ctx.lineWidth=width*px;ctx.stroke();
  };
  const label=(x:number,y:number,name:string)=>{
    ctx.font="bold "+11*px+"px Arial, sans-serif";ctx.textBaseline="middle";
    const w=ctx.measureText(name).width;
    x=Math.max(4*px,Math.min(ctx.canvas.width-w-4*px,x));
    y=Math.max(9*px,Math.min(ctx.canvas.height-9*px,y));
    ctx.strokeStyle="#f7f5e9";ctx.lineWidth=3.4*px;ctx.strokeText(name,x,y);ctx.fillStyle=pipe;ctx.fillText(name,x,y);
  };
  for(const b of d.branches){
    line(b.open,water,selected?3:1.7);
    if(!selected)continue;
    ctx.setLineDash([5*px,3*px]);line(b.conduit,pipe,2.4);ctx.setLineDash([]);
    const mouth=b.conduit.at(-1);
    if(mouth)line([mouth,b.outlet],water,2.5);
    // Place one chevron at mid-length, with its tip pointing downhill.
    const path=b.open.map(screen);
    const lengths=path.slice(1).map(([x,y],i)=>Math.hypot(x-path[i][0],y-path[i][1]));
    let left=lengths.reduce((a,v)=>a+v,0)/2;
    for(let i=0;i<lengths.length;i++){
      if(left>lengths[i]){left-=lengths[i];continue;}
      if(lengths[i]<.01)continue;
      const [x,y]=path[i],dx=(path[i+1][0]-x)/lengths[i],dy=(path[i+1][1]-y)/lengths[i];
      const tx=x+dx*left,ty=y+dy*left;
      ctx.beginPath();ctx.moveTo(tx+dx*5*px,ty+dy*5*px);ctx.lineTo(tx+(-dx*4-dy*4)*px,ty+(-dy*4+dx*4)*px);
      ctx.lineTo(tx+(-dx*4+dy*4)*px,ty+(-dy*4-dx*4)*px);ctx.closePath();
      ctx.fillStyle=water;ctx.fill();break;
    }
    const [ox,oy]=screen(b.outlet);
    ctx.beginPath();ctx.arc(ox,oy,4*px,0,2*Math.PI);ctx.fillStyle=pipe;ctx.fill();ctx.strokeStyle="#faf8ef";ctx.lineWidth=1.4*px;ctx.stroke();
    if(ox>=0&&oy>=0&&ox<=ctx.canvas.width&&oy<=ctx.canvas.height)label(ox+7*px,oy-10*px,"Ispust u more");
  }
  if(selected){
    for(const inlet of d.inlets){
      const [x,y]=screen(inlet.grate);
      line([inlet.grate,inlet.mouth],water,1.3);
      ctx.fillStyle="#f8f6ed";ctx.fillRect(x-2.7*px,y-2.7*px,5.4*px,5.4*px);
      ctx.fillStyle=water;ctx.fillRect(x-1.9*px,y-1.9*px,3.8*px,3.8*px);
    }
    const first=d.branches[0];
    if(first){
      const [x,y]=screen(first.source);
      if(x>=0&&y>=0&&x<=ctx.canvas.width&&y<=ctx.canvas.height)label(x+6*px,y-14*px,d.branches.length>1?"Razvođe":"Početak kanala");
    }
  }
  ctx.restore();
}
