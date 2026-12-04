// These are existing junctions in the surveyed street graph. Each pair of
// successive stops lies on one street corridor, including the return leg.
const districtWaypoints:Record<string,readonly string[]>={
  Zapad:["cape-crown-0-2","cape-west-outer-2","cape-west-outer-5",
    "cape-crown-1-5","cape-crown-1-4","cape-crown-0-4"],
  Sever:["cape-crown-0-1","cape-crown-2-1","cape-north-avenue-extension-4",
    "cape-north-avenue-extension-2"],
  Jug:["cape-crown-1-4","cape-south-avenue-extension-3","cape-south-avenue-extension-6",
    "cape-core-grid-1-4","cape-core-grid-1-2"],
};

export function capeDistrictCircuit<Link extends {from:string;to:string}>(name:string,
  connect:(from:string,to:string)=>Link[]|undefined):Link[][]|undefined{
  const stops=districtWaypoints[name];
  if(!stops)return;
  const sections:Link[][]=[];
  for(const [i,from] of stops.entries()){
    const to=stops[(i+1)%stops.length],section=connect(from,to);
    if(!section?.length||section[0].from!==from||section.at(-1)!.to!==to)return;
    sections.push(section);
  }
  return sections;
}
