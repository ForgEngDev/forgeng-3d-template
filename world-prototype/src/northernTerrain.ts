import type {XZ} from "./contracts.ts";
import {clamp,fieldNoise,mix,smooth} from "./math.ts";
import {prepareBedrock,erodeMountain,exposeRock} from "./mountain.ts";

// Hydrographic control points in hundredths of the full island sheet. The
// large sound faces open water. Small rocky islands follow the eastern strike.
const mainland:XZ[]=[
  [4,30],[7,27],[13,24],[16,22],[13,21],[8,23],[4,22],[4,20],[5,17],[4,15],
  [8,13],[9,10],[12,9],[14,10],[17,9],[19,6],[24,4],[28,4],[29,7],[27,11],[28,14],[32,17],
  [35,16],[36,13],[35,10],[37,5],[40,3],[43,3],[46,5],[46,8],[44,11],[45,13],
  [48,14],[52,12],[54,10],[57,9],[59,6],[63,4],[66,4],[68,7],[69,11],[72,13],
  [74,11],[76,8],[80,8],[84,11],[86,12],[89,9],[92,8],[93,13],[90,17],[85,21],
  [87,22],[91,21],[95,19],[97,20],[96,25],[93,28],[94,30],[92,32],[89,32],[86,35],
  [88,37],[92,38],[95,40],[96,44],[93,46],[90,46],[88,49],[85,51],[83,48],
  [83,45],[80,44],[78,43],[78,40],[75,38],[73,35],[70,35],[68,37],[66,36],[65,34],
  [63,34],[60,36],[58,36],[55,40],[51,42],[48,45],[43,46],[39,44],[37,42],
  [33,42],[30,40],[27,37],[25,38],[23,36],[20,37],[16,35],[13,34],[12,31],
  [9,30],[6,32],[4,31],
];
const islands:XZ[][]=[
  [[91,51],[94,49],[96,49],[96,51],[94,52],[93,54],[91,54],[90,53]],
  [[83,56],[85,54],[88,53],[89,54],[87,56],[85,57],[83,57]],
  [[92,57],[94,56],[95,57],[94,58],[92,59]],
];

function shoreline(rings:XZ[][]){
  // Cut polygon corners before surveying the signed distance. Warp the
  // resulting contours at several wavelengths below the scale of each bay.
  const segments=rings.flatMap(ring=>{
    const coast=ring.flatMap((a,i)=>{
      const b=ring[(i+1)%ring.length];
      return [.16,.84].map(t=>[mix(a[0],b[0],t),mix(a[1],b[1],t)] as XZ);
    });
    return coast.map(([x,z],i)=>{
      const [bx,bz]=coast[(i+1)%coast.length],dx=bx-x,dz=bz-z;
      return {x,z,bz,dx,dz,inv:1/(dx*dx+dz*dz)};
    });
  });
  return (x:number,z:number)=>{
    let distance=Infinity,inside=false;
    for(const s of segments){
      const dx=x-s.x,dz=z-s.z;
      if((s.z>z)!==(s.bz>z) && dx<s.dx*dz/s.dz)inside=!inside;
      const t=clamp((dx*s.dx+dz*s.dz)*s.inv,0,1);
      distance=Math.min(distance,(dx-s.dx*t)**2+(dz-s.dz*t)**2);
    }
    return (inside?1:-1)*Math.sqrt(distance);
  };
}

