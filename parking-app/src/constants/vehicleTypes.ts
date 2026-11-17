export const VEHICLE_TYPES = [
  "CAR",
  "MOTORCYCLE",
  "TRICYCLE",
  "TRUCK",
  "VAN",
  "BUS",
  "SUV",
  "PICKUP",
  "E-BIKE",
] as const;

export type VehicleType = typeof VEHICLE_TYPES[number];
