import { fieldNoise, mix, smooth } from "./math.ts";

// Overlapping tilted ridges, specified in the local frame of the watershed.
// Each has a long dip slope on one side and a shorter scarp on the other.
const ridges=[
  {u:-30,v:-35,length:820,left:395,right:595,angle:-.18,rise:186},
  {u:16,v:8,length:338,left:156,right:310,angle:.41,rise:258},
  {u:296,v:-94,length:340,left:188,right:282,angle:-.49,rise:215},
  {u:-352,v:60,length:455,left:231,right:326,angle:-.82,rise:177},
  {u:-538,v:259,length:385,left:200,right:280,angle:.24,rise:101},
  {u:284,v:268,length:427,left:221,right:359,angle:1.16,rise:127},
  {u:597,v:-87,length:310,left:191,right:272,angle:.13,rise:114},
  {u:-65,v:-271,length:312,left:177,right:260,angle:.92,rise:137}
].map(r=>({...r,c:Math.cos(r.angle),s:Math.sin(r.angle)}));

export function mountainUplift(x:number,z:number,warp:number,seed:number) {
  const dx=x-1790,dz=z+600,along=.82*dx-.57*dz,across=.57*dx+.82*dz;
  if(Math.abs(along)>1500 || Math.abs(across)>1120)return 0;
  const u=along+46*fieldNoise(along/298,across/239,seed+71);
  const v=across+.48*warp+35*fieldNoise(across/247,along/216,seed+72);
  let ridge=0;
  for(const r of ridges){
    const a=u-r.u,b=v-r.v;
    const p=(a*r.c+b*r.s)/r.length, lateral=b*r.c-a*r.s;
    const q=lateral/(lateral<0?r.left:r.right);
    const radius=p*p+q*q;
    if(radius>=2.3)continue;
    const h=r.rise*(1-radius/2.3)**2;
    // A smooth union leaves a saddle between adjacent watersheds.
    const blend=Math.max(0,1-Math.abs(h-ridge)/28);
    ridge=Math.max(ridge,h)+7*blend*blend*smooth(Math.min(h,ridge)/18);
  }
  if(ridge<.01)return 0;
  // A long piedmont carries the forest up from the settlement. The open
  // hanging valley bends towards the spring and fans out at its lower end.
  const piedmont=41*smooth(ridge/99);
  const outlet=across-72, centre=-72+.38*outlet+101*fieldNoise(across/255,.62,seed+74);
  const valley=56*smooth(outlet/112)*(1-smooth((outlet-330)/292))*
    Math.exp(-(((u-centre)/(88+.18*Math.max(0,outlet)))**2));
  const outcrop=smooth((ridge-104)/82)*smooth((fieldNoise(u/245,v/213,seed+77)+.35)/.84);
  const crags=22*fieldNoise((u+.54*v)/93,(v-.54*u)/83,seed+75)+9*fieldNoise(v/43,u/58,seed+79);
  return Math.max(0,ridge+piedmont+outcrop*crags-valley*smooth(ridge/72));
}

/** Tilted beds pinch out along strike. Their hardness affects both erosion
 * and the appearance of the exposed rock after the river is cut. */
export function prepareBedrock(heights:Float32Array,uplift:Float32Array,side:number,step:number,relief:number,seed:number){
  const strength=new Float32Array(heights.length).fill(.5);
  if(relief<=0)return strength;
  for(let k=0;k<heights.length;k++){
    if(uplift[k]<=4)continue;
    const x=(k%side)*step,z=Math.floor(k/side)*step;
    const fold=fieldNoise(x/173,z/154,seed+103);
    const strike=.79*x-.61*z, dip=.61*x+.79*z;
    const section=(heights[k]/relief+.24*dip+28*fold)/27;
    const beds=fieldNoise(section,strike/122+fold,seed+104);
    strength[k]=smooth((beds+.32)/.89);
    const joints=fieldNoise(strike/46+fold,dip/38,seed+105);
    const bench=smooth((beds-.04)/.41)*smooth((joints+.65)/.72);
    heights[k]+=relief*smooth((uplift[k]-28)/70)*(bench-.25)*11;
  }
  return strength;
}

/** Weather the last exposed cross-section after the mobile sediment settles.
 * A harder bed forms a lip until a cross-joint interrupts it. Use the
 * undisturbed field for local slope so traversal order cannot imprint a grid. */
