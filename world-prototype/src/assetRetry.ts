export function isAssetNetworkError(error:unknown):boolean {
  if(!(error instanceof Error))return false;
  return error.name==="NetworkError" || error.name==="TimeoutError" ||
    /failed to fetch|fetch failed|network\s?error|load failed|network request failed|timed out|due to timeout|(?:HTTP |\()(?:408|429|5\d{2})\b/i.test(error.message);
}

/** Retry the individual read so one interrupted download cannot discard the scene. */
export async function retryAsset<T>(load:()=>Promise<T>,wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))):Promise<T>{
  for(const delay of [350,1100]){
    try {return await load();}
    catch(error){
      if(!isAssetNetworkError(error))throw error;
      await wait(delay);
    }
  }
  return load();
}
