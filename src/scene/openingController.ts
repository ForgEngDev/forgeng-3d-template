import { leafMatrix, type OperableOpening } from "./joineryData.ts";
export interface OpeningState { id:string; amount:number; target:number; locked:boolean }
export interface OpeningSnapshot { version:1; states:OpeningState[] }
interface Motion extends OpeningState { from:number; elapsed:number; duration:number }
export type InteractionResult = {accepted:true} | {accepted:false;reason:"locked"|"not-closed"|"fixed"};

/** Engine-independent gameplay state. update() takes seconds, not frame counts.
 * Physics consumers must update the returned OBB poses as the leaves move;
 * an open door still has a physical leaf and never loses its collider.
 */
export class OpeningController {
  revision=0;
  canMove:(definition:OperableOpening,angle:number)=>boolean=()=>true;
  private definitions=new Map<string,OperableOpening>();
  private states=new Map<string,Motion>();
  private listeners=new Set<()=>void>();
  constructor(definitions:OperableOpening[]) { this.reset(definitions); }
  reset(definitions:OperableOpening[]):void {
    this.definitions=new Map(definitions.map(d=>[d.id,d]));
    if(this.definitions.size!==definitions.length) throw new Error("Dupliran ID krila.");
    this.states=new Map(definitions.map(d=>[d.id,{id:d.id,amount:0,target:0,locked:false,from:0,elapsed:0,duration:d.duration}]));
    this.emit();
  }
  private require(id:string):Motion {
    const state=this.states.get(id);
    if(!state) throw new Error("Nepoznat otvor: "+id);
    return state;
  }
  getState(id:string):OpeningState {
    const {amount,target,locked}=this.require(id);
    return {id,amount,target,locked};
  }
  getAngle(id:string):number { return this.require(id).amount*this.definitions.get(id)!.maxAngle; }
  setOpen(id:string,open:boolean):InteractionResult {
    const s=this.require(id);
    if(this.definitions.get(id)!.fixed)return {accepted:false,reason:"fixed"};
    if(s.locked) return {accepted:false,reason:"locked"};
    const target=open?1:0;
    if(s.target===target) return {accepted:true};
    s.target=target;s.from=s.amount;s.elapsed=0;
    s.duration=this.definitions.get(id)!.duration*Math.abs(target-s.amount);
    this.emit();return {accepted:true};
  }
  toggle(id:string):InteractionResult {return this.setOpen(id,this.require(id).target===0);}
  setLocked(id:string,locked:boolean):InteractionResult {
    const s=this.require(id);
    if(this.definitions.get(id)!.fixed)return {accepted:false,reason:"fixed"};
    if(locked&&(s.amount!==0||s.target!==0))return {accepted:false,reason:"not-closed"};
    s.locked=locked;this.emit();return {accepted:true};
  }
  /** Editor pose control; gameplay normally uses setOpen/toggle. */
  setAmount(id:string,amount:number):InteractionResult {
    if(!Number.isFinite(amount)||amount<0||amount>1)throw new Error("Položaj mora biti 0–1.");
    const s=this.require(id);
    if(this.definitions.get(id)!.fixed)return {accepted:false,reason:"fixed"};
    if(s.locked)return {accepted:false,reason:"locked"};
    s.amount=amount;s.target=amount;s.from=amount;s.elapsed=0;this.emit();return {accepted:true};
  }
  update(dt:number):boolean {
    if(!Number.isFinite(dt)||dt<0)throw new Error("Vreme animacije mora biti nenegativno, u sekundama.");
    let changed=false;
    for(const s of this.states.values()) {
      if(s.amount===s.target||dt===0)continue;
      s.elapsed+=dt;
      const t=Math.min(1,s.duration>0?s.elapsed/s.duration:1),ease=t*t*(3-2*t);
      const next=t===1?s.target:s.from+(s.target-s.from)*ease;
      const d=this.definitions.get(s.id)!;if(!this.canMove(d,next*d.maxAngle)){s.elapsed-=dt;continue;}
      s.amount=next;changed=true;
    }
    if(changed)this.emit();return changed;
  }
  subscribe(listener:()=>void):()=>void {this.listeners.add(listener);return ()=>this.listeners.delete(listener);}
  private emit():void {this.revision++;for(const fn of this.listeners)fn();}
  snapshot():OpeningSnapshot {return {version:1,states:[...this.states.keys()].map(id=>this.getState(id))};}
  restore(snapshot:OpeningSnapshot):void {
    if(snapshot.version!==1||!Array.isArray(snapshot.states))throw new Error("Nepodržan zapis otvora.");
    const seen=new Set<string>();
    for(const s of snapshot.states) {
      if(seen.has(s.id)||!Number.isFinite(s.amount)||!Number.isFinite(s.target)||s.amount<0||s.amount>1||s.target<0||s.target>1||
        typeof s.locked!=="boolean"||(s.locked&&(s.amount!==0||s.target!==0)))throw new Error("Neispravno stanje otvora.");
      if(this.definitions.get(s.id)?.fixed&&(s.amount!==0||s.target!==0))throw new Error("Fiksno zastakljenje ne može da se otvori.");
      seen.add(s.id);
    }
    for(const saved of snapshot.states) {
      const s=this.states.get(saved.id);if(!s)continue;
      Object.assign(s,saved,{from:saved.amount,elapsed:0,duration:this.definitions.get(saved.id)!.duration*Math.abs(saved.target-saved.amount)});
    }
    this.emit();
  }
  getColliders() {
    return [...this.definitions.values()].flatMap(d=>d.leaves.map(leaf=>({
      id:leaf.id,openingId:d.id,type:"obb" as const,
      matrix:leafMatrix(leaf,this.getAngle(d.id),[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]),
    })));
  }
}
