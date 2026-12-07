import type {Vec3} from "./buildingData.ts";

type PierBox=(id:string,u:number,h:number,v:number,size:Vec3,tint:string,shear?:number)=>void;

export function ferryShelter(box:PierBox,shelter:number,u:number,slope=0){
  box("shelter-roof",u,3.45,2.1,[shelter,.27,4.15],"#286873",slope);
  for(const o of [-1,1])for(const v of [.55,3.67])box("column",u+o*(shelter/2-.35),1.66,v,[.16,3.32,.16],"#d1cec0");
  box("bench",u,.46,3.18,[shelter*.7,.19,.56],"#966c4a");
  box("bench-back",u,.76,3.40,[shelter*.7,.6,.11],"#966c4a");
}

export function marketStall(box:PierBox,at:number,side:number,accent:string){
  for(const offset of [-1.57,1.57])for(const v of [8.85,11.75])box("stall-post",at+offset,1.32,v*side,[.09,2.64,.09],"#795d40");
  for(let strip=0;strip<7;strip++){
    const center=at+(strip-3)*.54,color=strip%2===0?accent:"#e8dbc2";
    box("awning",center,2.70,side*10.26,[.54,.12,3.55],color);
    box("awning-valance",center,2.54,side*8.51,[.54,.26,.07],color);
  }
  box("stall-counter",at,.49,side*9.15,[3.10,.98,.76],"#876443");
  for(let crate=-1;crate<=1;crate++){
    box("crate",at+crate*.88,1.08,side*9.15,[.78,.20,.57],"#ae865a");
    box("produce",at+crate*.88,1.19,side*9.15,[.65,.09,.45],["#a4aa52","#b15e42","#bb9851"][crate+1]);
  }
}
