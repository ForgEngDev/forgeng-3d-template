struct SurfaceBlend {
    a:vec2<f32>, b:vec2<f32>, c:vec2<f32>, weights:vec3<f32>, heights:vec3<f32>,
}
fn stoneOffset(cell:vec2<f32>)->vec2<f32>{
    let h=masonryHash(cell);
    return vec2<f32>(f32(h&65535u),f32(h>>16u))/65536.0;
}
fn stoneBlend(uv:vec2<f32>,lod:f32)->SurfaceBlend{
    let skew=vec2<f32>(uv.x+uv.y*0.577350269,uv.y*1.154700538)*1.1;
    let cell=floor(skew);let f=fract(skew);
    var a=cell;var b=cell+vec2<f32>(1.0,0.0);var c=cell+vec2<f32>(0.0,1.0);
    var w=vec3<f32>(1.0-f.x-f.y,f.x,f.y);
    if(f.x+f.y>1.0){
        a=cell+vec2<f32>(1.0,1.0);b=cell+vec2<f32>(0.0,1.0);c=cell+vec2<f32>(1.0,0.0);
        w=vec3<f32>(f.x+f.y-1.0,1.0-f.x,1.0-f.y);
    }
    let ua=uv+stoneOffset(a);let ub=uv+stoneOffset(b);let uc=uv+stoneOffset(c);
    let heights=vec3<f32>(textureSampleLevel(heightTexture,materialSampler,ua,lod).r,textureSampleLevel(heightTexture,materialSampler,ub,lod).r,textureSampleLevel(heightTexture,materialSampler,uc,lod).r);
    w=pow(max(w,vec3<f32>(0.0)),vec3<f32>(6.0))*exp2(heights*6.0);
    w=w/max(dot(w,vec3<f32>(1.0)),0.000001);
    return SurfaceBlend(ua,ub,uc,w,heights);
}
fn makeSurfaceBlend(uv:vec2<f32>,mode:f32,lod:f32)->SurfaceBlend{
    if(mode>5.5&&mode<6.5){return stoneBlend(uv,lod);}
    let mapped=masonryUv(uv,mode);
    return SurfaceBlend(mapped,mapped,mapped,vec3<f32>(1.0,0.0,0.0),vec3<f32>(0.0));
}
fn sampleSurfaceMap(tex:texture_2d<f32>,blend:SurfaceBlend,dx:vec2<f32>,dy:vec2<f32>,mode:f32)->vec4<f32>{
    let first=textureSampleGrad(tex,materialSampler,blend.a,dx,dy);
    if(mode<5.5||mode>6.5){return first;}
    return first*blend.weights.x+textureSampleGrad(tex,materialSampler,blend.b,dx,dy)*blend.weights.y+textureSampleGrad(tex,materialSampler,blend.c,dx,dy)*blend.weights.z;
}
fn sampleHeightPom(uv:vec2<f32>,mode:f32,lod:f32)->f32{
    if(mode>5.5&&mode<6.5){let blend=stoneBlend(uv,lod);return 1.0-dot(blend.heights,blend.weights);}
    return 1.0-textureSampleLevel(heightTexture,materialSampler,masonryUv(uv,mode),lod).r;
}
