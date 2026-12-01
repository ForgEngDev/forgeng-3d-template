import {CORE_NORTH,CORE_SIZE,CORE_WEST} from "./terrain.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import type {Road,V3} from "./contracts.ts";

interface DriveStop {id:string;name:string;point:V3;km:number;kind:"road"}
const cache=new WeakMap<Road[],DriveStop[]>();

/** Link the travel menu and map to the same surveyed station on every seed. */
export function motorwayDriveStops(roads:Road[]){
  const existing=cache.get(roads);if(existing)return existing;
  const route=motorwayRoute(roads),stops:DriveStop[]=[];
  if(route){
    let north=0,east=0,nDepth=-Infinity,eDepth=-Infinity,longest=0,boreStart=0,tunnel=0;
    // Leave time to see the surrounding land before entering a bore. Trim each
    // continuous open stretch at both ends, whichever way the camera travels.
    let dryFirst=-1;
    function visitDry(first:number,last:number){
      const st=route!.stations,length=st[last]-st[first],margin=Math.min(230,length*.32);
      const shortfall=Math.max(0,460-length)*4;
      for(let i=first+1;i<=last;i++){
        const s=Math.max(st[first]+margin,Math.min(st[last]-margin,(st[i-1]+st[i])/2));
        const {p}=route!.frame(s),dn=CORE_NORTH-p[2],de=p[0]-CORE_WEST-CORE_SIZE;
        if(dn>350&&dn-shortfall>nDepth){nDepth=dn-shortfall;north=s;}
        if(de>350&&de-shortfall>eDepth){eDepth=de-shortfall;east=s;}
      }
    }
    for(let i=1;i<route.stations.length;i++){
      const a=route.stations[i-1],b=route.stations[i],{elevated,bridge}=route.frame((a+b)/2);
      if(!elevated||bridge)boreStart=b;
      else if(b-boreStart>longest){longest=b-boreStart;tunnel=boreStart+longest*.45;}
      if(!elevated&&dryFirst<0)dryFirst=i-1;
      if(elevated&&dryFirst>=0){visitDry(dryFirst,i-1);dryFirst=-1;}
    }
    if(dryFirst>=0)visitDry(dryFirst,route.stations.length-1);
    function add(id:string,name:string,s:number){
      if(s)stops.push({id,name,km:s/1000,point:route!.frame(s).p,kind:"road"});
    }
    add("drive-north","A1 · severni deo ostrva",north);
    add("drive-east","A1 · istočni deo ostrva",east);
    if(longest>100)add("drive-tunnel","A1 · vožnja kroz tunel",tunnel);
  }
  cache.set(roads,stops);
  return stops;
}
