import type {Vec3 as V3} from "./buildingData.ts";
type XZ=[number,number];

interface HallSite {
  at(u:number,v:number):XZ;
  floor(u:number):number;
  yaw:number;
  part(id:string,x:number,y:number,z:number,size:V3,tint:string,rotation?:number):void;
  beam(id:string,a:XZ,b:XZ,width:number,bottom:number,top:number,tint:string):void;
  sign(label:string,detail:string,position:XZ,y:number,yaw:number,size:number):void;
}

const front=6,rear=28,wall=15,axis=(front+rear)/2;
const brick="#a6634e",brickDeep="#884a39",brickLight="#b6785d";
const stone="#d2b18c",stoneLight="#e3c6a2",baseStone="#aa927b";
const metal="#34494f",roof="#3c505b",zinc="#50636b",glass="#75949b",brass="#bf9860";
const steel="#33454a",trim="#1d615d";

/** A masonry station with a high central hall and lower waiting-room wings.
 * The unbroken centre aisle joins the forecourt and the platform concourse. */
export function addCapeStationHall({at,floor,part,beam,sign}:HallSite){
  const y=floor(axis),base=Math.min(y,floor(front),floor(rear))-.18;
  const [x0,z0]=at(0,0),[x1,z1]=at(1,0),rotation=Math.atan2(z1-z0,x1-x0);
  let next=0;
  function box(id:string,u:number,v:number,h:number,size:V3,tint:string){
    const [x,z]=at(u,v);
    part("hall-"+id+"-"+next++,x,h,z,size,tint,rotation);
  }
  function band(id:string,u:number,v:number,toU:number,toV:number,depth:number,lo:number,hi:number,tint:string){
    beam("hall-"+id+"-"+next++,at(u,v),at(toU,toV),depth,lo,hi,tint);
  }
  function end(tint:string,u:number,a:number,b:number,lo:number,hi:number,depth=.54){
    band("end",u,a,u,b,depth,lo,hi,tint);
  }
  function side(tint:string,v:number,a:number,b:number,lo:number,hi:number,depth=.54){
    band("side",a,v,b,v,depth,lo,hi,tint);
  }

  for(const u of [front,rear]){
    const outside=u===front?-1:1,face=u+outside*.31;
    // Independent masonry piers, so the central doors have a physical opening.
    for(const s of [-1,1]){
      const flank=(a:number,b:number,tint:string,lo:number,hi:number,depth=.54)=>
        end(tint,u,Math.min(s*a,s*b),Math.max(s*a,s*b),lo,hi,depth);
      for(const [a,b] of [[3.08,3.78],[6.10,7.32],[7.32,8.04],[10.42,11.14],[13.52,15.08]]){
        flank(a,b,brick,base,y+7.64);
        flank(a,b,baseStone,base,y+.67,.62);
      }
      flank(3.78,6.10,brickDeep,base,y+1.16);
      flank(3.78,6.10,glass,y+1.16,y+4.32,.24);
      flank(3.78,6.10,stone,y+4.32,y+4.71,.68);
      for(const [a,b] of [[8.04,10.42],[11.14,13.52]]){
        flank(a,b,brick,base,y+1.21);
        flank(a,b,glass,y+1.21,y+4.62,.25);
        flank(a,b,brickLight,y+4.62,y+7.64);
        flank(a,b,stoneLight,y+1.12,y+1.28,.70);
        flank(a,b,stone,y+4.54,y+4.75,.70);
        box("window-mullion",face,s*(a+b)/2,y+2.89,[.086,3.24,.095],metal);
        box("window-transom",face,s*(a+b)/2,y+3.29,[.086,.11,b-a],metal);
      }
      box("entrance-jamb",face,s*3.14,(base+y+4.7)/2,[.82,y+4.7-base,.28],stoneLight);
      const doorHeight=floor(u);
      box("open-door",u-outside*.83,s*2.92,doorHeight+1.77,[1.37,3.48,.12],glass);
      box("door-head",u-outside*.83,s*2.92,doorHeight+3.55,[1.42,.12,.18],metal);
      box("door-base",u-outside*.83,s*2.92,doorHeight+.21,[1.42,.24,.18],metal);
      for(const d of [-.685,.685])
        box("door-stile",u-outside*.83+d,s*2.92,doorHeight+1.79,[.10,3.54,.17],metal);
      for(const v of [3.83,4.94,6.04])box("vestibule-mullion",face,s*v,y+2.74,[.095,3.20,.105],metal);
      box("entrance-pilaster",face,s*6.72,(base+y+8.14)/2,[.91,y+8.14-base,.66],stone);
    }
    end(stone,u,-7.32,7.32,y+4.73,y+5.14,.75);
    end(brick,u,-7.32,7.32,y+5.14,y+8.86);
    end(stoneLight,u,-15.24,15.24,y+7.64,y+7.91,.73);
    // A separate upper façade with a recessed glazed ribbon and stone cope.
    end(brickLight,u,-7.3,7.3,y+8.86,y+11.66);
    for(const v of [-4.65,-2.55,2.55,4.65]){
      box("fanlight-surround",face,v,y+9.89,[.19,1.46,1.60],stone);
      box("fanlight",face+outside*.10,v,y+9.89,[.075,1.25,1.37],glass);
      box("fanlight-mullion",face+outside*.17,v,y+9.89,[.10,1.24,.095],metal);
    }
    end(stone,u,-7.55,7.55,y+11.53,y+11.79,.83);
    sign(u===front?"Cape Station":"Rail Concourse",u===front?"Regional Rail":"Platforms 1–2",at(u+outside*.44,0),
      y+6.16,rotation-outside*Math.PI/2,6.4);
    box("flush-threshold",u,0,floor(u)+.012,[.77,.026,6.12],baseStone);
  }

  for(const s of [-1,1]){
    const v=s*wall,face=s*(wall+.29);
    side(baseStone,v,front,rear,base,y+.65,.61);
    side(brick,v,front,rear,y+.65,y+1.40);
    side(brickLight,v,front,rear,y+5.12,y+7.64);
    for(let i=0;i<4;i++){
      const left=front+i*5.5,right=left+5.5,centre=(left+right)/2;
      side(brickDeep,v,left,left+1.14,y+1.4,y+5.12);
      side(brick,v,right-1.14,right,y+1.4,y+5.12);
      side(glass,v,left+1.14,right-1.14,y+1.45,y+5.07,.27);
      side(stoneLight,v,left+1.05,right-1.05,y+1.32,y+1.52,.73);
      side(stone,v,left+1.05,right-1.05,y+4.99,y+5.21,.72);
      for(const u of [centre-.55,centre+.55])box("side-mullion",u,face,y+3.22,[.11,3.5,.09],metal);
      box("side-transom",centre,face,y+3.85,[3.22,.11,.09],metal);
    }
    side(stoneLight,v,front,rear,y+7.64,y+7.91,.73);

    const wingCentre=s*11.14;
    box("wing-roof",axis,wingCentre,y+7.87,[23.30,.33,8.64],roof);
    for(const u of [front,rear])box("wing-roof-coping",u,wingCentre,y+8.06,[.18,.22,8.72],metal);
    side(zinc,s*15.39,front-.64,rear+.64,y+7.87,y+8.05,.19);
    for(let i=0;i<7;i++)box("metal-seam",axis,s*(7.95+i*1.05),y+8.045,[22.90,.052,.06],zinc);

    const clerestory=s*7.18;
    for(let i=0;i<5;i++){
      const a=front+i*4.4,b=a+4.4;
      side(brick,clerestory,a,a+.48,y+7.64,y+11.60,.47);
      side(metal,clerestory,a+.48,b,y+8.20,y+8.46,.32);
      side(metal,clerestory,a+.48,b,y+10.68,y+10.96,.32);
      // Break the glazed ribbon with open, screened vents at the ends.
      if(i>0&&i<4)side(glass,clerestory,a+.48,b,y+8.46,y+10.68,.16);
      for(const u of [a+1.7,a+2.95])box("clerestory-mullion",u,clerestory,y+9.56,[.09,2.23,.28],metal);
    }
    side(brickLight,clerestory,front,rear,y+7.64,y+8.20,.47);
    side(stone,clerestory,front,rear,y+10.96,y+11.60,.50);
  }
  box("nave-roof",axis,0,y+11.76,[23.20,.34,15.14],roof);
  for(let i=-6;i<=6;i++)box("nave-seam",axis,i*1.14,y+11.95,[22.90,.046,.055],zinc);
  for(const u of [front-.56,rear+.56])box("nave-coping",u,0,y+12.03,[.17,.22,15.22],metal);

  // Brass-rimmed clock, divided into narrow strips to round its face.
  function disk(u:number,r:number,depth:number,tint:string){
    const rows=19;
    for(let i=0;i<rows;i++){
      const h=r*((2*i+1)/rows-1);
      box("clock",u,0,y+9.64+h,[depth,2*r/rows,2*Math.sqrt(r*r-h*h)],tint);
    }
  }
  disk(front-.40,1.00,.22,metal);
  disk(front-.535,.88,.09,brass);
  disk(front-.602,.80,.075,"#f0dfba");
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    box("clock-mark",front-.651,.67*Math.sin(a),y+9.64+.67*Math.cos(a),[.035,.070,.070],metal);
  }
  box("clock-pin",front-.679,0,y+9.64,[.045,.085,.085],metal);
  for(const [angle,length] of [[-.94,.51],[.77,.63]])for(let i=1;i<=9;i++){
    const r=length*i/9;
    box("clock-hand",front-.67,r*Math.sin(angle),y+9.64+r*Math.cos(angle),[.045,.070,.070],metal);
  }

  for(const u of [11,17,23]){
    band("roof-truss",u,-7.14,u,7.14,.27,y+9.94,y+10.23,metal);
    for(const s of [-1,1]){
      const v=s*7.02,ground=floor(u);
      box("nave-column",u,v,(ground+y+11.4)/2,[.48,y+11.4-ground,.50],metal);
      box("column-base",u,v,ground+.26,[.80,.52,.82],baseStone);
      box("lamp-drop",u,s*4.18,y+8.79,[.07,2.33,.07],metal);
      box("lamp-hood",u,s*4.18,y+7.61,[.76,.23,.75],metal);
      box("lamp-lens",u,s*4.18,y+7.44,[.63,.11,.64],"#f3d5a3");
    }
  }
  for(const s of [-1,1])for(const u of [10,16,22,25.4]){
    const v=s*10.1,ground=floor(u);
    box("bench-seat",u,v,ground+.49,[2.95,.16,.66],"#8b6248");
    box("bench-back",u,v+s*.29,ground+.81,[2.95,.58,.13],"#8b6248");
    for(const a of [-1.14,1.14])box("bench-leg",u+a,v,ground+.23,[.10,.46,.52],metal);
  }
  const counter=floor(15.4);
  box("ticket-counter",15.4,-12.74,counter+.51,[4.23,1.02,.88],baseStone);
  box("ticket-counter-top",15.4,-12.74,counter+1.07,[4.38,.14,1.02],stoneLight);
  sign("Tickets","Information",at(15.4,-13.12),counter+2.74,rotation,3.7);
  sign("Platforms","Trains · Lifts",at(25.9,0),floor(25.9)+3.72,rotation+Math.PI/2,4.9);
}

