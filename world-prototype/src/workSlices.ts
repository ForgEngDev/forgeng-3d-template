/** Drain the same deterministic job at bake time or in frame-sized pieces during play. */
export function finishWork<T>(job:Generator<void,T>){
  let step=job.next();
  while(!step.done)step=job.next();
  return step.value;
}

export async function streamWork<T>(job:Generator<void,T>,pause:()=>Promise<void>){
  let step=job.next();
  while(!step.done){await pause();step=job.next();}
  return step.value;
}
