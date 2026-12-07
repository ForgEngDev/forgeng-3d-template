/** The result stays in the DOM even when the game loop goes idle. */
export function streetBenchmarkReport(signal:AbortSignal,profile=false,showFerry?:(value:string)=>void) {
  const panel=document.querySelector<HTMLElement>("#benchmark-result")!;
  const summary=panel.querySelector<HTMLElement>("output")!;
  const copy=panel.querySelector<HTMLButtonElement>("button")!;
  const fallback=panel.querySelector<HTMLTextAreaElement>("textarea")!;
  let report="";
  let requested=false;
  let lock:WakeLockSentinel|undefined;
  if(profile)panel.setAttribute("aria-label","CPU/GPU merenje");

  function releaseScreen() {
    void lock?.release().catch(()=>{});
    lock=undefined;
  }
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){requested=false;releaseScreen();}
  },{signal});
  signal.addEventListener("abort",releaseScreen,{once:true});

  copy.addEventListener("click",async()=>{
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      fallback.hidden=false;
      fallback.focus();
      fallback.select();
      fallback.setSelectionRange(0,report.length);
      try {
        if(!document.execCommand("copy"))return;
      } catch { return; }
    }
    fallback.hidden=true;
    copy.textContent="Kopirano ✓";
    copy.focus({preventScroll:true});
  },{signal});

  return {
    keepScreenAwake() {
      if(requested||document.hidden||!navigator.wakeLock)return;
      requested=true;
      void navigator.wakeLock.request("screen").then(granted=>{
        if(report||signal.aborted||document.hidden)void granted.release().catch(()=>{});
        else lock=granted;
      }).catch(()=>{});
    },
    finish(result:string) {
      const query=new URLSearchParams(location.search);
      const resolve=query.get("bench")==="resolve";
      const joined=query.get("bench")==="joined";
      const store=query.get("bench")==="store";
      const shadow=query.get("bench")==="shadow-map";
      const glass=query.get("bench")==="glass";
      const pavement=query.get("bench")==="pavement";
      const terrain=query.get("bench")==="terrain";
      const pixels=!profile&&query.get("bench")==="pixels";
      const ferry=query.get("bench")==="ferry";
      const desktop=profile&&query.get("profile")==="desktop"||ferry;
      const resolution=pixels?"80% / 60%":profile||joined||shadow||store||resolve||glass||pavement||terrain||query.get("bench")==="auto"?"80%":"adaptivna";
      const target=document.querySelector<HTMLSelectElement>("#frame-target")!.value;
      const release=location.pathname.match(/\/releases\/([^/]+)/)?.[1];
      report=[profile?"Obala · CPU/GPU merenje":terrain?"Obala · A/B teren (A = svi proračuni, B = preskočeni nevidljivi detalji)":"Obala · A/B test",release && "Izdanje "+release,
        [query.get("view"),desktop?"bez FPS limita igre · rezolucija 100% · merenje 30 s":"cilj "+target+" FPS · rezolucija "+resolution].filter(Boolean).join(" · "),
        ferry?"Ista plovidba i kamera · A bez odraza trajekta · B sa odrazom":profile?"Ulice "+(query.get("streetCull")??"off"):joined?"A = dva prolaza · B = jedan prolaz za scenu i staklo":shadow?"Mirna scena · A = ponovno crtanje senki · B = ista mapa senki":store?"MSAA posle spajanja · A = čuvanje uzoraka · B = odbacivanje uzoraka":terrain?"Detalji tla · ista kamera i rezolucija":pixels?"A = cele grupe 80% · B = optimizovane 80% · C = optimizovane 60%":pavement?"Ivičnjaci i ograde · A = cele grupe · B = preskočeni delovi izvan kadra":glass?"A = sa staklom zgrada · B = bez stakla zgrada":resolve?"MSAA · A = dva spajanja uzoraka, B = samo završno":"A = pre optimizacije, B = posle optimizacije",result].filter(Boolean).join("\n");
      summary.textContent=desktop?result.split("\n").filter(line=>line.includes(" FPS")||line.startsWith("3D slika")).join("\n"):glass&&!profile?"A · sa staklom zgrada / B · bez stakla zgrada\n"+result:result;
      fallback.value=report;
      if(ferry&&showFerry){
        const select=document.createElement("select");
        select.setAttribute("aria-label","Poređenje odraza trajekta");
        for(const [value,label] of [["","Slobodna kamera"],["off","Isti kadar · bez odraza"],["on","Isti kadar · sa odrazom"]])
          select.add(new Option(label,value));
        select.addEventListener("change",()=>showFerry(select.value),{signal});
        panel.insertBefore(select,copy);
      }
      panel.hidden=false;
      releaseScreen();
    }
  };
}
