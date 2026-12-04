type Api = import("../../vehicleAdapter").VehiclesApiModule;

export const API_VERSION: Api["API_VERSION"];
export const VEHICLE_CATALOG: Api["VEHICLE_CATALOG"];
export const listVehicles: Api["listVehicles"];
export const getVehicleSpec: Api["getVehicleSpec"];
export const getVehicleAsset: Api["getVehicleAsset"];
export const createVehicleMaterials: Api["createVehicleMaterials"];
export const rgb: Api["rgb"];
export const vehicleFinishUv: Api["vehicleFinishUv"];
