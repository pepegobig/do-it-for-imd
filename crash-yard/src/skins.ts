// The surfaces. tile: how many metres one picture covers. plain: the picture is brought to an average of one, so a tint is the real colour of the thing.
import type { Skin } from "./places.ts";
export interface SkinRule { from: string; tile: number; plain: boolean; rough: number; metal: number; bump: number; size: number }
export const SKINS: Partial<Record<Skin, SkinRule>> = {
  floor: { from: "concrete_floor_worn_001", tile: 3.2, plain: true, rough: 0.62, metal: 0, bump: 0.7, size: 1024 }, concrete: { from: "concrete_wall_008", tile: 3, plain: true, rough: 1, metal: 0, bump: 0.9, size: 1024 },
  corrugated: { from: "corrugated_iron_02", tile: 2.4, plain: true, rough: 0.75, metal: 0.25, bump: 1, size: 512 }, paint: { from: "green_metal_rust", tile: 1.8, plain: true, rough: 0.8, metal: 0.15, bump: 0.6, size: 512 }, deck: { from: "metal_plate", tile: 1.1, plain: true, rough: 0.7, metal: 0.55, bump: 1, size: 512 },
  brick: { from: "brick_wall_006", tile: 2.6, plain: false, rough: 1, metal: 0, bump: 1, size: 1024 }, brickdark: { from: "brick_wall_001", tile: 1.9, plain: false, rough: 1, metal: 0, bump: 1, size: 1024 }, plaster: { from: "painted_plaster_wall", tile: 3, plain: true, rough: 1, metal: 0, bump: 1, size: 512 },
  asphalt: { from: "asphalt_02", tile: 3.4, plain: false, rough: 1, metal: 0, bump: 1, size: 1024 }, paving: { from: "concrete_floor_02", tile: 2.4, plain: true, rough: 1, metal: 0, bump: 0.8, size: 512 }, shutter: { from: "painted_metal_shutter", tile: 2, plain: true, rough: 0.7, metal: 0.3, bump: 1, size: 512 },
  container: { from: "container_side", tile: 2.6, plain: true, rough: 0.75, metal: 0.2, bump: 1, size: 512 }, rubber: { from: "rubber_tiles", tile: 1.6, plain: false, rough: 1, metal: 0, bump: 1, size: 512 }, plywood: { from: "plywood", tile: 1.6, plain: false, rough: 1, metal: 0, bump: 1, size: 512 },
};
/** Surfaces without a picture: how much light they give back. */
export const BARE: Partial<Record<Skin, [number, number, number]>> = { glass: [0.05, 0.06, 0.07], glow: [0, 0, 0], hazard: [0.4, 0.3, 0.06], turf: [1, 1, 1], flat: [1, 1, 1] };
