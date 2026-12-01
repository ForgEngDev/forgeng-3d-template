/** Coalesce input within one frame, serialize GPU work, and never drop the latest choice. */
export class LivePreview {
  private revision=0;
  private active=false;
  private scheduled=false;
  private disposed=false;
  private render:(isCurrent:()=>boolean)=>Promise<void>;
  private schedule:(callback:()=>void)=>void;
  private onError:(error:unknown)=>void;
  constructor(render:(isCurrent:()=>boolean)=>Promise<void>,
    schedule:(callback:()=>void)=>void=callback=>{requestAnimationFrame(callback);},
    onError:(error:unknown)=>void=console.error) {this.render=render;this.schedule=schedule;this.onError=onError;}
  request():void {
    if(this.disposed)return;
    this.revision++;
    this.enqueue();
  }
  dispose():void {this.disposed=true;this.revision++;}
  private enqueue():void {
    if(this.disposed||this.active||this.scheduled)return;
    this.scheduled=true;
    this.schedule(()=>{this.scheduled=false;if(!this.disposed)void this.run();});
  }
  private async run():Promise<void> {
    const revision=this.revision;
    this.active=true;
    try {await this.render(()=>!this.disposed&&this.revision===revision);}
    catch(error){if(!this.disposed&&this.revision===revision)this.onError(error);}
    finally {this.active=false;if(this.revision!==revision)this.enqueue();}
  }
}
