import {ARCHITECTURAL_FAMILIES} from "./architecturalFamilies.ts";

/** Game-generation limits, not statutory or engineering limits. Ground floor counts as one. */
export const FAMILIES = [
  {id:"house",name:"Porodična kuća",min:1,max:3,floors:2,belowMin:0,belowMax:1,pitch:3000,frame:350,slab:350,partition:150,description:"1–3 etaže · 2–6 × 2/4 prostorija · terasa uz dnevni boravak na svakom spratu."},
  {id:"residential",name:"Stambena zgrada",min:2,max:6,floors:4,belowMin:0,belowMax:2,pitch:3200,frame:400,slab:400,partition:150,description:"2–6 etaža · 0–2 podruma · stanovi, balkoni, hodnik i lift."},
  {id:"office",name:"Poslovna zgrada",min:2,max:10,floors:6,belowMin:0,belowMax:3,pitch:3600,frame:450,slab:450,partition:150,description:"2–10 etaža · 0–3 podruma · kancelarije i sale u povezanim krilima."},
  {id:"tower",name:"Stakleni neboder",min:12,max:44,floors:16,belowMin:0,belowMax:4,pitch:3800,frame:600,slab:600,partition:200,description:"12–44 etaže · 0–4 podruma · široko podnožje, dva jezgra, penthaus terase."},
  {id:"supertall",name:"Supervisoki toranj",min:80,max:180,floors:160,belowMin:0,belowMax:6,pitch:4000,frame:800,slab:800,partition:200,description:"80–180 etaža · 0–6 podruma · osnove Y, + i O."},
  {id:"industrial",name:"Industrijska hala",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:6000,frame:400,slab:400,partition:150,description:"Jedna visoka etaža · bez podruma · slobodan proizvodni raspon."},
  {id:"hotel",name:"Hotel",min:2,max:20,floors:6,belowMin:0,belowMax:3,pitch:3200,frame:400,slab:400,partition:150,description:"2–20 etaža · 0–3 podruma · recepcija, apartmani sa kupatilima i lift."},
  {id:"theater",name:"Pozorište",min:1,max:3,floors:2,belowMin:0,belowMax:2,pitch:6000,frame:500,slab:500,partition:200,description:"1–3 etaže · 0–2 podruma · gledalište, scena, foaje i bočna krila."},
  {id:"opera",name:"Opera",min:1,max:4,floors:2,belowMin:0,belowMax:3,pitch:6500,frame:600,slab:600,partition:200,description:"1–4 etaže · 0–3 podruma · velika sala, scena, galerije i kolonada."},
  {id:"assembly",name:"Skupština",min:1,max:5,floors:3,belowMin:0,belowMax:2,pitch:5000,frame:500,slab:500,partition:200,description:"1–5 etaža · 0–2 podruma · plenarna sala, foaje i kancelarijska krila."},
  {id:"university",name:"Univerzitet",min:2,max:5,floors:3,belowMin:0,belowMax:2,pitch:4800,frame:500,slab:500,partition:200,description:"2–5 etaža · akademska krila, arkade, dvorište i centralni toranj."},
  {id:"palace",name:"Palata",min:1,max:4,floors:3,belowMin:0,belowMax:2,pitch:5000,frame:500,slab:500,partition:200,description:"1–4 etaže · reprezentativni ulaz, rizaliti, kolonade i bogata krovna silueta."},
  {id:"logCabin",name:"Brvnara",min:1,max:2,floors:1,belowMin:0,belowMax:1,pitch:3000,frame:350,slab:350,partition:150,description:"1–2 etaže · 0–1 podrum · drvene talpe, kosi krov i trem."},
  {id:"hut",name:"Koliba",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3000,frame:350,slab:350,partition:150,description:"Prizemlje bez podruma · mali gabarit i drvena obloga."},
  {id:"rural",name:"Ruralna / pustinjska kuća",min:1,max:2,floors:1,belowMin:0,belowMax:1,pitch:3000,frame:350,slab:350,partition:150,description:"1–2 etaže · 0–1 podrum · niski krov, svetla obloga i trem."},
  {id:"garage",name:"Kućna garaža",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3200,frame:250,slab:250,partition:150,description:"Jedna do četiri garažne pozicije · široka kapija, bočna vrata i prilaz."},
  {id:"attachedGarage",name:"Kuća sa dograđenom garažom",min:1,max:3,floors:2,belowMin:0,belowMax:1,pitch:3000,frame:350,slab:350,partition:150,description:"Kuća i bočna garaža · unutrašnja veza i poseban kolski prilaz."},
  {id:"carport",name:"Nadstrešnica za automobile",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3000,frame:200,slab:200,partition:150,description:"Otvorene bočne strane · pokrivena parking mesta i servisni zid."},
  {id:"garageRow",name:"Niz gradskih garaža",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3200,frame:250,slab:250,partition:150,description:"Odvojeni garažni boksovi · pojedinačne kapije i zajednički prilaz."},
  {id:"parkingGarage",name:"Višespratna parking garaža",min:2,max:6,floors:3,belowMin:0,belowMax:2,pitch:3200,frame:350,slab:350,partition:150,description:"Parking etaže · povezane rampe, pešačko jezgro i lift."},
  {id:"undergroundGarage",name:"Podzemna garaža",min:1,max:1,floors:1,belowMin:1,belowMax:3,pitch:3200,frame:350,slab:350,partition:150,description:"1–3 podzemne parking etaže · ulazna rampa i nadzemni izlazni paviljon."},
  {id:"shed",name:"Šupa / baštenska ostava",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:2600,frame:200,slab:200,partition:150,description:"Mali pomoćni objekat · široka vrata i dnevni otvor."},
  {id:"workshop",name:"Kućna / servisna radionica",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3800,frame:300,slab:300,partition:150,description:"Radni prostor i ostava · kolski ulaz i pešačka vrata."},
  {id:"warehouse",name:"Skladište",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:6000,frame:400,slab:400,partition:150,description:"Slobodan skladišni raspon · utovar, kancelarija i servisni pristup."},
  {id:"hangar",name:"Hangar",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:9000,frame:450,slab:450,partition:150,description:"Veliki slobodan raspon · široka kapija i odvojen ulaz."},
  {id:"gatehouse",name:"Portirnica",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:2800,frame:200,slab:200,partition:150,description:"Mali ulazni objekat · pregledni prozori na tri strane."},
  {id:"utility",name:"Tehnički objekat",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:3000,frame:250,slab:250,partition:150,description:"Servisna prostorija · dvokrilni pristup i ventilacione rešetke."},
  {id:"farm",name:"Poljoprivredni pomoćni objekat",min:1,max:1,floors:1,belowMin:0,belowMax:0,pitch:4800,frame:300,slab:300,partition:150,description:"Štala / spremište · veliki ulaz, bočni otvori i natkriveni prilaz."},
  ...ARCHITECTURAL_FAMILIES,
] as const;
export type FamilyId = typeof FAMILIES[number]["id"];
export const familyProfile = (id:string) => {
  const profile=FAMILIES.find(f=>f.id===id);
  if(!profile)throw new Error("Nepoznata grupa zgrade: "+id);
  return profile;
};
export const isDomestic=(id:string)=>["house","logCabin","hut","rural"].includes(id);
export const FORMS=[{id:"auto",name:"Po varijanti"},{id:"oval",name:"Ovalna · institucije"},{id:"rotunda",name:"Kružna rotunda · institucije"},{id:"rectangle",name:"Pravougaona"},{id:"l",name:"L · bočno krilo"},{id:"u",name:"U · dva krila"},{id:"cross",name:"+ · četiri krila"},{id:"ring",name:"O · prsten sa dvorištem"},{id:"wide",name:"Široka osnova"},{id:"stepped",name:"Stepenasta · penthaus"}] as const;
export type BuildingForm=typeof FORMS[number]["id"];
export const isCrossOrRingForm=(form?:BuildingForm)=>form==="cross"||form==="ring";
export const isYTower=(model:{family?:string;settings:{form?:BuildingForm}})=>
  model.family==="supertall"&&!isCrossOrRingForm(model.settings.form);

