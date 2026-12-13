import { ConvexError, v } from "convex/values";

/**
 * An independent driver's details (decided 2026-12-07: no TODA; drivers contract with Kadao).
 * Tricycles and boat operators (decided 2026-12-13) for now: motorbikes and cars are shown as "coming soon". For a boat,
 * `plate` is the boat's name or registration and the license is the operator's permit.
 */
export const driverVehicle = v.union(v.literal("tricycle"), v.literal("motorbike"), v.literal("car"), v.literal("boat"));
export type DriverVehicle = "tricycle" | "motorbike" | "car" | "boat";
export const VEHICLE_DESCRIPTION: Record<DriverVehicle, string> = { tricycle: "Tricycle", motorbike: "Motorcycle", car: "Car", boat: "Boat" };

export const driverDetailsArgs = {
  licenseNo: v.string(),
  registrationNo: v.string(),
  plate: v.string(),
  vehicle: driverVehicle,
  seats: v.optional(v.number()),
  hasSmartphone: v.boolean(),
};

export function cleanDriverDetails(args: { licenseNo: string; registrationNo: string; plate: string; vehicle: DriverVehicle; seats?: number }) {
  const licenseNo = args.licenseNo.trim().toUpperCase();
  const registrationNo = args.registrationNo.trim().toUpperCase();
  const plate = args.plate.trim().toUpperCase();
  const seats = args.seats ?? 4;
  if (!/^[A-Z0-9-]{5,20}$/.test(licenseNo) || !/^[A-Z0-9 -]{4,30}$/.test(registrationNo) || !plate || plate.length > 20 ||
      !Number.isSafeInteger(seats) || seats < 1 || seats > 20) {
    throw new ConvexError({ code: "invalid_driver_account" });
  }
  if (args.vehicle !== "tricycle" && args.vehicle !== "boat") throw new ConvexError({ code: "vehicle_coming_soon" });
  return { licenseNo, registrationNo, plate, seats, vehicle: args.vehicle, vehicleDescription: VEHICLE_DESCRIPTION[args.vehicle] };
}
