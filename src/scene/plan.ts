import {englishLabel} from "./uiEnglish";
import {
  FLOOR_HEIGHT,
  partMatrix,
  type BuildingModel,
  type Rect,
} from "./buildingData";
const NS = "http://www.w3.org/2000/svg";
const number = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const dimension = (n: number) =>
  (n / 1000).toLocaleString("en-GB", { maximumFractionDigits: 3 });
/** Vector floor plan from the same wall, opening and room records as the 3D model. */
export function renderPlan(
  container: HTMLElement,
  model: BuildingModel,
  overlay?: { stairOpening: Rect; stairOpenings?:Rect[]; shafts?:Rect[]; terrace?: Rect; apron?: Rect[]; name: string; stairLabel?: string },
): void {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute(
    "viewBox",
    [
      Math.min(-550,...(overlay?.apron??[]).map(r=>r.x0-400)),
      Math.min(-550,...(overlay?.apron??[]).map(r=>r.z0-400)),
      Math.max(overlay?.terrace?.x1 ?? model.width,...(overlay?.apron??[]).map(r=>r.x1)) + (overlay?.apron ? 2000 : 1100),
      model.depth + (overlay?.apron ? 3200 : 1100),
    ].join(" "),
  );
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `Floor plan ${englishLabel(overlay?.name ?? "")}: rooms, stairs, doors and windows.`,
  );
  function node(
    tag: string,
    attributes: Record<string, string | number>,
    text?: string,
  ) {
    const element = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes))
      element.setAttribute(key, String(value));
    if (text) element.textContent = englishLabel(text);
    svg.append(element);
    return element;
  }
  if(!model.rooms.length&&!model.walls.length){
    for(const part of model.parts){
      const {kind,center,size}=part;
      if(["terrain","roofing","foundation"].includes(kind)||center[1]-size[1]/2>1.5)continue;
      const m=partMatrix(part,0);
      const points=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,z])=>
        [(m[12]+m[0]*x+m[8]*z)*1000+model.width/2,(m[14]+m[2]*x+m[10]*z)*1000+model.depth/2].join(","));
      node("polygon",{points:points.join(" "),fill:part.tint??"#bacabb",stroke:"#182d39","stroke-width":30});
    }
    container.replaceChildren(svg);
    return;
  }
  if(model.rooms.some(r=>r.polygon)) {
    const tower=model.rooms.some(r=>r.id.includes(':W'));
    const allPoints=model.rooms.flatMap(r=>r.polygon??[[r.x0,r.z0],[r.x1,r.z1]]),x0=Math.min(...allPoints.map(p=>p[0]))-700,z0=Math.min(...allPoints.map(p=>p[1]))-700,x1=Math.max(...allPoints.map(p=>p[0]))+700,z1=Math.max(...allPoints.map(p=>p[1]))+700;
    svg.setAttribute('viewBox',[x0,z0,x1-x0,z1-z0].join(' '));
    const coords=(p:number[][])=>p.map(v=>v.join(",")).join(" ");
    for(const r of model.rooms)node("polygon",{points:coords(r.polygon??[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]]),fill:r.color,"fill-opacity":.2});
    for(const p of model.parts) {
      if(!["wall","column","stairs","railing","floor"].includes(p.kind))continue;
      if(p.kind==="wall" && (p.center[1]-p.size[1]/2>1.35||p.center[1]+p.size[1]/2<1.35))continue;
      const m=partMatrix(p,0),project=(v:number[])=>[(m[12]+m[0]*v[0]+m[8]*v[1])*1000+model.width/2,(m[14]+m[2]*v[0]+m[10]*v[1])*1000+model.depth/2];
      if(p.shape==="hexRing") {
        node("polygon",{points:coords(Array.from({length:6},(_,i)=>project([.21*Math.cos(Math.PI/6+i*Math.PI/3),.21*Math.sin(Math.PI/6+i*Math.PI/3)]))),fill:"#182d39",stroke:"#adc1ce","stroke-width":80});continue;
      }
      if(p.kind==="floor")continue;
      const polygon=p.shape==="triFloor"?[[-1/3,-1/3],[2/3,-1/3],[-1/3,2/3]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
      node("polygon",{points:coords(polygon.map(project)),fill:p.kind==="stairs"?"#d7b56d":p.kind==="column"?"#527f93":"#bacabb",stroke:"#182d39","stroke-width":30});
    }
    for(const r of model.rooms) {
      const polygon=r.polygon??[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]],x=polygon.reduce((s,p)=>s+p[0],0)/polygon.length,z=polygon.reduce((s,p)=>s+p[1],0)/polygon.length;
      if(r.id.endsWith("hub"))continue;
      const shortLabel=r.id.endsWith(":bath")?"WC":r.id.endsWith(":room-1")?"A":r.id.endsWith(":room1")?"B"
        :r.id.endsWith(":foyer")?"↕":r.id.startsWith("L0:")?"Lobby":"Hall";
      const label=node("text",{x,y:z,fill:r.color,"font-size":tower?1500:r.corridor?700:580,"text-anchor":"middle"},tower?shortLabel:r.name);
      const title=document.createElementNS(NS,"title");title.textContent=englishLabel(r.name);label.append(title);
    }
    if(tower)node("text",{x:model.width/2,y:1800,fill:"#d7b56d","font-size":1600,"text-anchor":"middle"},`${overlay?.name??""} · three wings / 120°`);
    if(tower)node("text",{x:model.width/2,y:model.depth-1000,fill:"#91aaba","font-size":1400,"text-anchor":"middle"},"Central lift bank · 3 staircases at the wing roots");
    container.replaceChildren(svg);return;
  }
  for (const r of overlay?.apron ?? []) node("rect",{x:r.x0,y:r.z0,width:r.x1-r.x0,height:r.z1-r.z0,fill:"#b0aa98","fill-opacity":.3,stroke:"#c1b9a5","stroke-width":15});
  for (const room of model.rooms) {
    node("rect", {
      x: room.x0,
      y: room.z0,
      width: room.x1 - room.x0,
      height: room.z1 - room.z0,
      fill: room.color,
      "fill-opacity": 0.15,
    });
  }
  if (overlay) {
    for(const h of overlay.stairOpenings??[overlay.stairOpening]) {
    if(h.x1<=h.x0)continue;
    node("rect", {
      x: h.x0,
      y: h.z0,
      width: h.x1 - h.x0,
      height: h.z1 - h.z0,
      fill: "#29404b",
      stroke: "#dfbb85",
      "stroke-width": 35,
    });
    const generic=!!overlay.stairOpenings,step=generic?280:240,flight=generic?1100:950,gap=generic?150:100;
    const count=generic?Math.round((h.x1-h.x0-1100)/280):8;
    for (let i = 0; i <= count; i++)
      for (const z of [h.z0, h.z0 + flight + gap])
        node("line", {
          x1: h.x1 - i * step,
          x2: h.x1 - i * step,
          y1: z,
          y2: z + flight,
          stroke: "#dfbb85",
          "stroke-width": 20,
        });
    node(
      "text",
      { x: h.x1 - 1500, y: h.z0 + 600, fill: "#f0d9b5", "font-size": 220 },
      overlay.stairLabel ?? "← GF → F1",
    );
    }
    for(const shaft of overlay.shafts??[])node("rect",{x:shaft.x0,y:shaft.z0,width:shaft.x1-shaft.x0,height:shaft.z1-shaft.z0,fill:"#718795",stroke:"#d7b56d","stroke-width":25});
    if (overlay.terrace) {
      const t = overlay.terrace;
      node("rect", {
        x: t.x0,
        y: t.z0,
        width: t.x1 - t.x0,
        height: t.z1 - t.z0,
        fill: "#56717a",
        "fill-opacity": 0.45,
        stroke: "#d7b56d",
        "stroke-width": 40,
      });
      node(
        "text",
        {
          x: (t.x0 + t.x1) / 2,
          y: (t.z0 + t.z1) / 2,
          "text-anchor": "middle",
          fill: "#d7b56d",
          "font-size": 280,
        },
        "Terrace",
      );
    }
  }
  for (const part of model.parts.filter((p) => p.kind === "wall")) {
    // A horizontal plan cut 1 m above the finished floor reveals doors/windows.
    const bottom = (part.center[1] - part.size[1] / 2) * 1000 - FLOOR_HEIGHT;
    const top = bottom + part.size[1] * 1000;
    if (bottom > 1000 || top < 1000) continue;
    node("rect", {
      x: (part.center[0] - part.size[0] / 2) * 1000 + model.width / 2,
      y: (part.center[2] - part.size[2] / 2) * 1000 + model.depth / 2,
      width: part.size[0] * 1000,
      height: part.size[2] * 1000,
      fill: "#bacabb",
    });
  }
  for(const w of model.walls)if(w.curtain){
    node("line",{x1:w.axis==="x"?w.start:w.at,x2:w.axis==="x"?w.end:w.at,
      y1:w.axis==="x"?w.at:w.start,y2:w.axis==="x"?w.at:w.end,stroke:"#79c9dd","stroke-width":105});
  }
  for (const opening of model.openings) {
    if (opening.type === "passage") continue;
    const wall = model.walls.find((w) => w.id === opening.wallId)!;
    const x = wall.axis === "x" ? opening.offset : wall.at;
    const z = wall.axis === "x" ? wall.at : opening.offset;
    if (opening.type === "window") {
      node("line", {
        x1: x,
        y1: z,
        x2: x + (wall.axis === "x" ? opening.width : 0),
        y2: z + (wall.axis === "z" ? opening.width : 0),
        stroke: "#79c9dd",
        "stroke-width": 55,
      });
    } else {
      const w = opening.width;
      const toward =
        wall.axis === "x" ? (wall.at < model.axesZ[1] + 500 ? -1 : 1) : -1;
      const endX = wall.axis === "x" ? x : x + toward * w,
        endZ = wall.axis === "x" ? z + toward * w : z;
      node("line", {
        x1: x,
        y1: z,
        x2: endX,
        y2: endZ,
        stroke: "#e4b770",
        "stroke-width": 35,
      });
      const closedX = x + (wall.axis === "x" ? w : 0),
        closedZ = z + (wall.axis === "z" ? w : 0);
      node("path", {
        d: `M ${closedX} ${closedZ} Q ${closedX + (wall.axis === "z" ? toward * w : 0)} ${closedZ + (wall.axis === "x" ? toward * w : 0)} ${endX} ${endZ}`,
        fill: "none",
        stroke: "#e4b770",
        "stroke-width": 22,
        "stroke-dasharray": "70 50",
      });
    }
  }
  for (const part of model.parts.filter(p=>p.kind==="column")) {
      node("rect", {
        x: (part.center[0]-part.size[0]/2)*1000+model.width/2,
        y: (part.center[2]-part.size[2]/2)*1000+model.depth/2,
        width: part.size[0]*1000,
        height: part.size[2]*1000,
        fill: "#527f93",
        stroke: "#a8c2cf",
        "stroke-width": 20,
      });
    }
  for (const room of model.rooms) {
    if (overlay && room.id === "foyer") {
      node(
        "text",
        {
          x: (room.x0 + room.x1) / 2,
          y: room.z0 + 230,
          fill: room.color,
          "font-size": 280,
          "text-anchor": "middle",
        },
        room.name,
      );
      continue;
    }
    const x = (room.x0 + room.x1) / 2,
      z = (room.z0 + room.z1) / 2;
    node(
      "text",
      {
        x,
        y: z - (room.corridor ? 180 : 300),
        fill: "#e4ecef",
        "font-size": room.corridor ? 300 : 380,
        "text-anchor": "middle",
        "font-weight": 600,
      },
      room.name,
    );
    node(
      "text",
      {
        x,
        y: z + 160,
        fill: room.color,
        "font-size": 320,
        "text-anchor": "middle",
      },
      number(room.area) + " m²",
    );
    if (!room.corridor)
      node(
        "text",
        {
          x,
          y: z + 540,
          fill: "#8da5b3",
          "font-size": 250,
          "text-anchor": "middle",
        },
        dimension(room.clear.x1 - room.clear.x0) +
          " × " +
          dimension(room.clear.z1 - room.clear.z0) +
          " m",
      );
  }
  node(
    "text",
    {
      x: model.width / 2,
      y: -310,
      fill: "#91aaba",
      "font-size": 170,
      "text-anchor": "middle",
    },
    "X: " +
      model.axesX
        .slice(1)
        .map((x, i) => number((x - model.axesX[i]) / 1000))
        .join(" + ") +
      " m",
  );
  node(
    "text",
    {
      x: model.width / 2,
      y: model.depth + 430,
      fill: "#91aaba",
      "font-size": 160,
      "text-anchor": "middle",
    },
    "Z: " +
      model.axesZ
        .slice(1)
        .map((z, i) => number((z - model.axesZ[i]) / 1000))
        .join(" + ") +
      (englishLabel(overlay?.name ?? "") === "Basement" ? " m · access from the ground-floor hall" : englishLabel(overlay?.name ?? "") === "Attic" ? " m · access via the upper-floor hall stairs" : " m · entrance on the right"),
  );
  container.replaceChildren(svg);
}