// Each row is a continuous drainage divide. The final coordinate at each
// station is its elevation above the surrounding rolling country in metres.
const divides=[
  {width:3.7,line:[[9,20,15],[17,16,86],[24,11,154],[26,6,47]]},
  {width:4.9,line:[[14,31,24],[22,27,133],[31,25,273],[38,21,330],[40,15,175],[40,9,96],[41,4,25]]},
  {width:2.5,line:[[23,35,22],[28,31,95],[31,25,180]]},
  {width:3.4,line:[[30,15,30],[35,20,155],[38,21,200]]},
  {width:4.3,line:[[46,37,48],[54,31,165],[60,27,285],[66,22,341],[74,20,178],[81,15,91],[89,10,32]]},
  {width:2.9,line:[[54,19,43],[59,16,112],[62,11,194],[65,6,61]]},
  {width:2.7,line:[[60,27,155],[58,23,99],[59,16,63]]},
  {width:3.1,line:[[67,35,26],[72,31,106],[78,29,165],[84,24,95],[92,21,52]]},
  {width:3.7,line:[[79,32,110],[82,36,165],[86,41,128],[88,45,81],[85,49,29]]},
];
const spurs=divides.flatMap(({line,width})=>line.slice(1).map(([bx,bz,bh],i)=>{
  const [x,z,h]=line[i],dx=bx-x,dz=bz-z;
  return {x,z,h,dx,dz,dh:bh-h,inv:1/(dx*dx+dz*dz),slope:1/(width*width)};
}));

/** A drowned northern massif shares a low drainage divide with the existing
 * island. Its outer headlands and valley mouths are surveyed in the same field
 * as the interior. The original watershed and eastern ferry sound stay fixed. */
