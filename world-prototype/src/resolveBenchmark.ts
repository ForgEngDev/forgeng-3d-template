// Both arms retain the multisampled attachment. The transparent pass always
// resolves it into the final color texture, even when it has no geometry.
export const resolveBenchmark={mode:"off",savedTriangles:0,drawDelta:0,omitted:0};
export const finalStoreBenchmark={mode:"off",savedTriangles:0,drawDelta:0,omitted:0};
export const joinedPassBenchmark={mode:"off",savedTriangles:0,drawDelta:0,joined:0};

// Only called when a separate resolve target receives the final scene color.
export function finalColorStore():GPUStoreOp{
  if(finalStoreBenchmark.mode!=="all")return "store";
  finalStoreBenchmark.omitted++;
  return "discard";
}

export function omitFirstResolve(){
  if(resolveBenchmark.mode!=="all")return false;
  resolveBenchmark.omitted++;
  return true;
}
