import {startupTasks,taskPercent,type StartupTask,type StartupUpdate} from "./startupProgress.ts";

const find=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const seconds=new Intl.NumberFormat("sr-Latn",{minimumFractionDigits:1,maximumFractionDigits:1});
const duration=(ms:number)=>seconds.format(ms/1000)+" s";
function size(bytes:number|undefined){
  if(bytes===undefined)return "—";
  if(bytes<1024)return `${bytes} B`;
  return bytes>=1024*1024?`${seconds.format(bytes/(1024*1024))} MiB`:`${Math.round(bytes/1024)} KiB`;
}

function detailFor({detail,transfers}:StartupUpdate){
  if(!transfers)return detail??"";
  const {measuredFiles,expectedFiles,cachedFiles,networkBytes,cachedBytes}=transfers;
  const summary=measuredFiles
    ? `Mrežno ${size(networkBytes)} · Predmemorija ${size(cachedBytes)} (${cachedFiles}/${measuredFiles} datoteka)`
    : "Mrežno mjerenje nije dostupno";
  const coverage=measuredFiles>0&&measuredFiles<expectedFiles?` · Izmjereno ${measuredFiles}/${expectedFiles}`:"";
  return `${detail?detail+" · ":""}${summary}${coverage}`;
}

interface TaskRecord extends StartupUpdate {
  start?:number;
  end?:number;
  cells:HTMLTableCellElement[];
  label:HTMLElement;
  detailText:HTMLElement;
}

export function startupScreen(onEnter:()=>void,onReport:()=>void,onRetry:()=>void,signal:AbortSignal){
  const screen=find("startup-screen"),viewport=find("viewport"),play=find<HTMLButtonElement>("startup-play");
  const retry=find("startup-retry"),reportButton=find("startup-report"),state=find("startup-state");
  const percent=find("startup-percent"),bar=find<HTMLProgressElement>("startup-total"),elapsed=find("startup-elapsed");
  const feedback=find("startup-feedback"),clipboard=find<HTMLTextAreaElement>("startup-clipboard");
  const list=find("startup-tasks"),rows=new Map<StartupTask,TaskRecord>();
  let readyAt:number|undefined,failedAt:number|undefined;
  screen.tabIndex=-1;
  list.replaceChildren();
  for(const [task,title] of startupTasks){
    const row=document.createElement("tr");
    const name=row.insertCell(),label=document.createElement("span"),detailText=document.createElement("small");
    label.textContent=title;name.append(label,detailText);
    const cells=[row.insertCell(),row.insertCell(),row.insertCell()];
    list.append(row);rows.set(task,{task,cells,label,detailText});
  }
  const taskStatus=(row:TaskRecord)=>{
    if(row.start===undefined)return "—";
    const progress=taskPercent(row);
    return progress===undefined?"U toku":`${progress}%`;
  };
  const elapsedFor=(row:TaskRecord,now:number)=>row.start===undefined?"—":duration((row.end??now)-row.start);
  function draw(){
    if(screen.hidden)return;
    const now=readyAt??failedAt??performance.now();
    const progress=startupTasks.reduce((sum,[task,,weight])=>sum+weight*(taskPercent(rows.get(task)!)??0)/100,0);
    const value=readyAt===undefined?Math.min(99,Math.floor(progress)):100;
    percent.textContent=value+"%";bar.value=value;
    elapsed.textContent=`Vrijeme učitavanja ${duration(now)}`;
    for(const row of rows.values()){
      row.label.closest("tr")!.dataset.state=row.done?"done":row.start===undefined?"waiting":"running";
      const detail=detailFor(row);
      row.detailText.hidden=!detail;
      row.detailText.textContent=detail;
      row.cells[0].textContent=taskStatus(row);
      row.cells[1].textContent=elapsedFor(row,now);
      row.cells[2].textContent=size(row.bytes);
    }
  }
  const timer=window.setInterval(draw,250);
  signal.addEventListener("abort",()=>window.clearInterval(timer),{once:true});
  function show(){
    screen.hidden=false;
    viewport.inert=true;
    screen.scrollTop=0;
    screen.focus({preventScroll:true});
    draw();
  }
  function update(data:StartupUpdate){
    const row=rows.get(data.task)!;
    if(row.done)return;
    row.start??=performance.now();
    Object.assign(row,data);
    if(row.done)row.end=performance.now();
  }
  function reset(){
    if(failedAt===undefined)return;
    for(const [task,row] of rows){
      if(task==="engine"&&row.done)continue;
      row.start=row.end=row.bytes=row.loaded=row.total=undefined;
      row.detail=row.transfers=undefined;row.done=false;
    }
    failedAt=undefined;readyAt=undefined;
    retry.hidden=true;play.hidden=true;clipboard.hidden=true;
    feedback.hidden=true;state.textContent="Učitavanje grada";
    draw();
  }
  function fail(message:string){
    failedAt=performance.now();readyAt=undefined;
    state.textContent="Učitavanje prekinuto";
    feedback.textContent=message;feedback.hidden=false;
    retry.hidden=false;play.hidden=true;
    show();
  }
  function finish(){
    // Keep a finished task finished when the completed report is opened again.
    readyAt??=performance.now();failedAt=undefined;
    state.textContent="Grad je spreman";
    retry.hidden=true;play.hidden=false;
    draw();
  }
  play.addEventListener("click",()=>{
    if(readyAt===undefined)return;
    screen.hidden=true;viewport.inert=false;
    reportButton.hidden=false;
    find("game").focus({preventScroll:true});
    onEnter();
  },{signal});
  retry.addEventListener("click",onRetry,{signal});
  reportButton.addEventListener("click",()=>{
    state.textContent="Izvještaj učitavanja";
    play.firstChild!.textContent="Nazad u grad ";
    feedback.hidden=true;clipboard.hidden=true;
    show();onReport();
  },{signal});
  find("startup-copy").addEventListener("click",async()=>{
    const now=readyAt??failedAt??performance.now();
    const summary=["Obala · izvještaj učitavanja",`Verzija: ${import.meta.env.BASE_URL}`,
      `Ekran: ${innerWidth} × ${innerHeight} CSS px · DPR ${devicePixelRatio}`,
      `Ukupno: ${readyAt===undefined?percent.textContent:"100%"} · ${duration(now)}`,"",
      ...startupTasks.map(([task,title])=>{
        const row=rows.get(task)!;
        const detail=detailFor(row);
        return `${title} | ${taskStatus(row)} | ${elapsedFor(row,now)} | ${size(row.bytes)}${detail?" | "+detail:""}`;
      }),"Podaci obuhvataju pakete ili bafere, zavisno od zadatka. Mrežno mjeri sadržaj odgovora bez HTTP zaglavlja. Zadaci se mogu preklapati."].join("\n");
    try{
      await navigator.clipboard.writeText(summary);
      feedback.textContent="Izvještaj je kopiran.";clipboard.hidden=true;
    }catch{
      clipboard.value=summary;clipboard.hidden=false;clipboard.focus();clipboard.select();
      feedback.textContent="Označeni izvještaj možeš kopirati ručno.";
    }
    feedback.hidden=false;
  },{signal});
  show();
  return {update,reset,finish,fail,get visible(){return !screen.hidden;}};
}
