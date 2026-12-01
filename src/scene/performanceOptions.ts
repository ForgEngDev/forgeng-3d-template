/** Diagnostic A/B switch; defaults to optimized rendering. */
export const optimizeRendering=typeof location==='undefined'||new URLSearchParams(location.search).get('optimizations')!=='0';
