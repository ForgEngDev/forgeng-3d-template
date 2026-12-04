import {roadBeamTag} from "../src/headlampOcclusion.ts";

const visibility=`
fn roadHeadlampVisibility(light:LightUniforms,p:vec3f)->f32{
 let data=light.viewProjection;
 if(data[3].w!=${roadBeamTag}.0){return 1.0;}
 let rel=p-light.position.xyz;
 let height=dot(rel,data[0].xyz)+data[0].w;
 let forward=normalize(light.direction.xz);
 let ahead=dot(rel.xz,forward);
 if(ahead<=0.01){return 0.0;}
 let lateral=dot(rel.xz,vec2f(-forward.y,forward.x))/ahead;
 let ray=clamp(4.0+4.0*lateral/data[3].y,0.0,8.0);
 let a=i32(floor(ray))+4;
 let b=min(a+1,12);
 let inverseLimit=mix(1.0/max(0.03,data[a/4][a%4]),1.0/max(0.03,data[b/4][b%4]),fract(ray));
 let limit=1.0/inverseLimit;
 let aboveRoad=smoothstep(-0.45,-0.14,height);
 let belowRoof=1.0-smoothstep(0.95,1.65,height);
 return aboveRoad*belowRoof*(1.0-smoothstep(limit+0.07,limit+0.55,ahead));
}
`.replace(/\s+/g," ");

export function roadHeadlampLightData(source:string):string {
 const setter="setRoomBounceData(e){";
 const payload="this.roomBounceData??this.lightMatrix";
 if([setter,payload].some(anchor=>source.split(anchor).length!==2))
  throw new Error("ForgeNG road headlamp light data anchors changed");
 return source.replace(setter,`setRoadBeamProfile(data){if(!(data instanceof Float32Array)||data.length!==16||data[15]!==${roadBeamTag})throw new Error("Invalid road beam profile");this.roadBeamData=data;return this}`+setter)
  .replace(payload,"this.roomBounceData??this.roadBeamData??this.lightMatrix");
}

export function roadHeadlampShader(source:string):string {
 const functions="fn lightAffectsSurface(";
 const radiance="*attenuation*rangeFade*emitterGate*shadow";
 if(source.split(functions).length!==2||source.split(radiance).length!==3)
  throw new Error("ForgeNG road headlamp shader anchors changed");
 return source.replace(functions,visibility+functions)
  .replaceAll(radiance,"*attenuation*rangeFade*emitterGate*shadow*roadHeadlampVisibility(light,worldPos)");
}
