// Window origins use the actor grid's 16 m spacing. At 1.5 m between samples
// they occupy three half-metre phases on each axis. Bake every phase exactly.
export function bakeReflectionGround(ground) {
  const left=5584,top=-496,width=1344,height=896,windowSize=128;
  const data=new Uint8Array(width*height*6);
  for(const roads of [false,true]) {
    const plane=roads?width*height*3:0;
    for(let row=0;row<height;row+=windowSize*3)for(let col=0;col<width;col+=windowSize*3){
      for(let z=0;z<3;z++)for(let x=0;x<3;x++){
        const pixels=ground.sample([left+(col+x)/2,0,top+(row+z)/2],roads);
        for(let j=0;j<windowSize&&row+z+j*3<height;j++)for(let i=0;i<windowSize&&col+x+i*3<width;i++){
          const src=4*(j*windowSize+i),dst=plane+3*((row+z+j*3)*width+col+x+i*3);
          const encoded=256*pixels[src]+pixels[src+1];
          if(encoded===0||encoded===65535)throw Error("Reflection ground exceeds its absolute height range");
          data[dst]=pixels[src];data[dst+1]=pixels[src+1];data[dst+2]=pixels[src+2];
        }
      }
    }
  }
  return {version:1,left,top,width,height,data};
}
