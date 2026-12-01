import type {Plant} from "./planting.ts";

// Planted grass has the longest draw radius at just under 64 m. From any point in a
// 64 m cell, only that cell and its immediate neighbours can contribute.
const cellSize=64;
const key=(x:number,z:number)=>x+z*1024;
export function groundPlantCells(plants:Plant[]){
  const cells=new Map<number,number[]>(),maximums=new Map<number,number>();
  for(let i=0;i<plants.length;i++){
    const [x,,z]=plants[i].origin,id=key(Math.floor(x/cellSize),Math.floor(z/cellSize));
    const group=cells.get(id);if(group)group.push(i);else cells.set(id,[i]);
  }
  let capacity=0;
  for(const [id,group] of cells)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const neighbor=id+key(i,j),n=(maximums.get(neighbor)??0)+group.length;
    maximums.set(neighbor,n);capacity=Math.max(capacity,n);
  }
  let previous=NaN,nearby:number[]=[];
  return {capacity,near(x:number,z:number){
    const id=key(Math.floor(x/cellSize),Math.floor(z/cellSize));
    if(id!==previous){
      previous=id;nearby=[];
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const part=cells.get(id+key(i,j));
        if(part)for(const n of part)nearby.push(n);
      }
    }
    return nearby;
  }};
}
