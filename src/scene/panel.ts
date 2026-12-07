import {englishLabel} from "./uiEnglish";
import {partSolids} from './physics';
import {LivePreview} from "./livePreview";
import { FAMILIES, familyProfile, isAuxiliary, isDomestic, isCivic, isCrossOrRingForm, isYTower, INSTITUTION_STYLES, FORMS, SKYLINE_PRESETS, type BuildingForm } from "./families";
import {isArchitecturalFamily} from "./architecturalFamilies";
import {
  PALETTE,
  PROFILE,
  WALL_HEIGHT,
  PRESETS,
  KINDS,
  type PartKind,
  type ViewMode,
  type PartGroup,
} from "./buildingData";
import { GROUP_LABELS, DEFAULT_GROUPS } from "./houseData";
import type { Building } from "./building";
import type { OrbitCamera } from "./camera";
import { renderPlan } from "./plan";

const LABELS: Record<PartKind, string> = {
  column: "Columns",
  beam: "Beams",
  joint: "Joint blocks",
  wall: "Walls and partitions",
  floor: "Floor panels",
  ceiling: "Ceiling panels",
  frame: "Opening frames",
  stairs: "Stairs",
  railing: "Railings",
  foundation: "Foundations and plinth",
  terrain: "Soil and terrain",
  roofing: "Roof panels",
  paving: "Concrete paths and terrace",
};
const DESCRIPTIONS: Record<ViewMode, string> = {
  cutaway:
    "Front and right facades and the right roof slope are hidden. Beams, rafters and joints remain visible.",
  complete:
    "Complete structure with doors and glazed windows. Use Doors and windows to open them.",
  frame: "Columns, lower and upper beams, and joints at every connection.",
};
const VIEW_LABELS: Record<ViewMode, string> = {
  cutaway: "CUTAWAY",
  complete: "COMPLETE",
  frame: "FRAME",
};
const format = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const meters = (n: number) =>
  (n / 1000).toLocaleString("en-GB", { maximumFractionDigits: 3 });
