const coordinate = (position:number) => position/16;

export function deriveTerrainUvs(positions:Float32Array){
  if(positions.length%3)throw Error("Invalid terrain positions for UV reconstruction");
  const uvs=new Float32Array(2*positions.length/3);
  for(let p=0,uv=0;p<positions.length;p+=3,uv+=2){
    uvs[uv]=coordinate(positions[p]);
    uvs[uv+1]=coordinate(positions[p+2]);
  }
  return uvs;
}

export function canDeriveTerrainUvs(positions:Float32Array,uvs:Float32Array){
  if(positions.length%3 || uvs.length!==2*positions.length/3)return false;
  for(let p=0,uv=0;p<positions.length;p+=3,uv+=2){
    const x=positions[p],z=positions[p+2];
    if(!Number.isFinite(x) || !Number.isFinite(z) ||
      !Object.is(uvs[uv],Math.fround(coordinate(x))) || !Object.is(uvs[uv+1],Math.fround(coordinate(z))))return false;
  }
  return true;
}
