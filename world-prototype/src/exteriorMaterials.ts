import { random, seedOf } from "./math.ts";

// Keep the saved facade IDs as palette keys in existing island plans.
export const facades = ["sexkaitb", "uehgfgag", "vjqifhu", "vhjldck"] as const;
export const roofs = ["uekndggo", "tlolfgwfw", "uekoaezo", "tk4gcgldy"] as const;
export const civicPavers="uizjbdpew";
export const exteriorMaterialIds = [...facades, ...roofs];
const facadeColors:Record<string,string>={sexkaitb:"#b7846c",uehgfgag:"#92776b",vjqifhu:"#d9cbb2",vhjldck:"#b6bec0"};
export const facadeColor=(id:string)=>facadeColors[id]??"#ffffff";
export const exteriorNames: Record<
  (typeof exteriorMaterialIds)[number],
  string
> = {
  sexkaitb: "mineralna žbuka · terakota",
  uehgfgag: "mineralna žbuka · zemljana",
  vjqifhu: "mineralna žbuka · svetla",
  vhjldck: "mineralna žbuka · siva",
  uekndggo: "crveni crep",
  tlolfgwfw: "antracitni crep",
  uekoaezo: "sivi crep",
  tk4gcgldy: "crep boje peska",
};

export function exteriorMaterials(seed: number, streetSeed?: number) {
  const choose = <T>(palette: readonly T[], role: string) =>
    palette[Math.floor(random(seedOf(seed, role))() * palette.length)];
  const individual = {
    facade: choose(facades, "house-facade"),
    roof: choose(roofs, "house-roof"),
  };
  if (streetSeed === undefined) return individual;
  const palette = [
    { facade: facades[0], roof: roofs[0] },
    { facade: facades[2], roof: roofs[0] },
    { facade: facades[1], roof: roofs[1] },
    { facade: facades[3], roof: roofs[2] },
  ] as const;
  const local = choose(palette, "street-style/" + streetSeed);
  const dominant = palette[streetSeed % palette.length];
  const variation = random(seedOf(seed, "renovation"))();
  if (variation < 0.45) return dominant;
  if (variation < 0.73)
    return { facade: individual.facade, roof: dominant.roof };
  return variation < 0.85 ? local : individual;
}
