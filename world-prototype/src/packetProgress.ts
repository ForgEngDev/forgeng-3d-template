export type PacketProgress = (bytes:number,total?:number)=>void;

/** Count compressed payload bytes without buffering a second copy of the packet. */
export async function unpackGzipBody(response:Response,progress?:PacketProgress){
  if(!response.body)throw Error("Nedostaje sadržaj paketa");
  let stream=response.body;
  if(progress){
    const length=Number(response.headers.get("content-length"));
    const total=length>0&&!response.headers.get("content-encoding")?length:undefined;
    let bytes=0,last=performance.now();
    progress(bytes,total);
    stream=stream.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>,Uint8Array<ArrayBuffer>>({
      transform(chunk,controller){
        bytes+=chunk.byteLength;
        const now=performance.now();
        if(now-last>=180){progress(bytes,total);last=now;}
        controller.enqueue(chunk);
      },
      flush(){progress(bytes,total);},
    }));
  }
  return new Response(stream.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
