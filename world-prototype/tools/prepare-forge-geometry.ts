/** Hook ForgeNG 3.4.2's mesh preparation at the Obala Vite boundary. */
export function prepareForgeGeometry(source:string,moduleUrl:string) {
  const tangentStart="const i=new Float32Array(3*t),r=new Float32Array(3*t),s=e.indices;";
  const tangentEnd="return{geometry:{...e,tangents:n},generated:!0}";
  const packStart=",u=8+(n?4:0)+(o?4:0),c=new Float32Array(a*u);";
  const packEnd="const d=e.createBuffer({size:c.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST})";
  const boundsStart="const{center:y,radius:b}=function(e){";
  const boundsEnd="return new ee(d,p,g,a,r.length,f.length,y,b,v,S,new Float32Array(i),new Uint32Array(r),l)";
  const replace=(start:string,end:string,body:string)=>{
    const first=source.indexOf(start),last=source.indexOf(end,first+start.length);
    if(first<0||last<0||source.lastIndexOf(start)!==first||source.lastIndexOf(end)!==last)
      throw Error("ForgeNG geometry preparation changed");
    source=source.slice(0,first)+body+source.slice(last);
  };
  replace(tangentStart,tangentEnd,`
    const n=geometryTangents(e.positions,e.normals,e.uvs,e.indices);
    if(!n)return{geometry:qe(e),generated:!1,reason:"degenerate uv triangles"};
  `);
  replace(packStart,packEnd,`
    ,{vertices:c,center:y,radius:b,min:v,max:S}=packGeometry(i,s,t.uvs,n?t.tangents:undefined,o?t.colors:undefined);
  `);
  replace(boundsStart,boundsEnd,"");
  return `import {geometryTangents,packGeometry} from ${JSON.stringify(moduleUrl)};\n`+source;
}
