const designs = [
  ["coastalVilla","Obalska vila",2,3500,"Tri varijante vile sa konzolnom terasom i bazenom.","Domestic"],
  ["sportsArena","Sportska arena",1,10600,"Natkrivena sportska hala sa širokim ulazom.","Civic"],
  ["aquaticCentre","Plivački centar",1,8300,"Hala plivačkog centra sa bočnim zastakljenjem.","Civic"],
  ["stadium","Stadion",1,12400,"Otvoreno igralište i četiri natkrivene tribine.","Civic"],
  ["marketHall","Gradska tržnica",1,11500,"Tržna hala sa natkrivenim ulazima i visokim prozorima.","Civic"],
  ["railStation","Železnička stanica",1,12000,"Velika stanična hala i manja stanica sa blagajnom.","Civic"],
  ["airportTerminal","Aerodromski terminal",1,7200,"Terminal regionalnog ili sportskog aerodroma.","Civic"],
  ["airportHangar","Aerodromski hangar",1,8000,"Hangari regionalnog i sportskog aerodroma sa karte.","Auxiliary"],
  ["controlTower","Kontrolni toranj",1,22350,"Aerodromski toranj sa zastakljenom kabinom.","Civic"],
  ["railShelter","Peronska nadstrešnica",1,3240,"Krov i stubovi putničkog perona.","Auxiliary"],
  ["ferryShelter","Trajektna nadstrešnica",1,3450,"Otvoreno natkriveno čekalište na keju.","Auxiliary"],
  ["marketStall","Pijačna tezga",1,2700,"Tezga sa tendom i pultom.","Auxiliary"],
] as const;

export type ArchitecturalFamily = typeof designs[number][0];
export const ARCHITECTURAL_FAMILIES = designs.map(([id,name,floors,pitch,description,category])=>({
  id,name,floors,min:floors,max:floors,pitch,description,category,belowMin:0,belowMax:0,frame:350,slab:350,partition:150,
}));

export function isArchitecturalFamily(family:string):family is ArchitecturalFamily {
  return ARCHITECTURAL_FAMILIES.some(profile=>profile.id===family);
}
