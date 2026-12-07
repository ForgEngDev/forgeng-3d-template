import {treeRoughness} from "../src/treeMaterials.ts";

const is=(role:keyof typeof treeRoughness)=>`abs(material.params.y-${treeRoughness[role]})<.00001`;

const finish=`
  let firNeedles=${is("fir-needles")};
  let proceduralLeaf=abs(material.params.y-.56)<.0001 && abs(inst.alphaCutoff-.42)<.0001;
  let woodlandLeaf=${is("canopy")} || ${is("crown")} || firNeedles || proceduralLeaf;
  let botanicalTree=${is("botanical")};
  let woodlandBark=${is("bark")} || ${is("hornbeam-bark")};
  var woodySurface=0.;
  var leafTransmission=0.;
  var barkRelief=vec3f(0.);
  var crownOutward=vec3f(0.,1.,0.);
  var crownShade=0.;
  var crownAmbient=1.;
  // Evaluate derivatives before the material-dependent branch.
  let footprint=max(length(dpdx(in.worldPos)),length(dpdy(in.worldPos)));
  if(woodlandLeaf || botanicalTree || woodlandBark){
    // Botanical tiles 16-21 contain the six trunks. Tiles 32 and up are crown portraits.
    let atlasTile=floor(in.uv.x*8.)+8.*floor(in.uv.y*8.);
    let barkTile=atlasTile>=16. && atlasTile<22.;
    let portrait=${is("crown")} || (botanicalTree && atlasTile>=32.);
    woodySurface=select(0.,1.,woodlandBark || (botanicalTree && barkTile));
    let root=inst.worldMatrix[3].xyz;
    let offset=in.worldPos-root;
    let local=offset/max(length(inst.worldMatrix[1].xyz),.12);
    let phase=dot(root.xz,vec2f(.097,.131));
    if(woodySurface<.5){
      let outer=smoothstep(.04,.40,length(local.xz));
      let top=smoothstep(.27,.98,local.y);
      let variation=sin(dot(local,vec3f(8.7,7.3,-9.6))+phase)*
        sin(dot(local,vec3f(13.9,-6.8,11.1))-.72*phase);
      let exposure=clamp(.17+.55*top+.30*outer+.20*variation,0.,1.);
      let canopyColor=mix(vec3f(.68,.77,.82),vec3f(1.22,1.13,1.02),exposure);
      baseColor*=mix(canopyColor,vec3f(1.),select(0.,.28,portrait));
      crownOutward=normalize(vec3f(local.x, .24+(local.y-.57)*.74, local.z)+vec3f(.0001));
      crownShade=select(.16,.42,portrait)*smoothstep(.0,.13,length(local.xz));
      if(firNeedles){baseColor*=mix(vec3f(1.12,1.18,1.33),vec3f(1.),smoothstep(-.34,.10,V.y));}
      if(botanicalTree && atlasTile<2.){baseColor*=mix(vec3f(1.16,1.20,1.28),vec3f(1.),smoothstep(-.34,.10,V.y));}
      // Crown cards include the trunk in their silhouette. Suppress scattering in brown and dark pixels.
      let greenLeaf=smoothstep(-.012,.045,albedoTexColor.g-.91*albedoTexColor.r)*
        smoothstep(.034,.12,albedoTexColor.g);
      leafTransmission=(.48+.52*exposure)*select(1.,.72*greenLeaf,portrait);
    }
    if(woodySurface>.5 && distToCamera<42.){
      let across=normalize(vec3f(N_geom.z+.00001,0.,-N_geom.x));
      let u=dot(offset,across);
      let y=offset.y;
      let palm=botanicalTree && atlasTile==16.;
      // Long irregular fissures or the transverse scars left by palm fronds.
      let grain=select(77.*u+1.6*sin(.93*y+phase)+.68*sin(28.*u+1.9*y),
        36.*y+1.5*sin(5.2*u+phase)+.6*sin(14.8*u-.28*y),palm);
      let relief=(1.-smoothstep(.017,.068,footprint))*(1.-smoothstep(15.,42.,distToCamera));
      let ridge=sin(grain);
      let fissure=smoothstep(.42,.94,ridge);
      let weather=sin(7.5*u-1.6*y+phase)*sin(2.6*y+phase*.47);
      baseColor*=1.+relief*(.13*weather+.06*ridge-.23*fissure);
      let fibre=select(across,vec3f(0.,1.,0.),palm);
      barkRelief=fibre*relief*(.34+.24*fissure)*cos(grain);
    }
  }
`;

const transport=`
  if(leafLit){
    let back=max(-dot(N_lit,L),0.);
    let towardsLight=max(dot(-V,L),0.);
    let through=back*(.20+.26*towardsLight*towardsLight);
    let wrap=.12*(1.-abs(dot(N_lit,L)));
    let tint=select(vec3f(1.08,1.08,1.02),vec3f(1.35,1.08,.54),leafSun);
    directLighting+=baseColor*tint*radiance*leafTransmission*(through+wrap);
  }
`;

