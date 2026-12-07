/** The separate opaque helper renders the opaque queue and ends its pass.
 * Keep the encoder open for transparent draws when both queues use the same
 * color targets. The original transparent helper restores bindings and ends it.
 */
export function joinScenePasses(source:string,trial:string){
  const boundary=/,this\.executeMainScenePass\(t\.pass,e\.sceneManager,e\.useTimestamps,(\w+)\);(?:const|let) r=this\.options\.beginTransparentScenePass\(e\.encoder,t\.mainColorView,t\.sceneColorView\);/g;
  if([...source.matchAll(boundary)].length!==1)throw Error("ForgeNG scene pass boundary changed");
  return source.replace(boundary,(_,context)=>`;let r;
    if(${trial}?.mode==="all" && !t.velocityAllowed && !(e.particleSystem?.getCount()>0)){
      e.sceneManager.render(t.pass,"opaque",${context});
      r=t.pass;
      ${trial}.joined++;
    }else{
      this.executeMainScenePass(t.pass,e.sceneManager,e.useTimestamps,${context});
      r=this.options.beginTransparentScenePass(e.encoder,t.mainColorView,t.sceneColorView);
    }`);
}
