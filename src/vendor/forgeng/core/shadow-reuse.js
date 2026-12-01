/** Conservative opt-in depth-map reuse. The application versions all casters.
 * Camera changes invalidate too: frustum-dependent caster lists must stay correct.
 * Uniforms and lighting are still evaluated every frame. Only depth draws are skipped. */
export class ShadowReuse {
  rendered=0; reused=0; key=null; texture=null; owner=null;
  invalidate(){this.key=null;}
  run(key,texture,owner,draw){
    if(key!==null&&key!==undefined&&texture&&key===this.key&&texture===this.texture&&owner===this.owner){this.reused++;return false;}
    this.key=null;
    draw();
    this.key=key??null;this.texture=texture;this.owner=owner;this.rendered++;
    return true;
  }
}
