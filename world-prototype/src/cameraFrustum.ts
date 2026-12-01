export type OutsideSphere = (x:number,y:number,z:number,radius:number)=>boolean;

/** World-space planes for the WebGPU clip volume (-w..w, -w..w, 0..w). */
export function createCameraFrustum(m:ArrayLike<number>) {
  const planes:number[]=[];
  function plane(a:number,b:number,c:number,d:number) {
    const length=Math.hypot(a,b,c);
    if(length)planes.push(a/length,b/length,c/length,d/length);
  }
  for(const row of [0,1])for(const sign of [1,-1]) {
    plane(m[3]+sign*m[row],m[7]+sign*m[4+row],m[11]+sign*m[8+row],m[15]+sign*m[12+row]);
  }
  plane(m[2],m[6],m[10],m[14]);
  plane(m[3]-m[2],m[7]-m[6],m[11]-m[10],m[15]-m[14]);

  const outsideSphere:OutsideSphere=(x,y,z,radius)=>{
    // A centimetre accommodates float32 rounding on kilometre-scale world coordinates.
    for(let i=0;i<planes.length;i+=4)
      if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]<-radius-.01)return true;
    return false;
  };
  return {outsideSphere};
}
