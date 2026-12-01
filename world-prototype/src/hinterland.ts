import { clamp, fieldNoise, mix, smooth } from "./math.ts";
import { erodedFace } from "./rockFace.ts";
import { islandCoast } from "./coastline.ts";
import { riverBed } from "./riverBed.ts";
import { carveWatershed, watershedSamples, type WatershedSurvey } from "./watershed.ts";
import { erodeMountain, exposeRock, mountainUplift, prepareBedrock, westernShoulder } from "./mountain.ts";
import { northernTerrain, type NorthernSurvey } from "./northernTerrain.ts";

export type BasinSurvey={field:Float32Array;strength:Float32Array;exposure:Float32Array;talus:Uint8Array;drainage:WatershedSurvey};
export type LandSurvey={basin:BasinSurvey;north?:NorthernSurvey};

/** Runoff on an 8 m grid. Heights are in metres and flow is accumulated from
 * high cells into their steepest downhill neighbour before cutting channels. */
export function hinterland(seed:number, relief:number, west:number, north:number, size:number, extent=size,saved?:LandSurvey) {
  // Simulate catchments in basin coordinates. Land, elevation, river stage
  // and channel width share one transform; buildings are placed in metres.
  const scale=size/4096, left=-384, top=-1920;
  const basin=basinField(seed,relief,left,top,4096,saved?.basin);
  const bx=(x:number)=>left+(x-west)/scale, bz=(z:number)=>top+(z-north)/scale;
  const channels=basin.channels.map(path=>path.map(p=>({...p,x:west+(p.x-left)*scale,
    z:north+(p.z-top)*scale,level:p.level*scale,width:p.width*scale})));
  const bed=riverBed(channels,(x,z)=>basin.bankSupport(bx(x),bz(z)));
  // A shallow gravel riffle on a gentle reach, with dry approaches on both banks.
  const fork=channels[1];
  let selected=Math.floor(fork.length*.45),least=Infinity;
  for(let i=Math.floor(fork.length*.22);i<fork.length*.76;i++){
    const a=fork[i-1],b=fork[i+1],length=Math.hypot(b.x-a.x,b.z-a.z);
    const score=Math.abs(a.level-b.level)/length+Math.max(0,5-fork[i].level);
    if(score<least){least=score;selected=i;}
  }
  const f=fork[selected],before=fork[selected-1],after=fork[selected+1];
  const run=Math.hypot(after.x-before.x,after.z-before.z);
  const ford={...f,dx:(after.x-before.x)/run,dz:(after.z-before.z)/run};
  const inFord=(x:number,z:number)=>Math.abs((x-f.x)*ford.dx+(z-f.z)*ford.dz)<18 &&
    Math.abs((z-f.z)*ford.dx-(x-f.x)*ford.dz)<f.width+32;
  const coreHeight=(x:number,z:number)=>{
    const weight=smooth(Math.max((x-820)/400,(Math.abs(z)-1040)/510,(-x-280)/240));
    if(weight===0)return basin(x,z);
    const regional=scale*basin(bx(x),bz(z));
    const ground=weight===1?regional:mix(basin(x,z),regional,weight);
    let gravel=0;
    if(Math.abs(x-f.x)+Math.abs(z-f.z)<180){
      const along=(x-f.x)*ford.dx+(z-f.z)*ford.dz;
      const across=Math.abs((z-f.z)*ford.dx-(x-f.x)*ford.dz);
      gravel=(1-smooth((Math.abs(along)-18)/32))*(1-smooth((across-f.width-20)/32));
    }
    return bed.height(x,z,ground,gravel);
  };
  const survey:LandSurvey={basin:basin.survey};
  const original=Object.assign(coreHeight,{survey,channels,ford,inFord,riverStep:bed.step,
    coreCoastDistance:(x:number,z:number)=>scale*basin.coast(bx(x),bz(z)),
    wetAt:(x:number,z:number)=>basin.wetAt(bx(x),bz(z)),
    barAt:(x:number,z:number)=>basin.barAt(bx(x),bz(z)),waterAt:bed.stage,
    talusAt:(x:number,z:number)=>basin.talusAt(bx(x),bz(z)),
    rockStrengthAt:(x:number,z:number)=>basin.rockStrengthAt(bx(x),bz(z))});
  const extension=extent>size?northernTerrain(seed,relief,west,north,size,extent,saved?.north):undefined;
  survey.north=extension?.survey;
  if(!extension)return Object.assign(original,{coreHeight:original});
  const field=(key:"talusAt"|"rockStrengthAt"|"wetAt")=>(x:number,z:number)=>{
    const w=smooth((Math.max(north-z,x-west-size)+160)/320);
    if(w===0)return original[key](x,z);
    if(w===1)return extension[key](x,z);
    return mix(original[key](x,z),extension[key](x,z),w);
  };
  const landscape=Object.assign((x:number,z:number)=>extension(x,z,original),original,{
    wetAt:field("wetAt"),talusAt:field("talusAt"),rockStrengthAt:field("rockStrengthAt"),
  });
  return Object.assign(landscape,{coreHeight:original});
}

