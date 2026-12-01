import type {V3} from "./contracts.ts";
import type {TownModel,TownPart} from "./townArchitecture.ts";

/** Downhill glazing, deep eaves and recessed stone cores share the same silhouette at all LODs. */
export function coastalVillas():TownModel[]{
  const schemes=[
    {width:25,stone:"#c6b8a1",plaster:"#e4ded0",metal:"#222c2c",wing:-1,cantilever:3.6},
    {width:28,stone:"#82756a",plaster:"#c7bbaa",metal:"#342c28",wing:1,cantilever:2.6},
    {width:24,stone:"#b0a494",plaster:"#e2dacf",metal:"#343a39",wing:1,cantilever:4.4},
  ];
  return schemes.map(({width,stone,plaster,metal,wing,cantilever})=>{
    const shell:TownPart[]=[],detail:TownPart[]=[];
    const depth=16,front=depth/2;
    function solid(id:string,center:V3,size:V3,tint:string,kind:TownPart["kind"]="wall",finish?:string){
      shell.push({id,center,size,tint,kind,finish,variant:0});
    }
    function fine(id:string,center:V3,size:V3,tint:string,kind:TownPart["kind"]="frame"){
      detail.push({id,center,size,tint,kind,variant:0});
    }
    solid("concrete-socle",[0,-.44,0],[width+.35,.94,depth+.2],stone,"foundation");
    solid("front-terrace",[0,.1,front+3.8],[width,.4,8.1],plaster,"floor");
    solid("main-roof",[0,3.54,1],[width+1.7,.52,depth+2.6],plaster,"roofing");
    solid("rear-wall",[0,1.7,-front+.17],[width,3.28,.34],stone);
    solid("stone-core",[wing*(width/2-3.8),1.7,-1],[7.6,3.28,depth-2],stone);
    solid("end-wall",[-wing*(width/2-.19),1.7,-.45],[.38,3.28,depth-.9],plaster);
    solid("interior-floor",[0,-.13,0],[width,.4,depth],stone,"floor");
    const upperWidth=width*.71,upperX=-wing*(width-upperWidth)*.23,upperZ=-1.8;
    solid("upper-rear",[upperX,5.1,upperZ-4.8],[upperWidth,3.08,.36],stone);
    for(const side of [-1,1])solid("upper-side-"+side,[upperX+side*(upperWidth/2-.17),5.1,upperZ],
      [.34,3.05,9.6],plaster);
    solid("cantilevered-roof",[upperX,6.79,upperZ+cantilever*.5],[upperWidth+1.55,.44,10.8+cantilever],plaster,"roofing");
    solid("upper-balcony",[upperX,3.59,upperZ+6.45],[upperWidth+1,.28,3.3],plaster,"floor");
    function glazing(id:string,mid:number,y:number,z:number,span:number,height:number){
      solid(id,[mid,y,z],[span,height,.11],"#637f89","wall","villa-glazing");
      const panes=Math.round(span/2.35);
      for(let k=0;k<=panes;k++)fine(id+"-mullion-"+k,[mid+span*(k/panes-.5),y,z+.072],[.072,height,.042],metal);
      fine(id+"-sill",[mid,y-height/2,z+.07],[span,.08,.13],metal);
    }
    glazing("living-glass",-wing*2.0,1.77,front-.04,width-4.4,3.11);
    glazing("suite-glass",upperX,5.1,upperZ+4.82,upperWidth-.2,2.87);
    solid("garage-door",[wing*4.45,1.28,-front-.035],[5.7,2.44,.065],metal,"frame");
    solid("entry-door",[0,1.34,-front-.041],[1.48,2.57,.072],"#65442d","frame");
    for(let k=0;k<12;k++)fine("garage-slat-"+k,[wing*4.45,.17+k*.202,-front-.078],[5.58,.026,.027],"#716960");
    function parapet(id:string,x:number,y:number,z:number,length:number){
      solid(id,[x,y+.91,z],[length,.07,.10],metal,"railing");
      for(let i=0;i<=Math.ceil(length/2.4);i++){
        const count=Math.ceil(length/2.4);
        fine(id+"-post-"+i,[x+length*(i/count-.5),y+.45,z],[.052,.9,.052],metal,"railing");
      }
    }
    parapet("balcony",upperX,3.77,upperZ+8.06,upperWidth+.94);
    const rail=(width-2.6)/2;
    for(const side of [-1,1])parapet("deck-"+side,side*(rail/2+1.25),.29,front+7.77,rail);
    // The raised stone coping frames an inset pool, with blue water above the dark basin.
    const px=wing*(width*.268),pz=front+4.5;
    solid("pool-basin",[px,.31,pz],[11.1,.21,4.8],"#406f78","floor");
    solid("pool-water",[px,.423,pz],[10.46,.022,4.12],"#2e8798","floor","glass");
    for(const side of [-1,1]){
      solid("pool-long-"+side,[px,.48,pz+2.27*side],[11.1,.18,.42],plaster,"paving");
      solid("pool-short-"+side,[px+5.34*side,.48,pz],[.42,.18,4.17],plaster,"paving");
    }
    for(const x of [-width/2+1.4,width/2-1.4]){
      solid("planter-"+x,[x,.51,front+1.8],[1.42,.56,2.35],stone,"paving");
      fine("shrub-"+x,[x,1.03,front+1.8],[1.27,.72,2.18],"#536747","paving");
    }
    return {family:"house",facade:"",floors:2,width,depth,entry:[0,-front-.09],entryHeight:0,exit:[0,-1],
      near:[...shell,...detail],far:[...shell,...detail.filter(p=>!p.id.includes("mullion")&&!p.id.includes("garage-slat"))],
      skyline:shell,skins:[]};
  });
}