/** Scatter sunlight through cutout foliage while sharing the main sun shadow sample. */
export function treeLighting(source:string){
  // Trees v1 assigns these cutoff/roughness pairs to foliage and blossoms.
  const treeCutout="((abs(inst.alphaCutoff-.42)<.0001 && abs(material.params.y-.56)<.0001) || (abs(inst.alphaCutoff-.38)<.0001 && abs(material.params.y-.48)<.0001))";
  const jitter="if(inst.alphaCutoff>0.001){let wpn=";
  if(!source.includes(jitter))throw Error("ForgeNG foliage depth offset changed");
  // The leaf mesh already separates its front and back faces. Offsetting their
  // depth by the packed instance slot can reverse their order when slots move.
  source=source.replace(jitter,"if(inst.alphaCutoff>0.001 && !"+treeCutout+"){let wpn=");
  let stages=0;
  const shader=source.replace(/var baseColor=albedoTexColor\.rgb\*material\.albedo\.rgb\*inst\.color\.rgb[^;]*;[^]*?var finalColor=directLighting\+ambient\+emissiveColor;/g,(body)=>{
    const color=body.indexOf(";");
    const normal="let N_lit=normalize(mix(N,vec3<f32>(0.0,1.0,0.0),litFlatten));";
    const roughness="finalRoughness=clamp(material.params.y*mrSample.g,0.03,1.0);";
    const affects="if(!lightAffectsSurface(light,in.worldPos,N_geom,L,lightDistance)){continue;}";
    const radiance="getLightRadianceWithDerivatives(i,light,in.worldPos,N_geom,recvShadows";
    const coat="directLighting+=clearcoatSpecular(N_lit,V,L,clearcoatRoughness)*radiance*(clearcoat*0.25);";
    const ambientSum="var finalColor=directLighting+ambient+emissiveColor;";
    const sample="var alpha=albedoTexColor.a*material.albedo.a$$VERTEX_COLOR_ALPHA$$;";
    const cutout="if(effectiveAlphaCutoff>0.0){if(alpha<effectiveAlphaCutoff){discard;}alpha=1.0;}";
    const shadowFacing=body.includes("let backfaceShadowMul=select(0.65,1.0,front_facing);")
      ?"let backfaceShadowMul=select(0.65,1.0,front_facing);"
      :"let backfaceShadowMul=1.0;";
    for(const anchor of [normal,roughness,affects,radiance,coat,sample,cutout,shadowFacing])
      if(!body.includes(anchor))throw Error("ForgeNG tree material anchor missing: "+anchor);
    stages++;
    return (body.slice(0,color+1)+finish.replace(/\/\/[^\n]*/g,"")+body.slice(color+1))
      // Retain the single-sample silhouette; the opaque MSAA pipeline uses
      // the surviving edge's alpha for sample coverage instead of a hard step.
      .replace(sample,()=>sample+"let leafEdgeWidth=max(fwidth(albedoTexColor.a),1./255.);")
      .replace(cutout,"if(effectiveAlphaCutoff>0.0){if(alpha<effectiveAlphaCutoff){discard;}alpha=select(1.,clamp(.5+(alpha-effectiveAlphaCutoff)/leafEdgeWidth,.5,1.),"+treeCutout+");}")
      .replace(roughness,"finalRoughness=mix(clamp(material.params.y*mrSample.g,0.03,1.0),.88,woodySurface);")
      .replace(normal,"let N_lit=normalize(mix(N,vec3<f32>(0.0,1.0,0.0),litFlatten)+barkRelief);")
      .replace(affects,`
        let leafLit=leafTransmission>.001 && light.params.x>0.;
        let leafSun=leafLit && light.direction.w<.5;
        if(crownShade>0. && light.direction.w<.5){
          let crownFacing=smoothstep(-.46,.65,dot(crownOutward,L));
          crownAmbient=min(crownAmbient,1.-crownShade*(1.-crownFacing));
        }
        let leafInRange=light.direction.w<.5 || (lightDistance>.0001 && lightDistance<max(light.params.y,.0001) && (light.direction.w<=1.5 || dot(normalize(light.direction.xyz),-L)>light.params.w));
        if(!(leafLit && leafInRange) && !lightAffectsSurface(light,in.worldPos,N_geom,L,lightDistance)){continue;}
        var receivingNormal=N_geom;
        if(leafLit){
          receivingNormal=normalize(N_geom*select(-1.,1.,dot(N_geom,L)>=0.)+L*.16);
        }
      `)
      .replace(radiance,radiance.replace("N_geom","receivingNormal"))
      .replace(shadowFacing,"let backfaceShadowMul=select("+ (shadowFacing.includes("front_facing")?"select(0.65,1.0,front_facing)":"1.0") +",.72,firNeedles);")
      .replace(coat,coat+transport)
      .replace(ambientSum,"var finalColor=(directLighting+ambient)*crownAmbient+emissiveColor;")
      .replace(/[\r\n]+/g," ");
  });
  if(stages!==2)throw Error("Expected both ForgeNG instanced tree fragment stages, found "+stages);
  return shader;
}
