// The five nights. A wave says which ships come, how fast, from how wide, and what else is on the sea.
export const SHIP_KINDS = ["sloop", "cutter", "galleon", "phantom", "captain"] as const;
export type ShipKind = (typeof SHIP_KINDS)[number];
export interface Wave { ships: Partial<Record<ShipKind, number>>; every: number; speed: number; spread: number; coins: number; boats: number }
export interface Level { id: string; name: string; note: string; night: string; seed: number; lamps: number; beam: { width: number; turn: number }; horn: number; waves: Wave[] }
const wave = (ships: Wave["ships"], every: number, speed: number, spread: number, coins: number, boats = 0): Wave => ({ ships, every, speed, spread, coins, boats });
export const LEVELS: Level[] = [
  { id: "first-watch", name: "First Watch", note: "A calm dusk. A few lost sloops, and plenty of light.", night: "dusk", seed: 41, lamps: 5, beam: { width: 19, turn: 150 }, horn: 5,
    waves: [wave({ sloop: 5 }, 3.31, 1.2, 38, 10), wave({ sloop: 8 }, 2.81, 1.26, 50, 12, 1), wave({ sloop: 9, cutter: 2 }, 2.45, 1.33, 58, 13), wave({ sloop: 10, cutter: 3 }, 2.16, 1.4, 64, 14, 1)] },
  { id: "moonlit-run", name: "Moonlit Run", note: "Quick cutters weave through the moonlight.", night: "midnight", seed: 77, lamps: 4, beam: { width: 18, turn: 160 }, horn: 6,
    waves: [wave({ sloop: 5, cutter: 3 }, 2.59, 1.3, 50, 11), wave({ sloop: 6, cutter: 6 }, 2.16, 1.35, 58, 13, 1), wave({ cutter: 12 }, 1.87, 1.38, 62, 13), wave({ sloop: 8, cutter: 8 }, 1.73, 1.46, 68, 14, 1)] },
  { id: "drowned-fog", name: "The Drowned Fog", note: "Phantoms. You see them in the beam, or not at all.", night: "mist", seed: 128, lamps: 4, beam: { width: 18, turn: 160 }, horn: 6,
    waves: [wave({ sloop: 5, phantom: 3 }, 2.59, 1.27, 48, 11), wave({ sloop: 5, phantom: 7 }, 2.23, 1.33, 56, 13, 1), wave({ cutter: 5, phantom: 8 }, 1.94, 1.38, 62, 13), wave({ sloop: 5, cutter: 3, phantom: 9 }, 1.73, 1.46, 68, 13, 1)] },
  { id: "blood-moon", name: "Blood Moon", note: "Heavy galleons soak up a lot of light.", night: "harvest", seed: 203, lamps: 4, beam: { width: 17, turn: 155 }, horn: 6,
    waves: [wave({ sloop: 6, galleon: 2 }, 2.59, 1.3, 50, 11), wave({ sloop: 6, galleon: 3 }, 2.38, 1.35, 58, 12, 1), wave({ cutter: 8, galleon: 3 }, 2.02, 1.4, 62, 13), wave({ sloop: 6, phantom: 5, galleon: 5 }, 1.8, 1.46, 68, 13, 1)] },
  { id: "storm-watch", name: "Storm Watch", note: "The captain dives when the light hurts, and comes up somewhere else.", night: "storm", seed: 311, lamps: 4, beam: { width: 17, turn: 170 }, horn: 6,
    waves: [wave({ sloop: 7, cutter: 3 }, 2.16, 1.35, 54, 10), wave({ phantom: 6, cutter: 6 }, 1.94, 1.4, 60, 11, 1), wave({ sloop: 5, cutter: 2, captain: 1 }, 2.09, 1.38, 60, 11), wave({ sloop: 6, phantom: 5, galleon: 3 }, 1.73, 1.48, 68, 12, 1), wave({ cutter: 6, phantom: 3, galleon: 2, captain: 1 }, 1.73, 1.51, 68, 12)] },
];
export const countShips = (w: Wave) => SHIP_KINDS.reduce((n, k) => n + (w.ships[k] ?? 0), 0);
