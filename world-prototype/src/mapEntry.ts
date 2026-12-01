import {Unpackr} from "msgpackr/unpack";
import {TransportMap,type TransportChart} from "./transportMap.ts";

export async function openIslandMap(view:"plan"|"network",query:URLSearchParams){
  document.body.classList.add("map-page");
  document.getElementById("map-to-island")!.hidden=false;
  const loading=document.getElementById("loading")!;
  loading.textContent="Učitavanje karte ostrva…";
  try{
    const url=new URL(import.meta.env.BASE_URL+"island-chart.bin",document.baseURI);
    const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
    if(!response.ok||!response.body)throw Error("HTTP "+response.status);
    const bytes=await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const chart=new Unpackr().unpack(new Uint8Array(bytes)) as TransportChart;
    if(chart.format!==1||chart.relief.length!==512*512*4)throw Error("Nepoznat format karte");
    const events=new AbortController();
    const map=new TransportMap((id,polygon,address)=>{
      const target=new URL(location.href);
      target.search="";
      target.searchParams.set("view",address?.id??(id||"island"));
      if(polygon&&!address)target.searchParams.set("block",polygon.flat().join(","));
      location.assign(target);
    },events.signal,()=>query.get("route")??undefined);
    map.setChart(chart);map.enableTravel(true);
    loading.textContent="";
    if(view==="plan")map.openPlan(query.get("feature"));
    else map.open(query.get("route"));
  }catch(error){
    console.error("Island map startup",error);
    loading.textContent="Karta nije mogla da se učita. ";
    const retry=document.createElement("a");
    retry.textContent="Učitaj ponovo";retry.href=location.href;
    loading.append(retry);
  }
}
