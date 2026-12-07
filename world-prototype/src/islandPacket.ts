import {Unpackr} from "msgpackr/unpack";
import {unpackGzipBody} from "./packetProgress.ts";

export type PacketOptions = Pick<RequestInit,"priority"> & {maxIdleMs?:number};

/** Decode one independently compressed file from the published island. */
export async function readPacket<T>(url: URL, signal: AbortSignal, {priority,maxIdleMs}:PacketOptions={}): Promise<T> {
  const idle=maxIdleMs===undefined?undefined:new AbortController();
  const requestSignal=idle?AbortSignal.any([signal,idle.signal]):signal;
  let timer:ReturnType<typeof setTimeout>|undefined;
  function resetIdle(){
    clearTimeout(timer);
    timer=setTimeout(()=>idle!.abort(new DOMException("Island packet download timed out","TimeoutError")),maxIdleMs);
  }
  try{
    if(idle)resetIdle();
    const response=await fetch(url,{signal:requestSignal,priority});
    if(!response.ok || !response.body)throw Error("Island packet HTTP "+response.status);
    const buffer=await unpackGzipBody(response,idle?resetIdle:undefined);
    requestSignal.throwIfAborted();
    return new Unpackr().unpack(new Uint8Array(buffer)) as T;
  }catch(error){
    requestSignal.throwIfAborted();
    throw error;
  }finally{
    clearTimeout(timer);
  }
}