export class BuildingPanel {
  private cleanup: AbortController | null = null;
  setup(building: Building, camera: OrbitCamera): void {
    this.destroy();
    this.cleanup = new AbortController();
    const signal = this.cleanup.signal;
    const element = <T extends HTMLElement>(id: string) =>
      document.getElementById(id) as T;
    const text = (id: string, value: string) => {
      element(id).textContent = englishLabel(value);
    };
    const family = element<HTMLSelectElement>("building-family");
    const skyline=element<HTMLSelectElement>("skyline-preset");
    skyline.replaceChildren(new Option("Custom building",""),...SKYLINE_PRESETS.map(p=>new Option(p.name,p.id)));
    const floors = element<HTMLInputElement>("floor-count");
    const below = element<HTMLInputElement>("basement-count"),form=element<HTMLSelectElement>("building-form");
    for(const f of FORMS)form.add(new Option(englishLabel(f.name),f.id));
    form.value="rectangle";
    const columns=element<HTMLSelectElement>("room-columns"),rows=element<HTMLSelectElement>("room-rows"),architecture=element<HTMLSelectElement>("institution-style");
    for(const style of INSTITUTION_STYLES)architecture.add(new Option(englishLabel(style.name),style.id));
    const floorView = element<HTMLSelectElement>("floor-view");
    const islandArchitecture=document.createElement("optgroup");
    islandArchitecture.label="Island architecture";
    for(const f of FAMILIES){
      const option=new Option(englishLabel(f.name),f.id);
      (isArchitecturalFamily(f.id)?islandArchitecture:family).append(option);
    }
    family.append(islandArchitecture);
    family.value="house";
    const preset = element<HTMLSelectElement>("preset");
    const seed = element<HTMLInputElement>("seed");
    const matchingSkyline=()=>SKYLINE_PRESETS.find(p=>p.family===family.value&&p.form===form.value&&
      p.preset===preset.value&&String(p.seed)===seed.value);
    const separation = element<HTMLInputElement>("separation");
    const planLevel = element<HTMLSelectElement>("plan-level");
    const basement = element<HTMLInputElement>("with-basement");
    const attic = element<HTMLInputElement>("with-attic");
    const yard = element<HTMLInputElement>("with-yard");
    const slope = element<HTMLInputElement>("terrain-slope");
    const clearance = element<HTMLInputElement>("ground-clearance");
    const soilSection = element<HTMLInputElement>("soil-section");
    const openingSelect = element<HTMLSelectElement>("opening-select");
    const position = element<HTMLInputElement>("opening-position");
    const lock = element<HTMLInputElement>("opening-lock");
    const joineryVisible = element<HTMLInputElement>("joinery-visible");
    const glassVisible = element<HTMLInputElement>("glass-visible");
    const openingVisible = (d:Building["joinery"]["openings"][number]) => building.joineryEnabled && building.mode!=="frame" &&
      building.groups[d.group] && building.isLevelVisible(d.level) && !(building.mode==="cutaway"&&d.cutawayHidden);
    const syncOpening = () => {
      const d=building.joinery.openings.find(o=>o.id===openingSelect.value);
      if(!d)return;
      const s=building.openings.getState(d.id);
      position.value=String(Math.round(s.amount*100));position.disabled=s.locked;
      lock.checked=s.locked;
      element<HTMLButtonElement>("open-opening").disabled=s.locked;
      element<HTMLButtonElement>("close-opening").disabled=s.locked;
      text("opening-angle",Math.round(s.amount*90)+"°");
      text("opening-state",`${s.locked?"Locked":s.amount===s.target?(s.amount===0?"Closed":s.amount===1?"Open":"Partly open"):(s.target>s.amount?"Opening…":"Closing…")} · ${d.leaves.length} ${d.leaves.length===1?"leaf":"leaves"}${openingVisible(d)?"":" · hidden in this view"}`);
    };
    const unsubscribe=building.openings.subscribe(syncOpening);
    signal.addEventListener("abort",unsubscribe,{once:true});
    const rebuildOpenings=()=>{
      const previous=openingSelect.value;
      openingSelect.replaceChildren();
      for(const d of building.joinery.openings.filter(d=>!d.fixed)) {
        const option=document.createElement("option");option.value=d.id;option.textContent=englishLabel(d.label);openingSelect.append(option);
      }
      openingSelect.value=building.joinery.openings.some(d=>d.id===previous)?previous:
        (building.joinery.openings.find(d=>!d.fixed&&d.type==="door"&&openingVisible(d))??building.joinery.openings[0])?.id??"";
      for(const id of ["open-opening","close-opening","opening-position","opening-lock"])(element(id) as HTMLButtonElement).disabled=!building.joinery.openings.some(d=>!d.fixed);
      syncOpening();
    };
    basement.checked = building.model.settings.basement;
    attic.checked = !!building.model.settings.attic;
    yard.checked = !!building.model.settings.yard;
    slope.value = String(building.model.settings.slope);
    clearance.value = String(building.model.settings.clearance);
    soilSection.checked = building.soilSection;
    let planVisible = false;
    const showPlan = (visible: boolean) => {
      planVisible = visible;
      element("plan-view").hidden = !visible;
      element("viewport").classList.toggle("is-plan", visible);
      element("show-plan").setAttribute("aria-pressed", String(visible));
      text("view-label", visible ? "FLOOR PLAN" : VIEW_LABELS[building.mode]);
    };
    building.onBeginWalk=()=>showPlan(false);
    const refresh = () => {
      building.refresh();
      text("visible-count", String(building.visibleCount));
      text("view-label", planVisible ? "FLOOR PLAN" : VIEW_LABELS[building.mode]);
      text("mode-description", DESCRIPTIONS[building.mode]);
      text("opening-status",building.joinery.openings.some(o=>o.fixed)?"Fixed glass panels cannot open. Commands apply to operable leaves.":"Commands apply to visible joinery.");
      syncOpening();
      document
        .querySelectorAll<HTMLButtonElement>("[data-mode]")
        .forEach((button) =>
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.mode === building.mode),
          ),
        );
    };
    const dimensionNotes: Record<PartKind, string> = {
      column: meters(PROFILE.column) + " × " + meters(PROFILE.column) + " m",
      beam:
        meters(PROFILE.beamWidth) +
        " × " +
        meters(PROFILE.beamDepth) +
        " m · variable span",
      joint: `${meters(PROFILE.column)} × ${meters(PROFILE.column)} × ${meters(PROFILE.column)} m · joints in all frames`,
      wall: `On beams ${PROFILE.beamWidth / 10} cm · partitions ${PROFILE.partition / 10} cm · floors ${meters(WALL_HEIGHT)} m / knee wall 2.10 m`,
      floor: "Thickness " + meters(PROFILE.slab) + " m",
      ceiling: "Thickness " + meters(PROFILE.slab) + " m",
      frame: "5 cm profile · doors / windows",
      stairs: "18 risers · 2 flights · intermediate landing",
      railing: "Terraces and openings · height 1.10 m",
      foundation: "30 cm foundation slab · variable plinth height",
      terrain: "Slope along X · excavation follows the building footprint",
      roofing: "Gable roof · 45 cm eaves · 10 cm panels",
      paving: "1 m path · 3 m terrace · 18 cm slab",
    };
    const rebuildInfo = () => {
      const model=building.model;
      rebuildOpenings();
      const skylineDesign=matchingSkyline();
      skyline.value=skylineDesign&&String(skylineDesign.floors)===floors.value?skylineDesign.id:"";
      const profile=familyProfile(building.model.family??"house"),generic=building.model.floorCount!==undefined;
      element("viewport").classList.toggle("is-catalog",generic);
      text("family-description",profile.description);
      text("grid-description",building.model.settings.roomColumns===-1?"Compact house layout · select 2–6 columns for a larger footprint.":`${building.model.settings.roomColumns??2} × ${building.model.settings.roomRows??2} rooms per floor + corridors and stair hall. A terrace adjoins the living room on each upper floor.`);
      text("scene-title",profile.id==="house"?"A house rooted in the terrain.":profile.name+".");
      text("scene-description",profile.description);
      text("area-label",isYTower(model)?"approx. m²":"net m²");
      text("plan-note",isYTower(model)?"Floor plan · working zones and corridors · approximate areas":"Selected floor plan · clear dimensions · areas exclude columns and floor openings");
      floorView.hidden=!generic;element("floor-view").previousElementSibling?.toggleAttribute("hidden",!generic);
      document.querySelector<HTMLElement>(".level-presets")!.style.display=generic?"none":"";
      floorView.replaceChildren(new Option("Entire building","all"));
      for(const st of building.model.storeys)floorView.add(new Option(englishLabel(st.name),String(st.elevation/profile.pitch)));
      floorView.value=building.selectedLevel===null?"all":String(building.selectedLevel);
      Object.assign(dimensionNotes,{column:`${meters(profile.frame)} × ${meters(profile.frame)} m`,beam:`${meters(profile.frame)} × ${meters(profile.frame)} m`,joint:`${meters(profile.frame)} m · structural joints`,wall:`On grid lines ${profile.frame/10} cm · partitions ${profile.partition/10} cm · height ${meters(profile.pitch-profile.frame)} m`,floor:`Slab ${meters(profile.slab)} m`,ceiling:`Slab ${meters(profile.slab)} m`,roofing:!isDomestic(profile.id)?"Flat roof / parapet":"Gable roof · 45 cm eaves",stairs:generic?"Two flights along the stair hall wall":"18 risers · two flights",foundation:generic?"40 cm foundation slab · perimeter plinths":"30 cm foundation slab · plinth",paving:generic?"1.4 m perimeter path · 18 cm slab":"1 m path · 3 m terrace"});
      if(isYTower(model))Object.assign(dimensionNotes,{roofing:"Setback terraces · crown and spire",stairs:"3 staircases · 24 risers per floor",foundation:"Underground foundation for the Y footprint and plaza",paving:"Plaza around the Y footprint · 30 cm slab"});
      else if(profile.id==="supertall")Object.assign(dimensionNotes,{roofing:"Roof deck and crown",stairs:"2 staircases · 24 risers per floor"});
      if(isAuxiliary(profile.id))Object.assign(dimensionNotes,{stairs:building.model.stairOpenings?.length?'Pedestrian stairs beside the core':'No upper-floor staircase',paving:'Driveway follows the terrain',roofing:profile.id==='attachedGarage'?'Pitched house roof / flat garage roof':'Flat roof · protective membrane'});
      if(building.model.parkingSpaces?.length)text('scene-description',profile.description+' '+building.model.parkingSpaces.length+' parking spaces.');
      const previousName = planLevel.selectedOptions[0]?.textContent;
      planLevel.replaceChildren();
      building.model.storeys.forEach((storey, i) => {
        const option = document.createElement("option");
        option.value = String(i);
        option.textContent = englishLabel(storey.name);
        planLevel.append(option);
      });
      const retained = building.model.storeys.findIndex(s=>englishLabel(s.name)===previousName);
      planLevel.value = retained>=0 ? String(retained) : "0";
      element<HTMLButtonElement>("basement-view").disabled = !building.model.settings.basement;
      element<HTMLButtonElement>("attic-view").disabled = !building.model.settings.attic;
      text("slope-value", slope.value + "%");
      text("clearance-value", meters(Number(clearance.value)) + " m");
      text("site-height", `Ground-floor elevation: +${meters(building.model.groundElevation)} m · lowest basement: ${building.model.settings.basement ? meters(building.model.groundElevation - profile.pitch*(building.model.settings.basementFloors??1)) + " m" : "disabled"}. Zero is the terrain at the building center.`);
      element("storey-groups").replaceChildren();
      for (const group of Object.keys(GROUP_LABELS) as PartGroup[]) {
        if(generic&&!building.parts.some(p=>p.group===group))continue;
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = "checkbox";
        input.disabled = (group === "basement" && !building.model.settings.basement) ||
          (["attic","atticDeck","atticStairs"].includes(group) && !building.model.settings.attic) ||
          (group === "yard" && !building.model.settings.yard);
        input.checked = building.groups[group] && !input.disabled;
        const groupLabel=generic&&group==="upper"?"All upper floors":englishLabel(GROUP_LABELS[group]);
        input.setAttribute("aria-label", groupLabel);
        input.addEventListener("change", () => {
          building.groups[group] = input.checked;
          document
            .querySelectorAll("[data-level-view]")
            .forEach((b) => b.setAttribute("aria-pressed", "false"));
          showPlan(false);
          refresh();
        });
        label.append(input, groupLabel);
        element("storey-groups").append(label);
      }
      element("layers").replaceChildren();
      for (const kind of KINDS) {
        const label = document.createElement("label");
        label.className = "layer";
        const swatch = document.createElement("span");
        swatch.className = "swatch";
        swatch.style.background = PALETTE[kind][0];
        const info = document.createElement("span");
        info.className = "layer-info";
        const title = document.createElement("span");
        title.className = "layer-name";
        title.textContent = LABELS[kind];
        const dimensions = document.createElement("span");
        dimensions.className = "layer-size";
        dimensions.textContent = dimensionNotes[kind];
        info.append(title, dimensions);
        const count = document.createElement("span");
        count.className = "layer-count";
        count.textContent = String(
          building.parts.filter((p) => p.kind === kind).length,
        );
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = building.layers[kind];
        input.setAttribute("aria-label", LABELS[kind]);
        input.addEventListener("change", () => {
          building.layers[kind] = input.checked;
          showPlan(false);
          refresh();
        });
        label.append(swatch, info, count, input);
        element("layers").append(label);
      }
      const selectedStorey = model.storeys[Number(planLevel.value)];
      element("room-list").replaceChildren();
      for (const room of selectedStorey.model.rooms) {
        const row = document.createElement("div");
        row.className = "room-row";
        const dot = document.createElement("i");
        dot.style.background = room.color;
        const name = document.createElement("span");
        name.textContent = englishLabel(room.name);
        const detail = document.createElement("small");
        detail.textContent =
          meters(room.clear.x1 - room.clear.x0) +
          " × " +
          meters(room.clear.z1 - room.clear.z0) +
          " m";
        name.append(detail);
        const area = document.createElement("strong");
        area.textContent = format(room.area);
        row.append(dot, name, area);
        element("room-list").append(row);
      }
      if (!generic && planLevel.value === "1") {
        const row = document.createElement("div");
        row.className = "room-row";
        const dot = document.createElement("i");
        dot.style.background = "#d7b56d";
        const name = document.createElement("span");
        name.textContent = "Terrace";
        const detail = document.createElement("small");
        const tw = 2000 - PROFILE.column,
          td = model.depth - model.axesZ[1] - PROFILE.column;
        detail.textContent = `${meters(tw)} × ${meters(td)} m between beams`;
        name.append(detail);
        const area = document.createElement("strong");
        area.textContent = format((tw * td) / 1e6);
        row.append(dot, name, area);
        element("room-list").append(row);
      }
      const spans = (values: number[]) =>
        values
          .slice(1)
          .map((value, i) => meters(value - values[i]))
          .join(" + ") + " m";
      text("pitch", spans(model.axesX));
      text("pitch-z", spans(model.axesZ));
      text(
        "height",
        meters(profile.pitch) +
          " / " +
          meters(profile.pitch - profile.frame) +
          " m",
      );
      text("wall-count", model.customJoinery||model.walkStart ? model.parts.filter(p=>p.kind==="wall").length + " parts / " + (model.customJoinery?.openings.length??0) : model.walls.length + " / " + model.openings.length);
      text(
        "bounds",
        [
          model.width + profile.frame + (generic?0:2000),
          model.depth + profile.frame,
          model.height - model.minY,
        ]
          .map(meters)
          .join(" × ") + " m",
      );
      text("total-count", String(building.parts.length+building.joinery.pieces.length));
      text("model-tag", generic?`${model.settings.basement?(model.settings.basementFloors??1)+"B+":"" }GF${model.floorCount!>1?"+"+(model.floorCount!-1):""}${model.settings.attic?"+A":""} · ${englishLabel(profile.name).toUpperCase()}` : (model.settings.basement ? "B+GF+1" : "GF+1") + (model.settings.attic ? "+A" : "") + " · TERRACE");
      renderPlan(element("plan-svg"), selectedStorey.model, {
        stairOpening: model.stairOpening,
        stairOpenings:model.stairOpenings,shafts:model.shafts,
        terrace: !generic && planLevel.value === "1" ? model.terrace : undefined,
        apron: planLevel.value === "0" ? model.apron : undefined,
        name: selectedStorey.name,
        stairLabel: generic?"Stairs":englishLabel(selectedStorey.name) === "Basement" ? "B → GF" : englishLabel(selectedStorey.name) === "Attic" ? "F1 → A" :
          planLevel.value === "0" && model.settings.basement ? "B ↔ GF ↔ F1" :
          planLevel.value === "1" && model.settings.attic ? "GF ↔ F1 ↔ A" : "GF ↔ F1",
      });
    };
    preset.replaceChildren();
    for (const config of PRESETS) {
      const option = document.createElement("option");
      option.value = config.id;
      option.textContent = englishLabel(config.name);
      preset.append(option);
    }
    preset.value = building.model.presetId;
    seed.value = String(building.model.seed);
    let lastShapeKey="";
    const fitPreview=()=>{
      const m=building.model,shapeKey=(m.family??"house")+":"+(m.settings.form??"rectangle");
      const visible=m.parts.filter(p=>!["terrain","foundation"].includes(p.group??""));
      const bounds=visible.flatMap(partSolids).reduce((b,s)=>{for(const [x,z] of s.points){b.x0=Math.min(b.x0,x);b.x1=Math.max(b.x1,x);b.z0=Math.min(b.z0,z);b.z1=Math.max(b.z1,z);}return b;},{x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity});
      const {x0,x1,z0,z1}=bounds;
      const hasWing=m.parts.some(p=>p.id.startsWith("wing:"));
      camera.fit(x1-x0,z1-z0,m.height/1000,m.minY/1000,{centerX:(x0+x1)/2,centerZ:(z0+z1)/2,
        elevation:isCivic(m.family??"house")?.42:m.family==="house"||isAuxiliary(m.family??"")?.5:undefined,distanceScale:isCivic(m.family??"house")?2.0:m.family==="house"||isAuxiliary(m.family??"")?2.2:undefined,
        yaw:isAuxiliary(m.family??"")?Math.PI*1.25:(hasWing||isCivic(m.family??"house"))?Math.PI*1.25:Math.PI/4,preserveView:shapeKey===lastShapeKey});
      lastShapeKey=shapeKey;
    };
    const fixedForm=(id:string)=>id==="industrial"||isAuxiliary(id)||isArchitecturalFamily(id);
    const architecturePresets=new Set(["railStation","airportTerminal","airportHangar","railShelter","ferryShelter"]);
    const syncFamilyControls=()=>{
      const f=familyProfile(family.value);
      rows.disabled=columns.value==="-1";
      element("house-grid-controls").hidden=f.id!=="house";
      element("institution-controls").hidden=!isCivic(f.id);
      floors.min=String(f.min); floors.max=String(f.max); floors.disabled=f.min===f.max;
      preset.disabled=f.id==="hut"||isArchitecturalFamily(f.id)&&!architecturePresets.has(f.id);
      attic.disabled=!isDomestic(f.id)||f.id==="hut";
      basement.disabled=f.belowMax===0||f.belowMin>0;
      below.min=String(f.belowMin); below.max=String(f.belowMax); below.disabled=f.belowMax===0;
      for(const option of form.options){
        const crossOrRing=isCrossOrRingForm(option.value as BuildingForm);
        option.hidden=f.id==="supertall"&&option.value!=="stepped"&&!crossOrRing;
        option.disabled=option.hidden||crossOrRing&&f.id!=="tower"&&f.id!=="supertall"||
          ["oval","rotunda"].includes(option.value)&&!isCivic(f.id);
        if(option.value==="stepped")option.textContent=f.id==="supertall"?"Y · Three wings":"Stepped · penthouse";
      }
      if(f.id==="supertall"&&!isCrossOrRingForm(form.value as BuildingForm))form.value="stepped";
      form.disabled=fixedForm(f.id);
      text("family-description",f.description);
      preset.options[1].textContent=f.id==="house"?"Family":"Medium";
    };
    syncFamilyControls();
    const renderPreview = async (isCurrent:()=>boolean) => {
      text("generation-status","Generating building…");
      try {
        if (!seed.validity.valid || seed.value.trim() === "")
          throw new Error("Enter an integer seed from 0 to 999999.");
        if(!below.validity.valid||below.value.trim()==="")throw new Error("Enter a basement floor count within this building type's range.");
        if(floors.value.trim()===""||!floors.validity.valid)throw new Error("Floor count is outside this building type's range.");
        if(!await building.generate(preset.value, Number(seed.value), {
          basement: basement.checked, slope: Number(slope.value), clearance: Number(clearance.value),
          attic: attic.checked, yard: yard.checked, family:family.value,floors:Number(floors.value),basementFloors:Number(below.value),form:form.value as BuildingForm,roomColumns:Number(columns.value),roomRows:Number(rows.value),institutionStyle:architecture.value,
          streetEntrance:matchingSkyline()?.family==="tower",
        },isCurrent))return;
        preset.value=building.model.presetId;
        if ((!basement.checked || !attic.checked) && Number(planLevel.value) >= 2) {
          Object.assign(building.groups, DEFAULT_GROUPS);
          document.querySelectorAll<HTMLButtonElement>("[data-level-view]").forEach((b) =>
            b.setAttribute("aria-pressed", String(b.dataset.levelView === "all")));
        }
        fitPreview();
        Object.assign(building.groups,DEFAULT_GROUPS);building.mode="complete";showPlan(false);
        separation.value = "0";
        text("separation-value", "0%");
        rebuildInfo();
        refresh();
        const url=new URL(location.href);url.searchParams.set("family",family.value);url.searchParams.set("floors",floors.value);url.searchParams.set("preset",preset.value);url.searchParams.set("seed",seed.value);url.searchParams.set("below",below.value);url.searchParams.set("form",form.value);url.searchParams.set("attic",attic.checked?"1":"0");url.searchParams.set("yard",yard.checked?"1":"0");url.searchParams.set("slope",slope.value);url.searchParams.set("clearance",clearance.value);url.searchParams.set("columns",columns.value);url.searchParams.set("rows",rows.value);url.searchParams.set("architecture",architecture.value);history.replaceState(null,"",url);
        element("generation-status").classList.remove("invalid");
        const model=building.model;
        const measurement=model.walkStart
          ? `${meters(model.width)} × ${meters(model.depth)} m`
          : format(model.rooms.reduce((total,r)=>total+r.area,0))+(isYTower(model)?" m² of zones (approx.)":" m² net");
        text("generation-status",`Seed ${model.seed} · ${measurement}`);
      } catch (error) {
        if(!isCurrent())return;
        element("generation-status").classList.add("invalid");
        text(
          "generation-status",
          error instanceof Error ? error.message : String(error),
        );
      } finally {if(isCurrent())syncFamilyControls();}
    };
    const livePreview=new LivePreview(renderPreview);
    signal.addEventListener("abort",()=>livePreview.dispose(),{once:true});
    const generate=()=>livePreview.request();
    skyline.addEventListener("change",()=>{
      const design=SKYLINE_PRESETS.find(p=>p.id===skyline.value);
      if(!design)return;
      family.value=design.family;form.value=design.form;floors.value=String(design.floors);
      preset.value=design.preset;seed.value=String(design.seed);
      below.value="0";basement.checked=false;attic.checked=false;yard.checked=false;
      slope.value="0";clearance.value="350";
      syncFamilyControls();
      void generate();
    },{signal});
    family.addEventListener("change",()=>{const f=familyProfile(family.value);floors.value=String(f.floors);attic.checked=f.id==="house";below.value=String(Math.max(f.belowMin,isDomestic(f.id)&&f.id!=="house"?0:Math.min(1,f.belowMax)));basement.checked=Number(below.value)>0;form.value=fixedForm(f.id)?"rectangle":"auto";if(isArchitecturalFamily(f.id))slope.value="0";syncFamilyControls();void generate();},{signal});
    floors.addEventListener("input",()=>void generate(),{signal});
    floorView.addEventListener("change",()=>{building.selectedLevel=floorView.value==="all"?null:Number(floorView.value);Object.assign(building.groups,DEFAULT_GROUPS);if(building.selectedLevel!==null){planLevel.value=String(building.model.storeys.findIndex(st=>st.elevation/familyProfile(family.value).pitch===building.selectedLevel));}rebuildInfo();showPlan(false);refresh();const visible=building.parts.filter(p=>building.isLevelVisible(p.level));camera.fit(building.model.width/1000,building.model.depth/1000,Math.max(...visible.map(p=>p.center[1]+p.size[1]/2)),Math.min(...visible.map(p=>p.center[1]-p.size[1]/2)));},{signal});
    element("generate").addEventListener("click", generate, { signal });
    openingSelect.addEventListener("change",()=>{building.selectedOpening=openingSelect.value;building.refreshJoinery();syncOpening();},{signal});
    const command=(open:boolean)=>{
      const result=building.openings.setOpen(openingSelect.value,open);
      showPlan(false);text("opening-status",result.accepted?(open?"Opening the selected door or window.":"Closing the selected door or window."):"This opening is locked.");
    };
    element("open-opening").addEventListener("click",()=>command(true),{signal});
    element("close-opening").addEventListener("click",()=>command(false),{signal});
    position.addEventListener("input",()=>{building.openings.setAmount(openingSelect.value,Number(position.value)/100);showPlan(false);building.refreshJoinery();},{signal});
    lock.addEventListener("change",()=>{
      const result=building.openings.setLocked(openingSelect.value,lock.checked);
      text("opening-status",result.accepted?(lock.checked?"This opening is locked.":"This opening is unlocked."):"Close the leaf completely before locking it.");syncOpening();
    },{signal});
    for(const checkbox of [joineryVisible,glassVisible]) checkbox.addEventListener("change",()=>{
      building.joineryEnabled=joineryVisible.checked;building.glassEnabled=glassVisible.checked;showPlan(false);refresh();
    },{signal});
    document.querySelectorAll<HTMLButtonElement>("[data-opening-bulk]").forEach(button=>button.addEventListener("click",()=>{
      let applied=0,skipped=0;
      for(const d of building.joinery.openings.filter(d=>!d.fixed&&openingVisible(d)&&(button.dataset.openingBulk==="close"||d.type===button.dataset.openingBulk))) {
        if(building.openings.setOpen(d.id,button.dataset.openingBulk!=="close").accepted)applied++;else skipped++;
      }
      showPlan(false);text("opening-status",`Commands sent: ${applied} · locked: ${skipped}.`);
    },{signal}));
    below.addEventListener("input",()=>{basement.checked=Number(below.value)>0;void generate();},{signal});
    basement.addEventListener("change",()=>{below.value=basement.checked?"1":"0";void generate();},{signal});
    for(const control of [form,columns,rows,architecture])control.addEventListener("change",()=>void generate(),{signal});
    for (const input of [attic, yard]) input.addEventListener("change", generate, { signal });
    for (const input of [slope,clearance,seed]) input.addEventListener("input",generate,{signal});
    slope.addEventListener("input", () => text("slope-value", slope.value + "%"), { signal });
    clearance.addEventListener("input", () => text("clearance-value", meters(Number(clearance.value)) + " m"), { signal });
    soilSection.addEventListener("change", () => {
      building.soilSection = soilSection.checked;
      showPlan(false);
      refresh();
    }, { signal });
    planLevel.addEventListener(
      "change",
      () => {
        rebuildInfo();
      },
      { signal },
    );
    document
      .querySelectorAll<HTMLButtonElement>("[data-level-view]")
      .forEach((button) =>
        button.addEventListener(
          "click",
          () => {
            const level = button.dataset.levelView;
            Object.assign(building.groups, DEFAULT_GROUPS);
            if(level !== "all") Object.assign(building.groups,{attic:false,atticDeck:false,atticStairs:false});
            if (level === "ground")
              Object.assign(building.groups, {
                middle: false,
                upper: false,
                roof: false,
                terrace: false,
                basement: false,
                foundation: false,
              });
            if (level === "upper")
              Object.assign(building.groups, { ground: false, roof: false, basement: false, foundation: false, terrain: false, yard:false, atticStairs:!!building.model.settings.attic });
            if (level === "basement")
              Object.assign(building.groups, { ground: false, middle: false, upper: false, roof: false, terrace: false, stairs: false, yard:false });
            if(level === "attic") Object.assign(building.groups,{ground:false,middle:false,upper:false,roof:false,
              terrace:false,stairs:false,basement:false,foundation:false,terrain:false,yard:false,attic:true,atticDeck:true,atticStairs:true});
            const name=level === "basement" ? "Basement" : level === "attic" ? "Attic" : level === "upper" ? "Upper floor" : "Ground floor";
            planLevel.value = String(building.model.storeys.findIndex(s=>englishLabel(s.name)===name));
            const visibleParts = building.parts.filter((p) => p.kind !== "terrain" && p.group && building.groups[p.group]);
            camera.fit((building.model.width + 2000) / 1000, building.model.depth / 1000,
              Math.max(...visibleParts.map((p) => p.center[1] + p.size[1] / 2)),
              Math.min(...visibleParts.map((p) => p.center[1] - p.size[1] / 2)));
            document
              .querySelectorAll<HTMLButtonElement>("[data-level-view]")
              .forEach((b) =>
                b.setAttribute("aria-pressed", String(b === button)),
              );
            rebuildInfo();
            showPlan(false);
            refresh();
          },
          { signal },
        ),
      );
    preset.addEventListener("change", generate, { signal });
    seed.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter") generate();
      },
      { signal },
    );
    element("next-variant").addEventListener(
      "click",
      () => {
        seed.value = String((building.model.seed + 1) % 1000000);
        generate();
      },
      { signal },
    );
    document
      .querySelectorAll<HTMLButtonElement>("[data-mode]")
      .forEach((button) =>
        button.addEventListener(
          "click",
          () => {
            building.mode = button.dataset.mode as ViewMode;
            showPlan(false);
            refresh();
          },
          { signal },
        ),
      );
    document
      .querySelectorAll<HTMLButtonElement>("[data-camera]")
      .forEach((button) =>
        button.addEventListener(
          "click",
          () => {
            showPlan(false);
            camera.preset(button.dataset.camera as "iso" | "front" | "top");
          },
          { signal },
        ),
      );
    separation.value = "0";
    separation.addEventListener(
      "input",
      () => {
        showPlan(false);
        building.separation = Number(separation.value) / 100;
        text("separation-value", separation.value + "%");
        refresh();
      },
      { signal },
    );
    element("show-plan").addEventListener(
      "click",
      () => showPlan(!planVisible),
      { signal },
    );
    element("open-plan").addEventListener(
      "click",
      () => {
        showPlan(true);
        element("viewport").scrollIntoView({
          block: "start",
          behavior: "smooth",
        });
      },
      { signal },
    );
    element("reset-camera").addEventListener(
      "click",
      () => {
        showPlan(false);
        camera.preset("iso");
      },
      { signal },
    );
    element("zoom-in").addEventListener(
      "click",
      () => {
        showPlan(false);
        camera.zoom(-0.15);
      },
      { signal },
    );
    element("zoom-out").addEventListener(
      "click",
      () => {
        showPlan(false);
        camera.zoom(0.15);
      },
      { signal },
    );
    fitPreview();
    rebuildInfo();
    refresh();
    const query=new URLSearchParams(location.search),requested=query.get("family");
    columns.value=query.get("columns")??String(building.model.settings.roomColumns??0);rows.value=query.get("rows")??String(building.model.settings.roomRows??0);architecture.value=query.get("architecture")??"auto";syncFamilyControls();
    if(requested&&FAMILIES.some(f=>f.id===requested)){family.value=requested;const f=familyProfile(requested);floors.value=query.get("floors")??String(f.floors);if(PRESETS.some(p=>p.id===query.get("preset")))preset.value=query.get("preset")!;seed.value=query.get("seed")??"1";attic.checked=query.has("attic")?query.get("attic")==="1":false;below.value=query.get("below")??String(Math.max(f.belowMin,isDomestic(f.id)&&f.id!=="house"?0:Math.min(1,f.belowMax)));basement.checked=Number(below.value)>0;form.value=query.get("form")??"rectangle";yard.checked=query.has("yard")?query.get("yard")==="1":true;slope.value=query.get("slope")??"0";clearance.value=query.get("clearance")??"350";syncFamilyControls();void generate();}
  }
  destroy(): void {
    this.cleanup?.abort();
    this.cleanup = null;
    for (const id of ["layers", "room-list", "plan-svg", "storey-groups"])
      document.getElementById(id)?.replaceChildren();
    document.getElementById("viewport")?.classList.remove("is-plan");
    const plan = document.getElementById("plan-view");
    if (plan) plan.hidden = true;
  }
}
