export const whiteCityName="White City";

export const whiteCityDistrictNames={
  "cape-crown":"Cape Crown",
  "cape-core":"City Centre",
  "cape-west-quarter":"West Quarter",
  "cape-core-north":"North Quarter",
  "cape-core-east":"East Quarter",
  "cape-core-south":"South Quarter",
  "garden-villas":"Garden Villas",
  "cape-garden-heights":"Garden Heights",
} as const;

export type WhiteCityDistrict=keyof typeof whiteCityDistrictNames;
