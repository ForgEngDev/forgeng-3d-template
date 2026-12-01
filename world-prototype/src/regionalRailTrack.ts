// Half the centre-to-centre distance between the two R1 tracks, in metres.
export const regionalTrackOffset=2.15;
export const regionalDeckHalfWidth=5.46,viaductSoffitDepth=1.40;
// Full daylight width also covers the wider station shelf.
export const regionalBankReach=46,regionalCorridorHalfWidth=Math.ceil(7.85+regionalBankReach);

/** Each terminal keeps arrivals on their running track. After reversal the
 * departing train uses the crossover beyond the platform to recover its track. */
export function regionalRunningOffset(chain:number,increasing:boolean,firstStop:number,lastStop:number){
  const scale=Math.min(1,Math.max(0,lastStop-firstStop)/380);
  const inward=increasing?chain-firstStop:lastStop-chain;
  const t=Math.max(0,Math.min(1,(inward-60*scale)/(100*scale||1)));
  return (increasing?1:-1)*regionalTrackOffset*(2*t*t*(3-2*t)-1);
}
