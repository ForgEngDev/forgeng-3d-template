import {growthColors,type GrowthPlan} from "./peninsulaGrowth.ts";

/** Trace half-cell land-use boundaries between survey stations, smoothing
 * stair steps while retaining breaks at railways and protected shorelines. */
export function growthDrawing(plan:GrowthPlan){
  const paths=growthColors.map(()=>new Path2D());
  for(let row=0;row<plan.rows-1;row++)for(let col=0;col<plan.cols-1;col++){
    const i=row*plan.cols+col;
    const values=[plan.uses[i],plan.uses[i+1],plan.uses[i+1+plan.cols],plan.uses[i+plan.cols]];
    if(values.every(v=>v===0))continue;
    const x=plan.west+(col+.5)*plan.step,z=plan.north+(row+.5)*plan.step,s=plan.step;
    const corners=[[x,z],[x+s,z],[x+s,z+s],[x,z+s]];
    for(const use of new Set(values)){
      if(!use)continue;
      const path=paths[use-1];
      if(values.every(v=>v===use)){path.rect(x,z,s,s);continue;}
      const bits=values.map(v=>Number(v===use));
      const mid=[x+s/2,z+s/2,bits.reduce((sum,v)=>sum+v,0)/4];
      for(let j=0;j<4;j++){
        const k=(j+1)%4,triangle=[[...corners[j],bits[j]],[...corners[k],bits[k]],mid];
        const cut:number[][]=[];
        for(let m=0;m<3;m++){
          const a=triangle[m],b=triangle[(m+1)%3];
          if(a[2]>=.5)cut.push(a);
          if((a[2]>=.5)!==(b[2]>=.5)){
            const f=(.5-a[2])/(b[2]-a[2]);cut.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
          }
        }
        if(cut.length>=3){path.moveTo(cut[0][0],cut[0][1]);for(const p of cut.slice(1))path.lineTo(p[0],p[1]);path.closePath();}
      }
    }
  }
  return paths;
}
export function drawGrowth(ctx:CanvasRenderingContext2D,paths:Path2D[],scale:number,left:number,top:number,pixel:number){
  for(const [k,path] of paths.entries()){
    ctx.save();
    ctx.setTransform(scale,0,0,scale,-left*scale,-top*scale);ctx.clip(path);
    ctx.resetTransform();
    const {width,height}=ctx.canvas;
    ctx.globalAlpha=.72;ctx.fillStyle=growthColors[k];ctx.fillRect(0,0,width,height);
    ctx.globalAlpha=.42;ctx.strokeStyle="#767668";ctx.lineWidth=.8*pixel;ctx.beginPath();
    for(let i=-height;i<width;i+=7*pixel){ctx.moveTo(i,0);ctx.lineTo(i+height,height);}ctx.stroke();
    ctx.restore();
  }
}
