import {isAssetNetworkError} from "./assetRetry.ts";

function waitForRetry(ms:number, signal:AbortSignal):Promise<void>{
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const timer=setTimeout(()=>{
      signal.removeEventListener("abort",abort);
      resolve();
    },ms);
    function abort(){
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort",abort,{once:true});
  });
}

/** Keep completed zones while an individual file waits for the network to return. */
export async function retrySectorFile<T>(url:URL,signal:AbortSignal,load:()=>Promise<T>,
  onRetry:(detail:string)=>void,wait=waitForRetry):Promise<T>{
  const delays=[500,2000,5000,10000,20000,30000];
  const name=url.pathname.split("/").at(-1);
  for(let attempt=0;;attempt++){
    signal.throwIfAborted();
    try{return await load();}
    catch(error){
      signal.throwIfAborted();
      const detail=error instanceof Error?error.message:String(error);
      if(!isAssetNetworkError(error)||attempt===delays.length)
        throw new Error(`${name} · ${detail}`,{cause:error});
      const delay=delays[attempt];
      onRetry(`Prekid veze · ${name} · novi pokušaj za ${delay/1000} s`);
      await wait(delay,signal);
    }
  }
}
