import type {Road,V3,World,XZ} from "./contracts.ts";
import {isPublishedIsland} from "./contracts.ts";
import {offset,trackRadius,unit,xz} from "./islandRailAlignment.ts";
import type {IslandRailLine} from "./islandRail.ts";
import {airportClearance} from "./islandAir.ts";
import {Terrain} from "./terrain.ts";
import {alignment,at,branchGradeLimit as limit,chainage,nearest,reserveRailParcels,streetHallAccess,terminalTurnout,transferStation,vertical} from "./branchRailSurvey.ts";

export const westInletId="west-inlet",northGateId="north-gate",westgateId="westgate-market";
const spacing=9.55;
const westgateCentre:XZ=[3850,-4206];
const westInletKnots:XZ[]=[
  [563,-2610],[650,-2820],[773,-3010],[890,-3140],[1080,-3225],[1230,-3390],
  [1360,-3660],[1570,-3785],[1910,-3845],[2290,-3775],[2660,-3795],[3060,-3890],
  [3500,-3920],westgateCentre,[4280,-4210.5],[4450,-4215],[4630,-4160],
];
export function addWestInletRail(world:World){
  const region=world.region,rail=region?.islandRail;
  const spine=rail?.lines.find(l=>l.id==="regional"),north=rail?.stations.find(s=>s.id==="north");
  if(!isPublishedIsland(world.settings)||!region||!rail||!spine?.structures||!north||rail.lines.some(l=>l.id===westInletId))return;
  const t=new Terrain(world.settings,world.earthworks).enableCache();
  const roads=[...world.roads,...region.roads],spineXZ=spine.points.map(xz),spineChain=chainage(spineXZ);
  const northIndex=spine.stops[spine.stations.indexOf(north.id)];
  const gateIndex=nearest(spineXZ,[4791,-3860]);
  const n=spine.points[northIndex],g=spine.points[gateIndex];
  const gateDir=unit(spineXZ[gateIndex-2],spineXZ[gateIndex+2]);
  const gate=transferStation(northGateId,"North Gate Junction",g,gateDir,1,roads,t,{spacing,line:westInletId});
  if(!gate)return;
  const N=(u:number)=>offset(xz(n),north.direction,u,spacing);
  const G=(u:number)=>offset(xz(g),gateDir,u,-spacing);
  const knots=[N(44),N(0),N(-96),...westInletKnots,G(48),G(0),G(-44)];
  const nDir:XZ=[-north.direction[0],-north.direction[1]],gDir:XZ=[-gateDir[0],-gateDir[1]];
  const headings=new Map<number,XZ>([[0,nDir],[1,nDir],[2,nDir],[knots.length-3,gDir],[knots.length-2,gDir],[knots.length-1,gDir]]);
  const {points,indexes}=alignment(knots,headings);
  const westIndex=indexes[knots.indexOf(westgateCentre)];
  const stops=[indexes[1],westIndex,indexes.at(-2)!];
  const westDirection=unit(points[westIndex-3],points[westIndex+3]);
  const entrance=transferStation(westgateId,"Westgate Market",at(westgateCentre,0),westDirection,-1,roads,t);
  if(!entrance)return;
  const westHeight=entrance.access[1]+.60-1.02;
  const profile=vertical(points,stops,new Map([[0,n[1]],[stops[0],n[1]],[westIndex,westHeight],[stops[2],g[1]],[points.length-1,g[1]]]),
    roads,rail.lines.filter(l=>l!==spine).map(l=>({id:l.id,points:l.points,width:12} as Road)),t);
  if(!profile||points.some(p=>airportClearance(region.airports?.airports??[],...p,8))||
    points.slice(2).some((c,i)=>trackRadius(points[i],points[i+1],c)<80))return;
  const westgate=transferStation(westgateId,"Westgate Market",profile.points[westIndex],westDirection,-1,roads,t);
  if(!westgate||!streetHallAccess(westgate,roads))return;
  const line:IslandRailLine={...profile,id:westInletId,name:"RB3 · West Inlet",kind:"regional",singleTrack:true,speedKph:115,
    stops,stations:[north.id,westgate.id,gate.id]};
  // Regrade locally into the level platform, retaining the through line's
  // grade and vertical curvature limits on both sides.
  const centre=spineChain[gateIndex],h=spine.points.map(p=>p[1]);
  const first=spineChain.findIndex(s=>s>=centre-480),last=spineChain.findIndex(s=>s>=centre+295);
  for(let i=first+1;i<last;i++){
    const run=Math.max(0,Math.abs(spineChain[i]-centre)-22);
    const rise=limit*(run<34?run*run/68:run-17);
    h[i]=Math.max(g[1]-rise,Math.min(g[1]+rise,h[i]));
  }
  const fixed=(i:number)=>i<=first||i>=last||Math.abs(spineChain[i]-centre)<=22;
  function restrict(indices:number[],weights:number[],bound:number){
    let value=0,norm=0;
    for(const [j,i] of indices.entries()){
      value+=weights[j]*h[i];
      if(!fixed(i))norm+=weights[j]**2;
    }
    const excess=Math.abs(value)-bound;
    if(excess<=0||!norm)return 0;
    const step=Math.sign(value)*excess/norm;
    for(const [j,i] of indices.entries())if(!fixed(i))h[i]-=weights[j]*step;
    return excess;
  }
  for(let pass=0;pass<30000;pass++){
    let change=0;
    for(let k=first;k<=last;k++){
      const i=pass%2?first+last-k:k;
      const ab=spineChain[i]-spineChain[i-1],bc=spineChain[i+1]-spineChain[i];
      change=Math.max(change,restrict([i-1,i,i+1],[1/ab,-1/ab-1/bc,1/bc],.00043*(ab+bc)/2),
        restrict([i,i+1],[-1,1],(limit-.000075)*bc));
    }
    if(change<1e-8)break;
  }
  for(let i=first+1;i<last;i++)if(h[i]!==spine.points[i][1])spine.points[i]=at(spineXZ[i],h[i]);
  line.turnout=terminalTurnout(spine,spineChain,gateIndex,line.points.at(-1)!,t,roads,-1,125);
  const insert=spine.stops.findIndex(i=>i>gateIndex);
  spine.stops.splice(insert,0,gateIndex);spine.stations.splice(insert,0,gate.id);
  north.name="North Ridge";north.transfer={line:westInletId,spacing};
  rail.lines.push(line);
  rail.stations.push(gate,westgate);
  reserveRailParcels(region,line);
  return line;
}

