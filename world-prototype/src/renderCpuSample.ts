// Wall time on the calling thread during one synchronous engine.render.
// A pass includes the engine's JS work between beginRenderPass and end.
export function sampleRenderCpu(device:GPUDevice, draw:()=>void, now=()=>performance.now()){
  const times={uploads:0,submit:0,pass:0,encoder:0,other:0};
  let writes=0,bytes=0,submits=0,passes=0,encoders=0,openEncoders=0,openPasses=0;
  let phase:keyof typeof times="other",mark=0;
  const restore:(()=>void)[]=[];
  function change(next:keyof typeof times){
    const t=now();times[phase]+=t-mark;mark=t;phase=next;
  }
  function current(){return openPasses?"pass":openEncoders?"encoder":"other";}
  function hook<T extends object,K extends keyof T>(owner:T,key:K,wrap:(original:T[K])=>T[K]){
    const descriptor=Object.getOwnPropertyDescriptor(owner,key);
    const replacement=wrap(owner[key]);
    Object.defineProperty(owner,key,{configurable:true,writable:true,value:replacement});
    restore.push(()=>{if(descriptor)Object.defineProperty(owner,key,descriptor);else Reflect.deleteProperty(owner,key);});
  }
  try{
    const queue=device.queue;
    hook(queue,"writeBuffer",original=>function(...args){
      const data=args[2],unit="BYTES_PER_ELEMENT" in data?Number(data.BYTES_PER_ELEMENT):1;
      bytes+=args[4]===undefined?data.byteLength-(args[3]??0)*unit:args[4]*unit;
      writes++;change("uploads");
      try{return original.apply(queue,args);}finally{change(current());}
    });
    hook(queue,"submit",original=>function(...args){
      submits++;change("submit");
      try{return original.apply(queue,args);}finally{change(current());}
    });
    hook(device,"createCommandEncoder",original=>function(...args){
      encoders++;openEncoders++;change("encoder");
      const encoder=original.apply(device,args);
      hook(encoder,"beginRenderPass",begin=>function(...params){
        passes++;openPasses++;change("pass");
        const pass=begin.apply(encoder,params);
        hook(pass,"end",end=>function(){
          try{return end.call(pass);}finally{openPasses--;change(current());}
        });
        return pass;
      });
      hook(encoder,"finish",finish=>function(...params){
        try{return finish.apply(encoder,params);}finally{openEncoders--;change(current());}
      });
      return encoder;
    });
    mark=now();
    draw();
    change("other");
  }finally{
    for(let i=restore.length-1;i>=0;i--)restore[i]();
  }
  return {...times,total:Object.values(times).reduce((sum,ms)=>sum+ms,0),writes,bytes,submits,passes,encoders};
}