export type NorthernSurvey={bed:Float32Array;rock:Uint8Array;talus:Uint8Array;wet:Uint8Array};
export function northernTerrain(seed:number,relief:number,west:number,north:number,coreSize:number,extent:number,saved?:NorthernSurvey){
  const top=north+coreSize-extent, step=32, side=extent/step+1,unit=extent/100;
  const east=west+coreSize;
  const overlap=(x:number,z:number)=>smooth(Math.max((north+1900-z)/530,(x-east+256)/256));
  const outside=(x:number,z:number)=>Math.max(x-east,north-z,0);
  function buildSurvey(){
    const bed=new Float32Array(side*side),upliftField=new Float32Array(bed.length);
    const rock=new Uint8Array(bed.length),talus=new Uint8Array(bed.length),wet=new Uint8Array(bed.length);
    const coast=shoreline([mainland,...islands]);
    const active:number[]=[];
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const x=west+i*step,z=top+j*step,k=i+j*side;
      if((!outside(x,z)&&!overlap(x,z)) || z>top+.63*extent){bed[k]=-155;continue;}
      const u=(x-west)/unit,v=(z-top)/unit;
      const wx=u+1.15*fieldNoise(x/690,z/690,seed+411),wz=v+1.05*fieldNoise(x/730,z/730,seed+412);
      const d=unit*coast(wx,wz),near=1-smooth((Math.abs(d)-100)/360);
      const inland=d+near*(89*fieldNoise(x/240,z/215,seed+413)+32*fieldNoise(x/94,z/91,seed+428)
        +10*fieldNoise(x/41,z/42,seed+429));
      const exposure=smooth(.5+.85*fieldNoise(x/550,z/610,seed+414));
      const shoreGrade=.092+.15*exposure;
      if(inland<0){bed[k]=Math.max(-155,inland*shoreGrade);continue;}
      // Folded spurs descend between embayments. The north-south alluvial valley
      // crosses the folds and carries the road from the terraces to the north sea.
      const crestX=wx+.9*fieldNoise(x/430,z/410,seed+415);
      const crestZ=wz+.9*fieldNoise(x/460,z/440,seed+416);
      let uplift=0;
      for(const s of spurs){
        const dx=crestX-s.x,dz=crestZ-s.z,t=clamp((dx*s.dx+dz*s.dz)*s.inv,0,1);
        const span=((dx-s.dx*t)**2+(dz-s.dz*t)**2)*s.slope;
        if(span<6)uplift=Math.max(uplift,(s.h+s.dh*t)*Math.exp(-span));
      }
      const valleyX=4490+240*Math.sin((z+4600)/1070)+105*Math.sin((z+4500)/570);
      const valleyDistance=(x-valleyX)/(490+160*Math.cos((z+5100)/700));
      const valley=1-.94*Math.exp(-valleyDistance*valleyDistance);
      const hills=fieldNoise(x/330,z/290,seed+417),beds=fieldNoise((x+.63*z)/153,(z-.63*x)/245,seed+418);
      const inlandRise=smooth(inland/mix(590,265,exposure));
      const layers=valley*uplift*(.90+.16*hills+.032*beds)+(5+11*valley)*hills+3.7*beds;
      upliftField[k]=Math.max(0,uplift-35)*valley*inlandRise;
      rock[k]=Math.round(255*clamp(.26+.51*smooth(uplift/170)*valley+.15*beds+.08*exposure,0,1));
      bed[k]=Math.min(inland*shoreGrade,23)+inlandRise*(10+.025*Math.min(1200,inland)+relief*layers);
      if(i>0&&j>0&&i<side-1&&j<side-1)active.push(k);
    }
    // Erode the divides with the same bedrock and stream-power model as the old
    // island. Wet ground and footslope debris are measured on the resulting bed.
    const strength=prepareBedrock(bed,upliftField,side,step,relief,seed+420);
    erodeMountain(bed,upliftField,side,step,relief,strength);
    exposeRock(bed,upliftField,side,step,relief,seed+420);
    active.sort((a,b)=>bed[b]-bed[a]);
    const flow=new Float32Array(bed.length).fill(1),cut=new Float32Array(bed.length),debris=new Float32Array(bed.length);
    const neighbors=[-side-1,-side,-side+1,-1,1,side-1,side,side+1];
    for(const k of active){
      rock[k]=Math.round(mix(rock[k],255*strength[k],smooth(upliftField[k]/86)));
      let downhill=k,grade=0;
      for(const d of neighbors){
        const g=(bed[k]-bed[k+d])/(Math.abs(d)===1||Math.abs(d)===side?step:step*Math.SQRT2);
        if(g>grade){grade=g;downhill=k+d;}
      }
      const drainage=Math.log1p(flow[k]);
      const load=Math.min(6,debris[k]+smooth((grade-.27)/.45)*rock[k]/255);
      const deposited=load*(.09+.82*(1-smooth((grade-.09)/.4)));
      if(downhill!==k){flow[downhill]+=flow[k];debris[downhill]+=(load-deposited)*.88;}
      cut[k]=smooth((bed[k]-12)/46)*Math.min(53,relief*(3+2.8*(1-rock[k]/255))*drainage*Math.sqrt(grade));
      talus[k]=Math.round(255*smooth(deposited/1.15)*(1-smooth((flow[k]-90)/320)));
      wet[k]=Math.round(215*smooth((drainage-3.6)/2.6)*(1-smooth((grade-.04)/.14)));
    }
    for(const k of active)bed[k]-=(4*cut[k]+cut[k-1]+cut[k+1]+cut[k-side]+cut[k+side])/8;

    return {bed,rock,talus,wet};
  }
  const survey=saved??buildSurvey();
  const {bed,rock,talus,wet}=survey;
  function sample(field:Float32Array|Uint8Array,x:number,z:number){
    const u=clamp((x-west)/step,0,side-1),v=clamp((z-top)/step,0,side-1);
    const i=Math.min(Math.floor(u),side-2),j=Math.min(Math.floor(v),side-2),k=i+j*side;
    return mix(mix(field[k],field[k+1],u-i),mix(field[k+side],field[k+side+1],u-i),v-j);
  }
  const height=(x:number,z:number,coreHeight:(x:number,z:number)=>number)=>{
    const beyond=outside(x,z),weight=beyond?1:overlap(x,z);
    if(!weight)return coreHeight(x,z);
    const h=sample(bed,x,z);
    if(beyond>=320)return h;
    const existing=coreHeight(x,z);
    return mix(existing,mix(Math.max(existing,h),h,smooth(beyond/320)),weight);
  };
  return Object.assign(height,{survey,
    rockStrengthAt:(x:number,z:number)=>sample(rock,x,z)/255,
    talusAt:(x:number,z:number)=>sample(talus,x,z)/255,
    wetAt:(x:number,z:number)=>sample(wet,x,z)/255,
  });
}
