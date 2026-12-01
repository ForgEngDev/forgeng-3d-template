import type { SceneCamera } from "forgeng";
export class OrbitCamera {
  yaw = Math.PI / 4;
  elevation = 0.72;
  distance = 26;
  private homeDistance = 26;
  private homeElevation = .72;
  private homeYaw = Math.PI/4;
  private footprintDistance = 26;
  private tall = false;
  private targetY = 1.5;
  private targetX = 0;
  private targetZ = 0;
  private readonly camera: SceneCamera;
  constructor(camera: SceneCamera) {
    this.camera=camera;
    camera.setFOV(43);
    camera.setClipping(0.1, 12000);
    this.update();
  }
  fit(width: number, depth: number, height = 3.35, minY = 0, options:{centerX?:number;centerZ?:number;yaw?:number;preserveView?:boolean;elevation?:number;distanceScale?:number}={}): void {
    const zoom=this.distance/this.homeDistance;
    this.homeElevation=options.elevation??.72;
    this.targetX=options.centerX??0;this.targetZ=options.centerZ??0;
    this.homeYaw=options.yaw??Math.PI/4;
    this.targetY = minY + (height - minY) * 0.52;
    this.tall = height-minY>Math.max(width,depth)*3;
    if(this.tall)this.targetY=minY+(height-minY)*.48;
    this.footprintDistance=Math.max(width,depth)*3.1;
    this.homeDistance = this.tall ? Math.max(this.footprintDistance,(height-minY)*2.05) : Math.max(width, depth, (height - minY) * 0.8) * (options.distanceScale??3.1);
    if(options.preserveView){this.distance=this.homeDistance*zoom;this.update();}
    else this.preset("iso");
  }
  orbit(dx: number, dy: number): void {
    this.yaw += dx;
    this.elevation = Math.max(0.08, Math.min(1.53, this.elevation + dy));
    this.update();
  }
  zoom(amount: number): void {
    this.distance = Math.max(1.5, Math.min(8000, this.distance * Math.exp(amount)));
    this.update();
  }
  preset(view: "iso" | "front" | "top"): void {
    this.yaw = view === "iso" ? this.homeYaw : 0;
    this.elevation = view === "top" ? 1.53 : view === "front" ? 0.08 : this.tall ? .18 : this.homeElevation;
    this.distance = view === "top" && this.tall ? Math.max(this.footprintDistance,this.homeDistance*.42) : this.homeDistance;
    this.update();
  }
  update(): void {
    const radius = this.distance * Math.cos(this.elevation);
    this.camera.setPosition(
      this.targetX + radius * Math.sin(this.yaw),
      this.targetY + this.distance * Math.sin(this.elevation),
      this.targetZ + radius * Math.cos(this.yaw),
    );
    this.camera.setTarget(this.targetX, this.targetY, this.targetZ);
    this.camera.updateMatrix();
  }
}
