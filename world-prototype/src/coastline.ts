import type { XZ } from "./contracts.ts";
import { clamp, fieldNoise, mix, smooth } from "./math.ts";

// From the head of the eastern sound, round the cape and southern beaches
// to the western estuary. The same outline frames the peninsula overview.
export const peninsulaShore:XZ[]=[
  [.654,.43],[.687,.472],[.743,.457],
  [.763,.407],[.815,.41],[.846,.373],[.911,.376],[.941,.42],[.914,.493],
  [.862,.529],[.851,.58],[.889,.615],[.878,.684],[.907,.723],[.943,.75],
  [.887,.78],[.85,.834],[.792,.849],[.756,.895],[.685,.871],[.628,.938],
  [.559,.923],[.537,.872],[.55,.82],[.519,.774],[.49,.718],[.447,.704],
];

// Map fractions, clockwise from the western beach. Each pair of headlands
// encloses its own inlet. The eastern sound bends behind a narrow peninsula.
const shore: XZ[] = [
  [.074,.49],[.065,.445],[.091,.422],[.135,.416],[.166,.389],
  [.179,.352],[.151,.339],[.113,.352],[.092,.334],[.106,.307],
  [.129,.289],[.123,.261],[.084,.249],[.065,.217],[.056,.188],[.109,.168],[.15,.096],
  [.24,.061],[.296,.062],[.315,.105],[.295,.146],[.329,.207],
  [.36,.234],[.394,.286],[.438,.308],[.434,.245],[.405,.191],[.418,.169],[.472,.153],
  [.51,.102],[.635,.062],[.70,.071],[.738,.056],[.81,.135],[.855,.146],
  [.874,.203],[.939,.248],[.952,.309],[.908,.293],[.875,.269],
  [.807,.278],[.77,.321],[.71,.34],...peninsulaShore,
  [.444,.761],[.479,.804],[.462,.832],[.418,.838],[.385,.899],
  [.288,.908],[.238,.847],[.192,.851],[.156,.81],[.095,.823],
  [.073,.784],[.09,.745],[.065,.721],[.077,.688],[.121,.676],
  [.152,.647],[.166,.617],[.143,.603],[.122,.615],[.097,.609],
  [.084,.583],[.103,.556],[.096,.538],[.069,.524],
];

/** A coarse signed-distance field measures beach width consistently around
 * curved shores. Sampling it costs four reads on the existing runoff grid. */
export function islandCoast(seed:number, west:number, north:number, size:number) {
  let outline = shore.map(([u,v]):XZ => {
    const variation = smooth((u-.09)/.12);
    const margin=size*.06;
    return [clamp(u*size + variation*100*fieldNoise(9*u,9*v,seed+42),margin,size-margin),
      clamp(v*size + variation*110*fieldNoise(8*u,8*v,seed+43),margin,size-margin)];
  });
  for(let pass=0;pass<2;pass++){
    const rounded:XZ[]=[];
    outline.forEach(([x,z],i)=>{
      const [bx,bz]=outline[(i+1)%outline.length];
      for(const t of [.18,.82]) rounded.push([mix(x,bx,t),mix(z,bz,t)]);
    });
    outline=rounded;
  }
  const segments=outline.map(([x,z],i)=>{
    const [bx,bz]=outline[(i+1)%outline.length],dx=bx-x,dz=bz-z;
    return {x,z,bz,dx,dz,inv:1/(dx*dx+dz*dz)};
  });
  const cells=128, stride=cells+1, step=size/cells, field=new Float32Array(stride*stride);
  for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
    const x=i*step,z=j*step;
    let best=Infinity, inside=false;
    for(const s of segments){
      const rx=x-s.x,rz=z-s.z;
      if((s.z>z)!==(s.bz>z) && rx<s.dx*rz/s.dz) inside=!inside;
      const t=clamp((rx*s.dx+rz*s.dz)*s.inv,0,1);
      const ax=rx-t*s.dx,az=rz-t*s.dz;
      best=Math.min(best,ax*ax+az*az);
    }
    field[j*stride+i]=(inside?1:-1)*Math.sqrt(best);
  }
  return (x:number,z:number) => {
    const u=clamp((x-west)/step,0,cells),v=clamp((z-north)/step,0,cells);
    const i=Math.min(cells-1,Math.floor(u)),j=Math.min(cells-1,Math.floor(v)),k=j*stride+i;
    const distance=mix(mix(field[k],field[k+1],u-i),mix(field[k+stride],field[k+stride+1],u-i),v-j);
    const jaggedness=1-smooth((Math.abs(distance)-55)/125);
    return distance+jaggedness*(24*fieldNoise(x/82,z/82,seed+46)+8*fieldNoise(x/29,z/29,seed+47));
  };
}
