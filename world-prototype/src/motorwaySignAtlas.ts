declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
import type {GeometryData,InstancedMesh} from "forgeng";
import type {SignFace,SignPanel} from "./motorwaySign.ts";

const cellW=256,cellH=128,margin=4;
const blue="#125198",white="#fffef5",metal="#849092";

const numberPatterns:Record<string,string[]>={
  "0":[".###.","##.##","##.##","##.##","##.##","##.##",".###."],
  "1":["..#..",".##..","..#..","..#..","..#..","..#..",".###."],
  "2":[".###.","#...#","....#","...#.","..#..",".#...","#####"],
  "3":["####.","....#","....#",".###.","....#","....#","####."],
  "4":["...#.","..##.",".#.#.","#..#.","#####","...#.","...#."],
  "5":["#####","#....","#....","####.","....#","....#","####."],
  "6":[".###.","#....","#....","####.","#...#","#...#",".###."],
  "7":["#####","....#","...#.","...#.","..#..","..#..","..#.."],
  "8":[".###.","#...#","#...#",".###.","#...#","#...#",".###."],
  "9":[".###.","#...#","#...#",".####","....#","....#",".###."],
};
function leds(ctx:CanvasRenderingContext2D,value:number,emission=false){
  ctx.fillStyle=emission?"#000000":"#14191c";
  ctx.fillRect(0,0,cellW,cellH);
  const dot=(x:number,y:number,r:number)=>{
    ctx.beginPath();ctx.ellipse(x,y,r*2,r,0,0,Math.PI*2);ctx.fill();
  };
  ctx.fillStyle=emission?"#f02a21":"#ff5036";
  for(const radius of [49,52.4])for(let i=0;i<88;i++){
    const a=2*Math.PI*i/88;
    dot(128+Math.cos(a)*radius*2,64+Math.sin(a)*radius,1.65);
  }
  ctx.fillStyle=emission?"#dfefe7":"#f0fff9";
  const text=String(value),pitch=text.length===3?4.1:5.2,xs=(text.length*6-1)*pitch;
  for(const [i,d] of [...text].entries())for(const [row,line] of numberPatterns[d].entries())
    for(const [col,bit] of [...line].entries())if(bit==="#")
      dot(128-xs+(i*6+col)*pitch*2,64+(row-3)*6.8,1.95);
}
function paintAd(ctx:CanvasRenderingContext2D,face:Extract<SignFace,{kind:"billboard"|"shopSign"|"citylight"}>,glow=false){
  const label=(s:string,x:number,y:number,h:number,max:number,align:CanvasTextAlign="center",weight="bold")=>{
    ctx.font=`${weight} ${h}px Arial, sans-serif`;ctx.textBaseline="middle";ctx.textAlign=align;ctx.fillText(s,x,y,max);
  };
  if(face.kind==="billboard"){
    const specs:[string,string,string,string,string,string][]=[
      ["#0e3b6e","#1ea3d8","#ffffff","OBALA AIR","Direktni letovi · Mediteran & Evropa","#ffd166"],
      ["#0b1628","#123f63","#47f0ff","SOLAR EV","100% Električni · 680 km domet","#ffffff"],
      ["#b83227","#f28c28","#fff7e6","JADRAN JAZZ","Letnji festival · Riva 20:00","#ffd966"],
      ["#f3efe6","#e6dfd0","#1d2126","MUZEJ MODERNE","Savremena arhitektura · Izložba","#d63b2f"],
      ["#0d3d2f","#1b7a56","#ffffff","CAPE ARENA","Veliki derbi · Subota 19:00","#a8ff60"],
      ["#321259","#a31d7b","#ffffff","ADRIA 5G+","Najbrža optička & mobilna mreža","#5ce1e6"],
      ["#0a5c6b","#2ab7ca","#ffffff","MARINA LUX","Jahte, jedrenje & vezovi · Centar","#f6d365"],
      ["#361d14","#6b3c26","#fff3e0","CAFFÈ RIVIERA","Pravi jutarnji espresso na obali","#f4a261"],
      ["#15171c","#2a2e38","#f2d28b","ATELJE MODA","Nova kolekcija · Jesen / Zima","#ffffff"],
      ["#0f3542","#1e6478","#ffffff","OBALA BANK","Pametno bankarstvo bez granica","#72efdd"],
      ["#2d523c","#6b9c6e","#f8f5ec","BOTANIKA SPA","Wellness & termalni bazeni","#f2e8cf"],
      ["#101935","#273b7a","#ffc857","GRAND CINEMA","Premijere u IMAX formatu","#ffffff"],
    ];
    const [c0,c1,fg,title,sub,accent]=specs[((face.id%specs.length)+specs.length)%specs.length];
    const g=ctx.createLinearGradient(0,0,cellW,cellH);
    g.addColorStop(0,c0);g.addColorStop(1,c1);
    ctx.fillStyle=g;ctx.fillRect(0,0,cellW,cellH);
    // Bold geometric accent stripes & graphic emblem
    ctx.fillStyle=accent;
    ctx.globalAlpha=glow?.55:.85;
    ctx.beginPath();ctx.moveTo(0,cellH);ctx.lineTo(54,0);ctx.lineTo(66,0);ctx.lineTo(12,cellH);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.arc(cellW-34,36,24,0,Math.PI*2);ctx.globalAlpha=.22;ctx.fill();
    ctx.globalAlpha=1;
    ctx.fillStyle=accent;ctx.fillRect(24,84,64,5);
    ctx.fillStyle=fg;
    label(title,24,44,32,208,"left");
    ctx.globalAlpha=.92;
    label(sub,24,104,14,212,"left","600");
    ctx.globalAlpha=1;
  }else if(face.kind==="shopSign"){
    const specs:[string,string,string,string][]=[
      ["#182738","#f7efe0","#e8a84a","CAFFÈ MARINA"],
      ["#f5f1e8","#1c2229","#c93b2b","GALERIJA OBALA"],
      ["#7a2224","#fff6ea","#f2c166","BISTRO ADRIA"],
      ["#c97b36","#fff9ee","#3b2110","PEKARA ZORA"],
      ["#16695a","#ffffff","#7ce8c2","APOTEKA CENTAR"],
      ["#1e2736","#ffffff","#4ecdc4","OPTIKA VIZURA"],
      ["#264059","#f8f1e5","#e9b44c","KNJIŽARA LUKA"],
      ["#1b1c20","#f0d591","#f0d591","ATELJE SOL"],
      ["#4f1d2e","#f9efe6","#d9a05b","VINOTEKA RT"],
      ["#2a333d","#ffffff","#ff6b4a","STUDIO FORMA"],
      ["#10455b","#ffffff","#56cfe1","BANKA JADRAN"],
      ["#1c2e28","#f3e4c3","#d4af37","HOTEL RIVIERA"],
    ];
    const [bg,fg,accent,name]=specs[((face.id%specs.length)+specs.length)%specs.length];
    ctx.fillStyle=bg;ctx.fillRect(0,0,cellW,cellH);
    ctx.strokeStyle=accent;ctx.lineWidth=4;ctx.strokeRect(7,7,cellW-14,cellH-14);
    ctx.fillStyle=accent;ctx.fillRect(16,42,10,44);
    ctx.fillStyle=fg;
    label(name,136,66,30,204,"center");
  }else{
    const specs:[string,string,string,string,string,string][]=[
      ["#152238","#26466d","#ffffff","TEATAR","OBALA · 20:00","#f4b942"],
      ["#7b1e2b","#b83b3b","#fff8ee","FILHARMONIJA","KONCERT · PETAK","#ffd166"],
      ["#0e5c52","#1c9c87","#ffffff","METRO M1","CENTAR · LUKA","#a8f9ff"],
      ["#f4efe6","#e3dac9","#1b2028","EXPO 2026","DIZAJN & MORE","#d93829"],
      ["#1b242c","#2c3a47","#f2d28b","HOTEL GRAND","ROOFTOP BAR","#ffffff"],
      ["#2d1647","#64258c","#ffffff","KINO CENTAR","PREMIJERE","#ff6b9d"],
      ["#0b4f6c","#1985a1","#ffffff","FESTIVAL","MORA · RIVA","#ffe066"],
      ["#243b2e","#467355","#f7f4ea","GALERIJA","ULAZ SLOBODAN","#d4e09b"],
    ];
    const [c0,c1,fg,top,bot,accent]=specs[((face.id%specs.length)+specs.length)%specs.length];
    const g=ctx.createLinearGradient(0,0,0,cellH);
    g.addColorStop(0,c0);g.addColorStop(1,c1);
    ctx.fillStyle=g;ctx.fillRect(0,0,cellW,cellH);
    ctx.fillStyle=accent;
    ctx.fillRect(0,0,cellW,14);
    ctx.beginPath();ctx.arc(cellW/2,64,44,0,Math.PI*2);ctx.globalAlpha=.16;ctx.fill();ctx.globalAlpha=1;
    ctx.fillStyle=fg;label(top,cellW/2,48,32,226);
    ctx.fillStyle=accent;ctx.fillRect(68,72,120,4);
    ctx.fillStyle=fg;label(bot,cellW/2,98,20,226,"center","600");
  }
  if(glow){
    // Softly dim emission map so backlit ads stay rich and legible at night.
    ctx.fillStyle="rgba(0,0,0,0.42)";
    ctx.fillRect(0,0,cellW,cellH);
  }
}