function basinField(seed:number, relief:number, west:number, north:number, size:number,saved?:BasinSurvey) {
  const step=8, side=size/step+1, count=side*side;
  const coast=islandCoast(seed,west,north,size);
  // The last floodplain narrows into the beach. Beyond the surveyed coast
  // the river can scour the seabed, but its dry-bank profile cannot raise it.
  const bankSupport=(x:number,z:number)=>smooth(coast(x,z)/32);
  function buildSurvey(){
    const heights=new Float32Array(count), incision=new Float32Array(count);
    const sediment=new Float32Array(count);
    const rockLoad=new Float32Array(count), talus=new Uint8Array(count);
    const flow=new Float32Array(count).fill(1);
    const order=Uint32Array.from({length:count},(_,i)=>i);
    const uplift=new Float32Array(count);
    for (let j=0;j<side;j++) {
      const z=north+j*step;
      const shore=-88+25*fieldNoise(z/143,0.37,seed)+10*fieldNoise(z/53,0.71,seed+1)
        +smooth((Math.abs(z)-1024)/300)*130*fieldNoise(z/440,.6,seed+41);
      const westBeach=1-smooth((Math.abs(z)-128)/115);
      for (let i=0;i<side;i++) {
        const x=west+i*step;
        const inland=mix(coast(x,z),x-shore,westBeach*(1-smooth((x-230)/240)));
        const warp=fieldNoise(x/190,z/190,seed+2)*48;
        const u=(0.8*x+0.6*z+warp)/146, v=(0.8*z-0.6*x)/146;
        const hills=fieldNoise(u,v,seed+3);
        const ridge=1-Math.abs(fieldNoise(u*1.6+2.4,v*1.6,seed+4));
        const upland=smooth(inland/210);
        const regional=smooth((x-700)/420);
        const folded=24*hills+21*ridge*ridge+4*fieldNoise(x/39,z/39,seed+5);
        const spurs=25*fieldNoise((x+warp)/440,z/330,seed+9)+
          13*fieldNoise(u*.57,v*.69,seed+3)+5*ridge*ridge;
        uplift[j*side+i]=upland*mountainUplift(x,z,warp,seed);
        heights[j*side+i]=Math.min(inland*0.11,12)+upland*(6+0.029*inland+
          relief*mix(folded,spurs,regional))+relief*uplift[j*side+i];
      }
    }
    const strength=prepareBedrock(heights,uplift,side,step,relief,seed);
    erodeMountain(heights,uplift,side,step,relief,strength);
    order.sort((a,b)=>heights[b]-heights[a]);
    const drops=new Float64Array(8),neighbors=new Int32Array(8);
    for (const k of order) {
      const x=k%side,z=Math.floor(k/side);
      let slope=0,sum=0,nDown=0;
      for (let dz=-1;dz<=1;dz++) for (let dx=-1;dx<=1;dx++) {
        if ((!dx && !dz) || x+dx<0 || x+dx>=side || z+dz<0 || z+dz>=side) continue;
        const n=k+dz*side+dx, grade=(heights[k]-heights[n])/(step*(dx && dz ? Math.SQRT2 : 1));
        if(grade<=0)continue;
        neighbors[nDown]=n;drops[nDown++]=grade*grade;
        sum+=grade*grade;slope=Math.max(slope,grade);
      }
      const active=smooth(heights[k]/12);
      const cut=relief*Math.min(11,1.45*Math.log1p(flow[k])*Math.sqrt(slope))*active;
      const deposit=active*Math.min(2.8,sediment[k]*(1-smooth(slope/.27))*.48);
      incision[k]=cut-deposit;
      const load=sediment[k]+cut-deposit;
      // Only steep exposed rock contributes coarse debris. Transport it down the
      // same catchment as water; a break in slope catches it in a footslope fan.
      const source=smooth((uplift[k]-25)/65)*smooth((slope-.40)/.54)*(.55+.45*strength[k]);
      const coarse=Math.min(6,rockLoad[k]+source);
      const retained=coarse*(.06+.86*(1-smooth((slope-.12)/.51)));
      talus[k]=Math.round(255*smooth(retained/1.45)*(1-smooth((flow[k]-110)/340)));
      const mobile=(coarse-retained)*.93;
      for(let i=0;i<nDown;i++){
        const share=drops[i]/sum;
        flow[neighbors[i]]+=flow[k]*share;
        sediment[neighbors[i]]+=load*share;
        rockLoad[neighbors[i]]+=mobile*share;
      }
    }
    for (let j=1;j<side-1;j++) for(let i=1;i<side-1;i++) {
      const k=j*side+i;
      heights[k]-=(4*incision[k]+incision[k-1]+incision[k+1]+incision[k-side]+incision[k+side])/8;
    }
    // Round the one-cell teeth left by discrete drainage and sharp ridge crests.
    // Symmetric filtering preserves broad drainage and never shifts the shoreline.
    const field=heights.slice();
    for(let j=1;j<side-1;j++)for(let i=1;i<side-1;i++){
      const k=j*side+i;
      const adjacent=heights[k-1]+heights[k+1]+heights[k-side]+heights[k+side];
      const corners=heights[k-side-1]+heights[k-side+1]+heights[k+side-1]+heights[k+side+1];
      field[k]=mix(heights[k],(4*heights[k]+2*adjacent+corners)/16,.75*smooth((heights[k]-4)/12));
    }
    exposeRock(field,uplift,side,step,relief,seed);
    westernShoulder(field,side,step,west,north,relief,seed);
    const basin=carveWatershed(field,side,step,west,north,seed,bankSupport);
    const exposure=new Float32Array(count);
    for(let j=1;j<side-1;j++)for(let i=1;i<side-1;i++){
      const k=j*side+i;
      const grade=Math.hypot(field[k+1]-field[k-1],field[k+side]-field[k-side])/(2*step);
      const bank=smooth((field[k]-basin.waterAt(west+i*step,north+j*step)+.4)/2.8);
      exposure[k]=smooth((grade-.26)/.34)*smooth((field[k]-5)/8)*bank;
    }
    return {field,strength,exposure,talus,drainage:basin.survey};
  }
  const survey=saved??buildSurvey();
  const {field,strength,exposure,talus}=survey;
  const basin=watershedSamples(survey.drainage,side,step,west,north);
  // Cubic B-spline reconstruction has a continuous tangent at the old runoff grid
  // lines. Its positive weights also prevent overshoot on rounded summits.
  function row(k:number,t:number,i:number){
    const a=field[i===0?k:k-1], b=field[k], c=field[k+1], d=field[i===side-2?k+1:k+2];
    return (a+4*b+c + t*(3*(c-a)+t*(3*(a-2*b+c)+t*(d-a+3*(b-c)))))/6;
  }
  const fan=(k:number,tx:number,tz:number)=>mix(mix(talus[k],talus[k+1],tx),mix(talus[k+side],talus[k+side+1],tx),tz)/255;
  const talusAt=(x:number,z:number)=>{
    const u=clamp((x-west)/step,0,side-1),v=clamp((z-north)/step,0,side-1);
    const i=Math.min(side-2,Math.floor(u)),j=Math.min(side-2,Math.floor(v));
    return fan(j*side+i,u-i,v-j);
  };
  const height=(x:number,z:number) => {
    const u=clamp((x-west)/step,0,side-1), v=clamp((z-north)/step,0,side-1);
    const i=Math.min(side-2,Math.floor(u)), j=Math.min(side-2,Math.floor(v)), k=j*side+i;
    const tx=u-i,tz=v-j;
    const a=row(j===0?k:k-side,tx,i),b=row(k,tx,i),c=row(k+side,tx,i),d=row(j===side-2?k+side:k+2*side,tx,i);
    const h=(a+4*b+c + tz*(3*(c-a)+tz*(3*(a-2*b+c)+tz*(d-a+3*(b-c)))))/6;
    const rock=mix(mix(exposure[k],exposure[k+1],tx),mix(exposure[k+side],exposure[k+side+1],tx),tz);
    // Loose stones bury the bottom of fractured faces, smoothing their apron.
    // Keep the existing carved riverbed and its walking ford at their design stage.
    const scree=fan(k,tx,tz);
    let apron=0;
    if(scree>.008)apron=scree*smooth((h-180)/40)*smooth((h-basin.waterAt(x,z)-3)/7);
    const local=h+relief*1.35*apron;
    if(rock<.005)return local;
    // Oblique fracture sets split the mass into blocks of unequal width.
    // The bedding is a secondary feature, interrupted by gullies and slipped blocks.
    const along=.82*x+.57*z, across=-.57*x+.82*z;
    const warp=fieldNoise(along/24,across/24,seed+30);
    const fault=fieldNoise(along/9+warp,across/16+h/31,seed+31);
    const cross=fieldNoise(across/7.5-warp,along/11-h/25,seed+32);
    const cut=1-smooth(Math.min(Math.abs(fault)*3.8,Math.abs(cross)*5.3));
    const block=smooth((fault+.27)/.54);
    const seam=h*.28+along*.045+warp*.72+block*.38;
    const phase=seam-Math.floor(seam);
    const shelf=(smooth(phase/.48)-phase-.26)*smooth((cross+.43)/.72);
    return local+relief*rock*(1-.80*apron)*(erodedFace(x,z,h)+.9*block-.45-.85*cut+.62*shelf);
  };
  // The material bake queries the centres of the 8 m cells.
  const rockStrengthAt=(x:number,z:number)=>{
    const i=clamp(Math.floor((x-west)/step),0,side-2),j=clamp(Math.floor((z-north)/step),0,side-2);
    const k=j*side+i;
    return .25*(strength[k]+strength[k+1]+strength[k+side]+strength[k+side+1]);
  };
  return Object.assign(height,basin,{survey,rockStrengthAt,talusAt,coast,bankSupport});
}
