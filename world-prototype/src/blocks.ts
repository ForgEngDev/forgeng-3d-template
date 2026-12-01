import type { Block, Parcel } from "./contracts.ts";
import type { StreetPlan } from "./roads.ts";

export function planBlocks(
  { stations }: StreetPlan,
  parcels: Parcel[],
): Block[] {
  const members = (id: string) =>
    parcels
      .filter((p) => p.blockId === id && p.validation.accepted)
      .map((p) => p.id);
  return [
    {
      id: "residential",
      kind: "closed",
      boundary: [
        ...stations.map((s) => [s.main, s.z] as [number, number]),
        ...stations.map((s) => [s.lane, s.z] as [number, number]).reverse(),
      ],
      parcelIds: members("residential"),
    },
    { id: "outer", kind: "frontage", parcelIds: members("outer") },
  ];
}
