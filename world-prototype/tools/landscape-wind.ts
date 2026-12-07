import {windFront} from "./wind-field.ts";

// Each shader variant supplies its local vertex position. The displacement
// depends only on the plant root and the renderer clock, including at LOD seams.
function deformation(position:string,normalUpdate="",worldPosition=`inst.worldMatrix*vec4<f32>(${position},1.0)`,hasUV=true){
  const uv=position==="localPos"?"inUv":"input.uv";
  return `
    let pos0=${worldPosition};
    let root=inst.worldMatrix[3].xyz;
    let profile=material.advanced1.w;
    let blade=abs(profile-1.25)<.0001;
    ${windFront("select(root.xz,pos0.xz,blade)")}
    let height=max(0.0,pos0.y-root.y);
    var windSlope=vec2f(0.);
    var woodOffset=vec3f(0.);
    var woodRotation=vec3f(0.);
    var rise=height;
    var drop=0.;
    if(blade){
      rise=max(0.,${position}.y*inst.worldMatrix[1].y);
      let ripple=sin(dot(pos0.xz,vec2f(2.35,-1.63))-time*3.6);
      let bend=smoothstep(0.,.59,${position}.y);
      windSlope=material.advanced4.w*bend*(vec2f(.83,.55)*(.12+.77*pulse)+vec2f(-.55,.83)*(.13*ripple));
      let delta=pos0.xz-camera.position.xz;
      let radius=length(delta);
      let body=(1.-smoothstep(.22,1.05,radius))*(1.-smoothstep(2.1,2.65,abs(camera.position.y-pos0.y)));
      windSlope+=bend*body*.46*delta/max(radius,.03);
      let arc=inverseSqrt(1.+dot(windSlope,windSlope));
      drop=rise*(1.-arc);
      windSlope*=arc;
    }else if(profile>=2.){
      let tip=smoothstep(.02,.95,${position}.y);
      let branch=smoothstep(.035,.38,length(${position}.xz))*smoothstep(.015,.24,${position}.y);
      let detail=1.-smoothstep(30.,110.,distance(root,camera.position));
      let flexible=select(.55,1.30,profile>=1.5);
      let crown=tip*(.24+.76*pulse);
      var flutter=0.;
      if(detail>.0){
        let motion=dot(pos0.xz,vec2f(.87,-.49))+pos0.y*.37;
        flutter=detail*branch*flexible*(.27+.73*pulse)*sin(motion+time*3.3);
      }
      windSlope=material.advanced4.w*(vec2f(.83,.55)*(crown+.39*branch*pulse)
        +vec2f(-.55,.83)*(.18*flutter));
      drop=rise*dot(windSlope,windSlope)*.5;
      drop+=inst.worldMatrix[1].y*material.advanced4.w*.065*flutter;
    }else{
      ${treeMotion(position)}
    }
    worldPos4=vec4<f32>(pos0.x+rise*windSlope.x,pos0.y-drop,pos0.z+rise*windSlope.y,1.0);
    worldPos4+=vec4f(woodOffset,0.);
    ${hasUV?`if(abs(material.advanced1.w-1.25)<.0001 && ${uv}.x>=2.){
      let angle=(floor(${uv}.x)-2.)*.09817477;
      let across=(fract(${uv}.x)-.5)/.45;
      let gain=smoothstep(7.,28.,distance(pos0.xyz,camera.position));
      let width=.034*gain*across*(1.-smoothstep(.60,1.,${uv}.y));
      worldPos4+=inst.worldMatrix*vec4f(-sin(angle)*width,0.,cos(angle)*width,0.);
    }`:""}
    ${normalUpdate}
  `.replace(/\s+/g," ");
}