export function addStreetStationHall({at:stationPoint,floor:ground,yaw,part,beam,sign}:HallSite,name:string,route="RB3"){
  const floor=ground(-8);
  const stone="#c1b7a6",glass="#8ba9af";
  for(const u of [-12.12,-3.88]){
    beam("hall-plinth",stationPoint(u,9.78),stationPoint(u,14.25),.27,floor-.16,floor+.85,stone);
    beam("hall-windows",stationPoint(u,9.78),stationPoint(u,14.25),.13,floor+.85,floor+2.56,glass);
    beam("hall-lintel",stationPoint(u,9.78),stationPoint(u,14.25),.26,floor+2.56,floor+3.32,stone);
    for(const v of [9.79,11.28,12.77,14.25]){
      const [x,z]=stationPoint(u,v);
      part("hall-post",x,floor+1.58,z,[.21,3.35,.19],steel,yaw);
    }
  }
  for(const v of [9.78,14.25]){
    for(const [a,b] of [[-12.12,-9.78],[-6.22,-3.88]]){
      beam("hall-front-base",stationPoint(a,v),stationPoint(b,v),.23,floor-.16,floor+.76,stone);
      beam("hall-front-window",stationPoint(a,v),stationPoint(b,v),.14,floor+.76,floor+2.58,glass);
    }
    beam("hall-front-beam",stationPoint(-12.24,v),stationPoint(-3.76,v),.28,floor+2.58,floor+3.31,stone);
    sign(name,route,stationPoint(-8,v+(v<12?-.19:.19)),floor+2.94,yaw,3.58);
  }
  beam("ticket-counter",stationPoint(-11.68,11.40),stationPoint(-10.42,11.40),.54,floor+.42,floor+1.02,trim);
  beam("station-bench",stationPoint(-5.45,12.12),stationPoint(-4.08,12.12),.47,floor+.32,floor+.49,steel);
}

export function streetStationRoof(beam:(u0:number,u1:number,v:number,y0:number,y1:number,width:number,thickness:number)=>void){
  beam(-12.65,-8,12.08,3.28,4.20,5.45,.23);
  beam(-8,-3.35,12.08,4.20,3.28,5.45,.23);
}

export function platformShelter(doubleTrack:boolean,beam:(kind:"roofing"|"column",u0:number,u1:number,v:number,width:number,top:number,bottom:number)=>void){
  beam("roofing",doubleTrack?3.8:-12,doubleTrack?17:12,3.55,4.15,3.24,3.00);
  for(const u of doubleTrack?[5,15]:[-10,0,10])beam("column",u-.15,u+.15,4.48,.22,3.00,-.12);
}