export const SKYLINE_PRESETS=[
  {id:"landmark",name:"Y Landmark",family:"supertall",form:"stepped",floors:80,preset:"family",seed:1867},
  {id:"cross-landmark",name:"+ Landmark",family:"supertall",form:"cross",floors:80,preset:"family",seed:1867},
  {id:"ring-landmark",name:"O Landmark",family:"supertall",form:"ring",floors:80,preset:"family",seed:1867},
  {id:"terrace-tower",name:"Terrace Tower",family:"tower",form:"stepped",floors:40,preset:"large",seed:157},
  {id:"broad-tower",name:"Broad Tower",family:"tower",form:"wide",floors:28,preset:"large",seed:220},
] as const;

export const isCivic=(id:string)=>["theater","opera","assembly","university","palace"].includes(id);
export const INSTITUTION_STYLES=[{id:"auto",name:"Nasumična kompozicija"},{id:"classical",name:"Klasična · portik i kupola"},{id:"palatial",name:"Palata · paviljoni i mansarde"},{id:"courtyard",name:"Ceremonijalno dvorište"},{id:"fortress",name:"Utvrđena · tornjevi i kruništa"},{id:"expressive",name:"Savremena · krovne školjke"},{id:"campus",name:"Akademska · arkade i toranj"}] as const;
export function institutionStyle(family:string,seed:number,requested="auto"):string {
  if(!INSTITUTION_STYLES.some(s=>s.id===requested))throw new Error("Nepoznata arhitektonska kompozicija.");
  if(requested!=="auto")return requested;
  const choices=family==="opera"?["expressive","classical","palatial"]:family==="university"?["campus","courtyard","classical"]:family==="palace"?["palatial","fortress","courtyard"]:["classical","palatial","courtyard","fortress","campus"];
  return choices[(seed+choices.length-1)%choices.length];
}

/** Families with full rectangular room, joinery and lighting integration. */
export const isUrban=(id:string)=>["residential","office","tower"].includes(id);

export const AUXILIARY_IDS=["garage", "attachedGarage", "carport", "garageRow", "parkingGarage", "undergroundGarage", "shed", "workshop", "warehouse", "hangar", "gatehouse", "utility", "farm"] as const;
export const isAuxiliary=(id:string)=>(AUXILIARY_IDS as readonly string[]).includes(id);