// The dominant gust frequency is 1.78 * 1.25 radians/s. Evaluate a damped
// oscillator's steady-state response to its fundamental, with no simulation
// history to reset when a tree changes LOD. The travelling phase decreases in time.
function treeMotion(position:string){
  return `
    let size=max(.1,inst.worldMatrix[1].y);
    let h=clamp(${position}.y,0.,1.);
    let palm=profile==1.625;
    let willow=profile==1.5;
    let crownHeight=select(.78,.79,palm);
    let stemFraction=clamp(h/crownHeight,0.,1.);
    let lean=select(select(0.,.045,willow),.097,palm);
    let axisX=inst.worldMatrix[0].xyz*lean;
    let localAxis=axisX*stemFraction*stemFraction;
    let lateral=pos0.xz-root.xz-localAxis.xz;
    let reach=length(lateral)/size;
    let limb=smoothstep(.025,.26,reach)*smoothstep(.015,.19,h);
    let willowScaffold=max(h,.71-.32*reach);
    let attached=mix(h,select(willowScaffold,crownHeight,palm),limb*select(0.,1.,palm||willow));
    let seed=fract(dot(root.xz,vec2f(.06711,.00584)));
    let frequencyRatio=clamp((.64+.046*size)*(.90+.18*seed)*select(1.,.78,profile==.75),.58,1.80);
    let elastic=1.-frequencyRatio*frequencyRatio;
    let damping=1.55*frequencyRatio;
    let stemWave=(elastic*sin(front)+damping*cos(front))/(elastic*elastic+damping*damping);
    let group=.70+.30*sin(dot(root.xz,vec2f(.016,.009))-time*.23);
    let load=material.advanced4.w;
    let axis=vec3f(.55,0.,-.83);
    let stemAngle=load*group*attached*(.18+.37*stemWave);
    let stemPivot=root+vec3f(0.,size*attached*.5,0.);
    let stemArm=pos0.xyz-stemPivot;
    let stemTurn=axis*stemAngle;
    let stemShift=cross(stemTurn,stemArm);
    woodOffset=stemShift+.5*cross(stemTurn,stemShift);
    woodRotation=stemTurn;
    let detail=1.-smoothstep(3.,12.,distance(root,camera.position)/size);
    if(detail*limb>.0001){
      let radial=lateral/max(length(lateral),.04*size);
      let facing=dot(radial,vec2f(.83,.55));
      let side=dot(radial,vec2f(-.55,.83));
      let hingeHeight=select(max(.035,attached-.46*reach),attached,palm||willow);
      let hinge=root+vec3f(localAxis.x,hingeHeight*size,localAxis.z);
      let arm=vec3f(pos0.x,select(pos0.y,max(pos0.y,hinge.y),willow),pos0.z)-hinge;
      let phase=.55*side+.36*attached+.28*seed;
      let following=sin(front+.55+phase);
      let tremor=sin(time*(2.2+.28*seed)+phase*4.+dot(root.xz,vec2f(.24,.16)));
      let response=group*(.25+.65*following)+.14*tremor*(.25+.75*pulse);
      let strength=load*limb*detail*select(.63,1.22,palm||willow);
      let boughTurn=axis*(strength*response);
      let turn=cross(boughTurn,arm);
      woodOffset+=turn+.5*cross(boughTurn,turn);
      woodRotation+=boughTurn;
      if(willow){
        let hanging=max(0.,hingeHeight-h);
        let tipTurn=-axis*load*detail*limb*smoothstep(.012,.15,hanging)*
          (.48+.69*sin(front+1.15+phase)+.17*tremor);
        let tipArm=vec3f(0.,-hanging*size,0.);
        let swing=cross(tipTurn,tipArm);
        woodOffset+=swing+.5*cross(tipTurn,swing);
        woodRotation+=tipTurn;
      }
    }`;
}

const tiltedNormal="normalize(vec3<f32>(normalBefore.x,normalBefore.y-dot(normalBefore.xz,windSlope),normalBefore.z)+cross(woodRotation,normalBefore))";

export function landscapeWind(source:string) {
  const branch=/if\(animMode>1\.5\)\{let speedScale=max\(0\.01,material\.advanced1\.w\);[^{}]+\}(?=else if\(animMode>0\.5\))/g;
  let count=0;
  let code=source.replace(branch,(original,offset:number)=>{
    count++;
    const pos=original.includes("rotateEulerXYZ(localPos")?"localPos":"input.position";
    const normal=pos==="localPos"?"localNrm":"input.normal";
    const tilt=original.includes("out.normal=")?
      `let normalBefore=normalize((inst.worldMatrix*vec4<f32>(${normal},0.0)).xyz);out.normal=${tiltedNormal};`:"";
    const vertex=source.slice(source.lastIndexOf("@vertex",offset),offset);
    // The conservative depth-only pass binds positions alone.
    const hasUV=!vertex.includes("->@builtin(position)");
    return "if(animMode>1.5){"+deformation(pos,tilt,undefined,hasUV)+"}";
  });
  if(!count)throw Error("ForgeNG vegetation shader layout changed");

  // Thin green leaves pass a little sunlight towards the viewer. Reuse the
  // shadowed solar radiance from this light iteration in the instanced pass.
  const direct="directLighting+=cookTorranceBRDF(N_lit,V,L,baseColor,finalMetallic,anisoRoughness,baseF0,transmission)*radiance;";
  code=code.replaceAll(direct,direct+`
    if(material.advanced1.z>1.5 && alphaMaskedOpaque && light.direction.w<.5){
      let green=smoothstep(-.055,.08,(baseColor.g-baseColor.r)/max(.06,baseColor.g));
      let through=smoothstep(.12,.97,dot(-V,L));
      directLighting+=radiance*baseColor*vec3f(.92,1.,.57)*green*through*
        (.065+.15*(1.-abs(dot(N_lit,L))));
    }`.replace(/\s+/g," "));
  const floor="let foliageLightFloor=select(0.0,0.18,alphaMaskedOpaque);";
  code=code.replaceAll(floor,"let foliageLightFloor=select(0.,select(.18,.12*clamp(getIblIntensity(),.035,1.5),material.advanced1.z>1.5),alphaMaskedOpaque);");

  // The renderer already binds its live camera buffer as binding 0 for every
  // shadow layer. Cutout casters also bind their material, unlike opaque ones.
  // Reuse those bindings at the existing shadow cadence.
  const maskedVertex="@vertex fn vs_shadow_masked(";
  if(code.includes(maskedVertex)){
    const camera=source.match(/struct Camera\{[^}]+\};@group\(0\)@binding\(0\)var<uniform>camera:Camera;/)?.[0];
    const region=/@vertex fn vs_shadow_masked\([^}]+?let worldNormal=normalize\(normalMatrix\*input.normal\);let worldPos4=inst.worldMatrix\*vec4<f32>\(input.position,1\.0\);/;
    if(!camera || !region.test(code))throw Error("ForgeNG masked shadow layout changed");
    code=code.replace(region,pass=>camera+pass.replace("let worldNormal=","var worldNormal=").replace("let worldPos4=","var worldPos4=")+
      "if(material.advanced1.z>1.5 && distance(inst.worldMatrix[3].xyz,camera.position)<60.){"+deformation("input.position","let normalBefore=worldNormal;worldNormal="+tiltedNormal+";","worldPos4")+"}");
  }
  return {code,map:null};
}

