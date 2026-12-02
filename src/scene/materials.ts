import {PALETTE,type BuildingPart,type PartKind} from './buildingData.ts';
import type {StandardMesh} from 'forgeng';
export type Finish='construction'|'warm'|'urban'|'industrial';
export interface Surface {color:string;roughness:number;metallic:number}
export type JoineryMaterial='plastic'|'wood';
export function joinerySurface(material:JoineryMaterial):Surface {
 return {color:material==='wood'?'#98704b':'#eeeae2',roughness:material==='wood'?.5:.36,metallic:0};
}
export function surface(kind:PartKind|'glass'|'door'|'hardware'|'sash',finish:Finish='warm',part?:BuildingPart):Surface {
 if(finish==='construction'&&part)return {color:part.tint??PALETTE[part.kind][part.variant],roughness:.8,metallic:0};
 const metal=['railing','hardware','sash'].includes(kind),architecturalTrim=kind==='frame',concrete=['beam','column','joint','foundation'].includes(kind);
 const colors:Record<string,string>={wall:finish==='urban'?'#d6ddd9':finish==='industrial'?'#a9b1b2':'#e7dfce',floor:finish==='warm'?'#b59770':'#b8bcb9',ceiling:'#e8e5da',stairs:'#aaa596',roofing:finish==='warm'?'#745e50':'#637b87',terrain:'#607c52',paving:'#b6b1a2',door:finish==='warm'?'#8a5734':'#697e8a',glass:'#8cb9ce'};
 const timber=part?.id.includes('rafter-')||part?.id.includes('roof-fascia:');
 return {color:part?.tint??(timber?'#8b7051':metal||architecturalTrim?'#8d9fab':concrete?(finish==='industrial'?'#a3a8a6':'#c2bfb4'):colors[kind]??'#b8b6ac'),roughness:kind==='glass'?.115:metal?.32:architecturalTrim?.46:kind==='door'?.42:kind==='floor'?.48:.78,metallic:metal?.72:architecturalTrim?.15:kind==='glass'?.12:0};
}
/** Palette hex values are sRGB; PBR instance colors and glTF factors are linear. */
export const srgbToLinear=(value:number)=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
export const rgb=(hex:string)=>[1,3,5].map(i=>srgbToLinear(parseInt(hex.slice(i,i+2),16)/255));
export function applySurface(mesh:StandardMesh,s:Surface){const m=mesh.getMaterial() as {setRoughness?(v:number):void;setMetallic?(v:number):void;setAlbedo?(r:number,g:number,b:number,a:number):void};m?.setRoughness?.(s.roughness);m?.setMetallic?.(s.metallic);m?.setAlbedo?.(1,1,1,1);}
