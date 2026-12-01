import type {Road} from "./contracts.ts";

export const capeSportsRampPrefix="ring-ramp-cape-sports";
export const capeSportsCrossover="sports-a1-crossover";
export const capeSportsSeawardFork="cape-sports-sea-fork";
export const capeSportsLandExitJoin="cape-sports-land-exit-join";
export const capeSportsLandEntryJoin="cape-sports-land-entry-join";
export const capeSportsLandLink=(road:Road)=>road.id==="sports-a1-land-approach"||road.id==="sports-a1-land-link";
export const capeLandwardRamp=(road:Road)=>!!road.motorwayRamp&&
  (road.from===capeSportsLandEntryJoin||road.to===capeSportsLandExitJoin);
export const capeDirectCrossover=(road:Road)=>road.id===capeSportsCrossover&&road.to===capeSportsSeawardFork;
export const capeSeawardTerminal=(road:Road)=>road.id.startsWith("sports-ramp-sea-terminal-");
export const capeSeawardRamp=(road:Road)=>road.id.startsWith(capeSportsRampPrefix+"-sea-");
export const capeSeawardArc=(road:Road)=>road.id.startsWith("sports-ramp-sea-arc");
export const capeSeawardBranch=(road:Road)=>road.id.startsWith("sports-ramp-sea-branch-");
export const capeSportsBridge=(road:Road)=>road.id===capeSportsCrossover||capeSeawardTerminal(road)||capeSeawardArc(road)||capeSeawardBranch(road);