export function exposeRock(field:Float32Array,uplift:Float32Array,side:number,step:number,relief:number,seed:number){
  if(relief<=0)return;
  const shifts=new Float32Array(field.length);
  for(let k=side+1;k<field.length-side-1;k++){
    if(uplift[k]<=45)continue;
    const grade=Math.hypot(field[k+1]-field[k-1],field[k+side]-field[k-side])/(2*step*relief);
    const exposure=smooth((grade-.34)/.55)*smooth((uplift[k]-45)/62);
    if(!exposure)continue;
    const x=k%side*step,z=Math.floor(k/side)*step;
    const fold=fieldNoise(x/173,z/154,seed+103);
    const angle=2.8*fieldNoise(x/267,z/207,seed+109);
    const c=Math.cos(angle),s=Math.sin(angle);
    // Rotate local offsets around a smoothly displaced point. Intersect two
    // independent fracture fields, so ledges terminate inside a rock face.
    const dip=z+.27*field[k]/relief;
    const joint=fieldNoise(x/49+c*fold,dip/53+s*fold,seed+105);
    const bed=fieldNoise(x/75+s*joint,dip/86+c*joint,seed+110);
    const bluff=smooth((fold+.16)/.65);
    shifts[k]=relief*exposure*bluff*(10*smooth((bed+.1)/.5)*smooth((joint+.35)/.72)
      -4*smooth((.20-Math.abs(joint))/.20));
  }
  for(let k=0;k<field.length;k++)field[k]+=shifts[k];
}

/** The wooded western shoulder wraps above the tributary head. Its broad,
 * convex tread joins the foothills and the high saddle across the valley. */
export function westernShoulder(field:Float32Array,side:number,step:number,west:number,north:number,relief:number,seed:number){
  for(let j=Math.max(0,Math.floor((-810-north)/step));j<side && north+j*step<100;j++){
    const z=north+j*step;
    for(let i=Math.max(0,Math.floor((810-west)/step));i<side && west+i*step<1700;i++){
      const x=west+i*step,t=(x-880)/760;
      const centre=-145-365*smooth((t+.07)/.62)+28*fieldNoise(t*3,1,seed+80);
      const offset=z-centre,width=140+67*fieldNoise(t*3.4,2,seed+81);
      const k=j*side+i;
      const weight=smooth((t+.08)/.17)*(1-smooth((t-.87)/.20))
        *(1-smooth((Math.abs(offset)-.18*width)/width))*smooth((field[k]-8)/22);
      if(!weight)continue;
      const tread=38+191*Math.min(1.08,relief)*t+relief*(9-.00088*offset*offset+5*fieldNoise(x/110,z/100,seed+83));
      field[k]=mix(field[k],tread,weight*.98);
    }
  }
}

/** Stream-power incision on the mountain only. Drainage area is recomputed as
 * channels capture neighbouring slopes. Relaxing oversteep banks moves the
 * excavated divides back and deposits loose material in the adjacent ravines.
 * All lengths and elevations are in map metres. Runs once per landscape. */
export function erodeMountain(heights:Float32Array, uplift:Float32Array, side:number, step:number, relief:number,
  strength=new Float32Array(heights.length).fill(.5)) {
  if(relief<=0)return;
  const cells:number[]=[];
  for(let i=side+1;i<heights.length-side-1;i++){
    if(uplift[i]>4 && i%side!==0 && i%side!==side-1)cells.push(i);
  }
  const order=Uint32Array.from(cells);
  const area=new Float32Array(heights.length), receiver=new Int32Array(heights.length);
  const distance=new Float32Array(heights.length), debris=new Float32Array(heights.length);
  const offsets=[-side-1,-side,-side+1,-1,1,side-1,side,side+1];
  const lengths=[Math.SQRT2,1,Math.SQRT2,1,1,Math.SQRT2,1,Math.SQRT2].map(v=>v*step);
  const weights=new Float64Array(8);
  for(let pass=0;pass<12;pass++){
    order.sort((a,b)=>heights[b]-heights[a]);
    for(const k of order)area[k]=1;
    for(const k of order){
      let best=0, target=k, run=step, total=0;
      for(let d=0;d<8;d++){
        const n=k+offsets[d], grade=(heights[k]-heights[n])/lengths[d];
        if(grade>best){best=grade;target=n;run=lengths[d];}
        const drop=Math.max(0,grade);
        weights[d]=drop*drop*drop;total+=weights[d];
      }
      receiver[k]=target; distance[k]=run;
      if(total>0)for(let d=0;d<8;d++)area[k+offsets[d]]+=area[k]*weights[d]/total;
    }
    // Integrate from outlets uphill against the already lowered downstream
    // bed. This implicit step preserves the sign of each channel's grade.
    for(let j=order.length-1;j>=0;j--){
      const k=order[j], n=receiver[k];
      if(n===k)continue;
      const activity=smooth((uplift[k]-4)/32);
      const power=(1.12-.45*strength[k])*activity*Math.sqrt(area[k])/distance[k];
      heights[k]-=(heights[k]-heights[n])*power/(1+power);
    }
    // Move loose material across the entire bank, including the side slopes
    // above a channel. Each undirected edge exchanges mass once per sweep.
    for(let sweep=0;sweep<2;sweep++){
      for(const k of cells)debris[k]=0;
      for(const k of cells)for(let d=4;d<8;d++){
        const n=k+offsets[d];
        if(uplift[n]<=4)continue;
        const drop=heights[k]-heights[n], high=drop>0?k:n;
        const limit=(.57+.52*strength[high])*relief*lengths[d];
        const slip=Math.sign(drop)*Math.max(0,Math.abs(drop)-limit)*.11;
        debris[k]-=slip;debris[n]+=slip;
      }
      for(const k of cells)heights[k]+=debris[k];
    }
  }
}
