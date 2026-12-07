import {readFileSync} from "node:fs";
import {vehicleFinishUv,vehicleRoughness} from "../src/vehicleMaterials.ts";
import {skylineOptics} from "./skyline-optics.ts";
import {cabCoatWGSL} from "../src/quayCab.ts";
const helpers=readFileSync(new URL("./facade-optics.wgsl",import.meta.url),"utf8").replace(/^\uFEFF/,"").replace(/\/\/[^\n]*/g,"").replace(/\s+/g," ");

/** The engine ships several fragment layouts, only instanced elevations carry
 * a building transform. Insert the functions in the corresponding WGSL module. */
export function facadeReflections(code:string,expectedInstanced?:number){
  const stages=[...code.matchAll(/var finalColor=(?:directLighting\+ambient|\(directLighting\+ambient\)\*crownAmbient)\+emissiveColor;/g)];
  if(!stages.length)throw Error("Missing ForgeNG facade fragment stage");
  let instancedStages=0;
  for(const {0:anchor,index} of stages.reverse()){
    const start=code.lastIndexOf("@fragment fn fs_main(",index);
    if(start<0)throw Error("Missing ForgeNG fragment entry");
    const body=code.slice(start,index),instanced=body.includes("let inst=entityBuffer[in.instanceIndex]");
    // Entrance glass uses the standard mesh alpha path and the same reflections.
    if(!instanced && !(body.includes("alphaMaskedOpaque") && body.includes("model.surfaceGridEnable")))continue;
    if(instanced)instancedStages++;
    const owner=instanced?"inst.worldMatrix[3].xyz":"model.matrix[3].xyz";
    const vehicle=instanced?`
      if(vehicleMaterial && material.params.x>.99 && textureDimensions(emissiveTexture).x>=1024u){
        let paneN=normalize(in.normal)*select(-1.,1.,dot(V,in.normal)>=0.);
        let ray=reflect(-V,paneN);
        let foot=max(length(dpdx(in.worldPos)),length(dpdy(in.worldPos)));
        let spread=min(.15,max(length(dpdx(ray)),length(dpdy(ray))));
        if(abs(in.uv.x-${vehicleFinishUv("glass")})<.001){
          let upward=normalize(vec3f(ray.x,abs(ray.y)+.06,ray.z));
          var glow=citySky(upward,1.85)*mix(vec3f(.42,.48,.52),vec3f(1.),smoothstep(-.35,.12,ray.y));
          if(distToCamera<95. && foot<1.){
            let probe=cityLight(ray,in.worldPos+paneN*.08,vec2f(1e6),foot,spread,false);
            glow=mix(glow,probe,.72*(1.-smoothstep(55.,95.,distToCamera)));
          }
          let faceOn=clamp(dot(V,paneN),0.,1.);
          let reflectance=mix(.38,.92,pow(1.-faceOn,3.));
          let brightness=clamp(getIblIntensity()*1.45,.08,1.15);
          let glassTint=vec3f(.74,.89,1.);
          finalColor=directLighting+mix(ambient,glow*glassTint*brightness,reflectance)+emissiveColor;
        }
      }
    `.replace(/\s+/g," "):"";
    const shaded=instanced?body.replace(/let emissiveColor=([^;]+);/,(_,sample)=>`
      let vehicleMaterial=abs(material.params.y-${vehicleRoughness})<.00001;
      var emissiveColor=vec3f(0.);
      if(vehicleMaterial && textureDimensions(emissiveTexture).x>=1024u){
        if(abs(in.uv.x-${vehicleFinishUv("headlamp")})<.001){emissiveColor=vec3f(1.,.871,.686)*material.params.z;}
        else if(abs(in.uv.x-${vehicleFinishUv("tailLamp")})<.001){emissiveColor=vec3f(.698,.051,.027)*material.params.z;}
      }else{
        emissiveColor=${sample};
      }
    `.replace(/\s+/g," ")):body;
    // Windows shade the reflected scene and the interior together at every LOD.
    // Transparent glazing (0.121 entry doors, 0.1215 active-interior windows) stays
    // crystal-clear when looking out from inside a room, with subtle realistic glass glint.
    const layers=`
      if(abs(material.params.x-.1215)<.0002){
        let insideView=dot(V,Nglass)<0.;
        let clearReflect=select(mix(.15,.62,grazing),mix(.05,.22,grazing),insideView);
        alpha=select(mix(.20,.68,grazing),mix(.08,.28,grazing),insideView);
        finalColor=(reflection*clearReflect+vec3f(.04,.06,.07)*light*alpha)/max(alpha,.001);
      }else if(abs(material.params.x-.121)<.0002){
        let insideView=dot(V,Nglass)<0.;
        if(insideView){
          let clearReflect=mix(.06,.24,grazing);
          alpha=mix(.09,.30,grazing);
          finalColor=(reflection*clearReflect+vec3f(.04,.06,.07)*light*alpha)/max(alpha,.001);
        }else{
          let reflectance=mix(windowReflection,.84,grazing);
          let transmitted=(1.-reflectance)*(.80+.06*coating);
          var fabric=vec4f(0.);
          if(in.uv.x>=0.){fabric=cityInterior(fract(in.uv),eye,dxUv,dyUv);}
          alpha=1.-transmitted*(1.-fabric.a);
          alpha+=min(1.-alpha,dot(lamplight,vec3f(.21,.72,.07))*.38);
          finalColor=(reflection*reflectance+fabric.rgb*light*transmitted*fabric.a+lamplight*transmitted*(.53+.54*sqrt(fabric.rgb)))/alpha;
        }
      }else{
        var backing=finalColor*.6;
        var frontal=.20+.055*coating;
        var hardware=0.;
        if(abs(material.params.x-.122)<.0001){
          let tile=floor(fract(in.uv)*4.);
          let opening=(fract(in.uv*4.)-.0625)/.875;
          backing=cityInterior(fract(in.uv),eye,dxUv,dyUv).rgb*light;
          backing*=.78+.065*coating;
          frontal=windowReflection;
          alpha=1.;
          hardware=select(0.,cityStrip(opening.x-.48,fwidth(in.uv.x)*4./.875,.04),tile.y>=2.);
        }else if(curtain || in.uv.y>=0.){
          backing=cityRoom(metres.x/5.2,level,metres.y,eye,coating,footprint)*light;
        }
        backing+=lamplight*(.43+2.1*sqrt(max(backing/max(light,.025),vec3f(0.))));
        let reflected=frontal+(.88-frontal)*grazing;
        let pane=mix(backing,reflection,reflected);
        let profile=mix(vec3f(.145,.157,.152)*light,reflection,.12+.12*grazing);
        finalColor=mix(finalColor,mix(pane,profile,hardware),coverage);
      }
    `;
    const optics=`
      if(abs(material.params.y-.17317)<.00001 && material.params.x>=.11999 && material.params.x<=.12701){
        let curtain=material.params.x>.125;
        let host=${owner};
        let Nglass=normalize(in.normal);
        let frame=normalize(vec3f(Nglass.z,0.,-Nglass.x)+vec3f(.000001,0.,0.));
        let metres=vec2f(dot(in.worldPos-host,frame),in.worldPos.y-host.y);
        let eye=vec3f(dot(V,frame),V.y,clamp(abs(dot(V,Nglass)),0.,1.));
        let phase=metres/vec2f(1.75,3.7);
        let footprint=max(length(dpdx(in.worldPos)),length(dpdy(in.worldPos)));
        let bend=sin(6.2831853*phase+.15*sin(metres.yx*.047))*.004*(1.-smoothstep(.45,2.2,footprint));
        let paneN=normalize(Nglass+frame*bend.x+vec3f(0.,bend.y,0.));
        let ray=reflect(-V,paneN);
        let spread=min(.15,max(length(dpdx(ray)),length(dpdy(ray))));
        let probe=cityLight(ray,in.worldPos+select(-Nglass,Nglass,dot(V,Nglass)>=0.)*.10,host.xz,footprint,spread,
          distToCamera<95. && footprint<.85 && textureDimensions(emissiveTexture).y>1024u);
        var coverage=1.;
        let landmark=material.params.x>.1265;
        if(curtain){
          let width=fwidth(in.uv);
          coverage=(1.-cityStrip(in.uv.x,width.x,select(.054/1.7,.06/1.8,landmark)))*
            (1.-cityStrip(in.uv.y,width.y,select(.16,.84/4.,landmark)));
        }
        let grazing=pow(1.-eye.z,5.);
        let light=clamp(getIblIntensity(),.025,1.5);
        let coating=fract(dot(round(host.xz),vec2f(.0383,.0217)));
        let windowReflection=.18+.045*coating+.11*smoothstep(.02,.57,ray.y);
        let dxUv=dpdx(in.uv);let dyUv=dpdy(in.uv);
        let transmissionTint=mix(vec3f(.75,.88,.91),vec3f(.93,.94,.88),coating);
        let reflection=probe*transmissionTint*light;
        let level=select(clamp(in.uv.y,0.,1.),fract(select(in.uv.y,-in.uv.y,landmark)),curtain);
        let ordinary=material.params.x>.1205 && material.params.x<.1225 && in.uv.x>=0.;
        let villa=abs(material.params.x-.124)<.0001;
        let occupiedGlass=ordinary||curtain||villa||(material.params.x<.1205 && in.uv.y>=0.)||in.uv.x< -1.5;
        let night=1.-smoothstep(.087,.48,light);
        var lamplight=vec3f(0.);
        if(night>0. && occupiedGlass && abs(Nglass.y)<.1){
          let room=cityOccupied(host,metres,in.uv,ordinary,villa,landmark||in.uv.x< -2.5,level,footprint);
          let height=select(level,1.-fract(in.uv.y*4.),ordinary);
          lamplight=room*night*(.63+.37*height);
        }
        ${layers}
      }
    `.replace(/\s+/g," ");
    code=code.slice(0,start)+helpers+shaded+anchor+vehicle+optics+(instanced?cabCoatWGSL+skylineOptics:"")+code.slice(index+anchor.length);
  }
  if(expectedInstanced!==undefined&&instancedStages!==expectedInstanced)
    throw Error(`Missing ForgeNG instanced facade stages: ${instancedStages}/${expectedInstanced}`);
  return code;
}