function paint(ctx:CanvasRenderingContext2D,face:SignFace){
  if(face.kind==="ledSpeed"){leds(ctx,face.value);return;}
  if(face.kind==="billboard"||face.kind==="shopSign"||face.kind==="citylight"){paintAd(ctx,face,false);return;}
  const label=(s:string,x:number,y:number,h:number,max:number,align:CanvasTextAlign="center")=>{
    ctx.font="bold "+h+"px Arial, sans-serif";ctx.textBaseline="middle";ctx.textAlign=align;ctx.fillText(s,x,y,max);
  };
  ctx.fillStyle=blue;ctx.fillRect(0,0,cellW,cellH);
  ctx.fillStyle=white;ctx.strokeStyle=white;ctx.lineWidth=3;
  if(face.kind==="noEntry"||face.kind==="oneWay"){
    if(face.kind==="noEntry"){
      ctx.fillStyle="#c22937";ctx.fillRect(0,0,cellW,cellH);
      ctx.fillStyle=white;ctx.fillRect(49,53,158,22);
    }else{
      ctx.strokeRect(9,5,238,118);
      ctx.beginPath();ctx.moveTo(128,20);ctx.lineTo(207,62);ctx.lineTo(155,62);
      ctx.lineTo(155,103);ctx.lineTo(101,103);ctx.lineTo(101,62);ctx.lineTo(49,62);ctx.closePath();ctx.fill();
    }
    return;
  }
  if(face.kind==="yield"||face.kind==="stopControl"||face.kind==="priority"||face.kind==="pedCrossing"){
    // Each coloured area is ink in the same texture, including lettering and pictograms.
    const outline=(points:number[][],color:string)=>{
      ctx.fillStyle=color;ctx.beginPath();
      points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();ctx.fill();
    };
    if(face.kind==="yield"){
      ctx.fillStyle="#c73339";ctx.fillRect(0,0,cellW,cellH);
      outline([[36,12],[220,12],[128,101]],white);
    }else if(face.kind==="stopControl"){
      ctx.fillStyle=white;ctx.fillRect(0,0,cellW,cellH);
      const points=Array.from({length:8},(_,i)=>{
        const angle=(i+.5)*Math.PI/4;
        return [128+119*Math.cos(angle),64+59.5*Math.sin(angle)];
      });
      outline(points,"#bd252e");
      ctx.fillStyle=white;label("STOP",128,67,48,184);
    }else if(face.kind==="priority"){
      ctx.fillStyle=white;ctx.fillRect(0,0,cellW,cellH);
      outline([[128,8],[238,64],[128,120],[18,64]],"#273038");
      outline([[128,13],[230,64],[128,115],[26,64]],"#efc343");
    }else{
      ctx.fillStyle="#2358a1";ctx.fillRect(0,0,cellW,cellH);
      outline([[128,11],[228,110],[28,110]],white);
      ctx.fillStyle="#202830";
      ctx.beginPath();ctx.ellipse(130,39,9.5,5,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#202830";ctx.lineWidth=7;ctx.lineCap="round";
      for(const path of [[[132,49],[126,70],[109,87]],[[126,70],[146,83],[154,90]],[[129,52],[111,62],[99,61]],[[130,51],[145,59],[157,64]]]){
        ctx.beginPath();path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
      }
      for(const x of [71,98,125,152,179])outline([[x,103],[x+17,103],[x+25,96],[x+6,96]],"#202830");
    }
    return;
  }
  if(face.kind==="speed"||face.kind==="endSpeed"){
    ctx.fillRect(0,0,256,128);ctx.save();ctx.scale(2,1);
    ctx.strokeStyle=face.kind==="speed"?"#ca202d":"#555c60";ctx.lineWidth=face.kind==="speed"?10:2;
    ctx.beginPath();ctx.arc(64,64,58,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=face.kind==="speed"?"#161a1c":"#676c70";label(String(face.value),64,67,55,97);
    if(face.kind==="endSpeed"){
      ctx.strokeStyle="#3d4247";ctx.lineWidth=3;
      for(let k=-2;k<=2;k++){ctx.beginPath();ctx.moveTo(16+4*k,110+4*k);ctx.lineTo(108+4*k,18+4*k);ctx.stroke();}
    }
    ctx.restore();return;
  }
  ctx.strokeRect(5,4,246,120);
  if(face.kind==="station"){
    ctx.fillStyle="#1d615d";ctx.fillRect(0,0,cellW,cellH);
    ctx.fillStyle=white;ctx.strokeRect(5,5,246,118);
    label(face.label,128,face.detail?46:64,48,230);
    if(face.detail)label(face.detail,128,91,25,230);
  }else if(face.kind==="countdown"){
    label(String(face.distance),128,22,24,182);
    for(let n=0;n<face.distance/100;n++){
      const y=108-n*22;
      ctx.beginPath();ctx.moveTo(13,y);ctx.lineTo(243,y-16);ctx.lineTo(243,y-26);ctx.lineTo(13,y-10);ctx.fill();
    }
  }else if(face.kind==="motorway"){
    // Two perspective carriageways crossed by the motorway overbridge (Zeichen 330.1).
    for(const dir of [-1,1]){
      ctx.beginPath();ctx.moveTo(128+dir*9,20);ctx.lineTo(128+dir*21,20);
      ctx.lineTo(128+dir*85,109);ctx.lineTo(128+dir*34,109);ctx.fill();
    }
    ctx.fillRect(27,44,202,9);ctx.fillRect(51,50,8,15);ctx.fillRect(197,50,8,15);
  }else if(face.kind==="remaining"){
    label("Još",128,34,32,205);label(face.distance+" m",128,86,44,216);
  }else if(face.kind==="tunnel"){
    // White tunnel silhouette with the road converging through its dark opening.
    ctx.fillRect(28,15,200,72);ctx.fillStyle="#232a2e";
    ctx.beginPath();ctx.moveTo(60,80);ctx.lineTo(60,57);ctx.bezierCurveTo(60,11,196,11,196,57);ctx.lineTo(196,80);ctx.fill();
    ctx.fillStyle=white;
    for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(128+side*12,58);ctx.lineTo(128+side*48,81);ctx.lineTo(128+side*35,81);ctx.fill();}
    if(face.name)label(face.name,128,94,17,222);
    label(face.length+" m",128,face.name?113:105,face.name?16:23,204);
  }else if(face.kind==="exit"){
    label(face.route,18,26,22,80,"left");
    const count=Math.max(1,face.destinations.length),pitch=Math.min(32,75/count);
    face.destinations.forEach((s,i)=>label(s,18,54+pitch*i,Math.min(29,pitch),172,"left"));
    label("↗",219,73,53,58);
  }else if(face.kind==="fork"){
    const pitch=Math.min(49,93/Math.max(1,face.destinations.length));
    face.destinations.forEach((s,i)=>{
      const y=30+pitch*i;
      label(i===0?"↖":"↗",31,y,39,49);label(s,69,y,30,169,"left");
    });
    if(face.distance)label(face.distance+" m",221,113,16,65);
  }else if(face.kind==="advance"){
    label(face.route,18,23,21,75,"left");
    label(face.distance+" m",235,23,20,110,"right");
    const rows=face.destinations.length,pitch=Math.min(35,77/Math.max(1,rows));
    face.destinations.forEach((s,i)=>label(s,17,54+pitch*i,Math.min(29,pitch),181,"left"));
    label("↗",219,77,46,45);
  }
}

type SignMaterial={
  setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void;setRoughness(n:number):void;
  setEmissiveTexture(v:GPUTextureView):void;setEmissive(n:number):void;
};
type SignPage={texture:GPUTexture;emission?:GPUTexture;mesh:GeometryData;adBacklit?:boolean;apply(object:InstancedMesh):void};
const isAdFace=(face:SignFace)=>face.kind==="billboard"||face.kind==="shopSign"||face.kind==="citylight";
export function signPages(panels:SignPanel[],device:GPUDevice):SignPage[]{
  const ads=panels.filter(p=>isAdFace(p.signFace));
  const road=panels.filter(p=>!isAdFace(p.signFace));
  return [
    ...atlasPages(road.filter(p=>p.signFace.kind!=="ledSpeed"),device,"static"),
    ...atlasPages(road.filter(p=>p.signFace.kind==="ledSpeed"),device,"led"),
    ...atlasPages(ads,device,"ad"),
  ];
}
function atlasPages(panels:SignPanel[],device:GPUDevice,mode:"static"|"led"|"ad"):SignPage[]{
  if(!panels.length)return [];
  const digital=mode!=="static";
  const designs=[...new Map(panels.map(p=>[JSON.stringify(p.signFace),p.signFace])).entries()];
  const perRow=4,perPage=32,pages=[];
  for(let first=0;first<designs.length;first+=perPage){
    const entries=designs.slice(first,first+perPage),slots=new Map(entries.map(([k],i)=>[k,i]));
    const canvas=document.createElement("canvas");
    canvas.width=perRow*cellW;canvas.height=cellH*2**Math.ceil(Math.log2(Math.ceil(entries.length/perRow)));
    function pageAtlas(glow:boolean){
      const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
      ctx.fillStyle=glow?"#000000":(mode==="ad"?"#222830":metal);ctx.fillRect(0,0,canvas.width,canvas.height);
      entries.forEach(([,face],i)=>{
        ctx.save();ctx.translate((i%perRow)*cellW+margin,Math.floor(i/perRow)*cellH+margin);
        ctx.scale((cellW-2*margin)/cellW,(cellH-2*margin)/cellH);
        if(glow&&face.kind==="ledSpeed")leds(ctx,face.value,true);
        else if(glow&&isAdFace(face))paintAd(ctx,face as Extract<SignFace,{kind:"billboard"|"shopSign"|"citylight"}>,true);
        else paint(ctx,face);
        ctx.restore();
      });
      const levels=6,texture=device.createTexture({label:mode==="ad"?(glow?"City ad glow":"City ad faces"):glow?"Speed display LEDs":"Traffic sign faces",size:[canvas.width,canvas.height],
        format:"rgba8unorm-srgb",mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
      let mip=canvas;
      for(let i=0;i<levels;i++){
        const {data}=mip.getContext("2d")!.getImageData(0,0,mip.width,mip.height);
        device.queue.writeTexture({texture,mipLevel:i},data,{bytesPerRow:mip.width*4},[mip.width,mip.height]);
        if(i+1<levels){
          const next=document.createElement("canvas");next.width=mip.width/2;next.height=mip.height/2;
          next.getContext("2d")!.drawImage(mip,0,0,next.width,next.height);mip=next;
        }
      }
      return texture;
    }
    const texture=pageAtlas(false),emission=digital?pageAtlas(true):undefined;
    const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
    for(const p of panels){
      const slot=slots.get(JSON.stringify(p.signFace));if(slot===undefined)continue;
      const [w,h,depth]=p.size,rx=Math.cos(p.yaw!),rz=Math.sin(p.yaw!);
      const round=p.signFace.kind==="speed"||p.signFace.kind==="endSpeed"||p.signFace.kind==="noEntry";
      const doubleSided=p.signFace.kind==="citylight";
      const rim=round?Array.from({length:32},(_,k)=>[Math.cos(k*Math.PI/16)/2,Math.sin(k*Math.PI/16)/2])
        :p.signFace.kind==="stopControl"?Array.from({length:8},(_,k)=>[Math.cos((k+.5)*Math.PI/4)/2,Math.sin((k+.5)*Math.PI/4)/2])
        :p.signFace.kind==="yield"?[[0,-.5],[.5,.5],[-.5,.5]]:
          p.signFace.kind==="priority"?[[.5,0],[0,.5],[-.5,0],[0,-.5]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
      const vertex=(u:number,v:number,side:number,nx:number,ny:number,nz:number,printed=false)=>{
        positions.push(p.center[0]+rx*u*w-rz*depth*.5*side,p.center[1]+v*h,p.center[2]+rz*u*w+rx*depth*.5*side);
        normals.push(nx,ny,nz);
        const uTex=side>0?u:-u;
        uvs.push(printed?((slot%perRow)*cellW+margin+1+(uTex+.5)*(cellW-2*margin-2))/canvas.width:1/canvas.width,
          printed?(Math.floor(slot/perRow)*cellH+margin+1+(.5-v)*(cellH-2*margin-2))/canvas.height:1/canvas.height);
      };
      for(const front of [1,-1]){
        const start=positions.length/3;
        for(const [u,v] of [[0,0],...rim])vertex(u,v,front,-rz*front,0,rx*front,front>0||doubleSided);
        for(let i=0;i<rim.length;i++){
          const a=start+1+i,b=start+1+(i+1)%rim.length;
          indices.push(start,front>0?a:b,front>0?b:a);
        }
      }
      for(let i=0;i<rim.length;i++){
        const [u,v]=rim[i],[a,b]=rim[(i+1)%rim.length],dx=(a-u)*w,dy=(b-v)*h;
        const length=Math.hypot(dx,dy),nx=rx*dy/length,ny=-dx/length,nz=rz*dy/length;
        const start=positions.length/3;
        vertex(u,v,1,nx,ny,nz);vertex(u,v,-1,nx,ny,nz);
        vertex(a,b,-1,nx,ny,nz);vertex(a,b,1,nx,ny,nz);
        indices.push(start,start+1,start+2,start,start+2,start+3);
      }
    }
    const mesh:GeometryData={positions:Float32Array.from(positions),normals:Float32Array.from(normals),uvs:Float32Array.from(uvs),indices:Uint32Array.from(indices)};
    pages.push({texture,emission,mesh,adBacklit:mode==="ad",apply(object:InstancedMesh){
      const mat=object.getMaterial() as SignMaterial;
      mat.setAlbedoTexture(texture.createView());mat.setRoughness(mode==="ad"?.38:.68);
      if(emission){mat.setEmissiveTexture(emission.createView());mat.setEmissive(mode==="ad"?.08:1.05);}
      mat.setTextureSampler(device.createSampler({minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4}));
      (object as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
    }});
  }
  return pages;
}
