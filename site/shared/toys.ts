// The other toys that swap like the ping-pong table (the owner, 2026-12-30): the knob of the v4hook door, the sign that spins, the gong, the wave
// that Adam surfs, and the slot machine that always ends on three rugs.
// Each turn is one free swap of the donation pot. The Worker keeps who plays (../worker/index.ts), and the room shows it (../src/world).
export const TOYS = ["door", "sign", "gong", "wave", "slot"] as const;
export type Toy = (typeof TOYS)[number];
export const isToy = (v: unknown): v is Toy => TOYS.includes(v as Toy);
interface Turn { who: string; at: number }
/** n: turns that Ethereum confirmed. on: a turn that Ethereum does not know yet. last: the turn before. */
export interface ToyView { n: number; on: Turn | null; last: Turn | null }
export type Toys = Record<Toy, ToyView>;
export const STILL = Object.fromEntries(TOYS.map((k) => [k, { n: 0, on: null, last: null }])) as Toys;
/** A turn whose end nobody heard is over after this time. */
export const FORGET_MS = 3 * 60_000;
/** What a page may show now. Everybody has a door of his own, so a door never shows as busy. */
export const seen = (kept: Partial<Toys>, now: number): Toys => Object.fromEntries(TOYS.map((k) => { const v = kept[k] ?? STILL[k]; return [k, { ...v, on: k !== "door" && v.on && now - v.on.at < FORGET_MS ? v.on : null }]; })) as Toys; // a toy that is newer than what was kept starts at nothing
export const turned = (t: Toys, toy: Toy, who: string, now: number): Toys => (toy === "door" ? t : { ...t, [toy]: { ...t[toy], on: { who, at: now } } });
/** The same for the fidgets that visitors ordered. Each one is known by its order, and one that nobody has pressed yet is not in the list. */
export type Turns = Record<string, ToyView>;
const NONE: ToyView = { n: 0, on: null, last: null };
export const seenAll = (kept: Turns, now: number): Turns => Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, { ...v, on: v.on && now - v.on.at < FORGET_MS ? v.on : null }]));
export const pressed = (t: Turns, job: string, who: string, now: number): Turns => ({ ...t, [job]: { ...(t[job] ?? NONE), on: { who, at: now } } });
export const released = (t: Turns, job: string, who: string, now: number, sure: boolean): Turns => { const v = t[job] ?? NONE; return { ...t, [job]: { n: v.n + (sure ? 1 : 0), on: null, last: sure ? { who, at: now } : v.last } }; };
/** The end of a turn. Only a swap that Ethereum confirmed counts. */
export const rested = (t: Toys, toy: Toy, who: string, now: number, sure: boolean): Toys => ({ ...t, [toy]: { n: t[toy].n + (sure ? 1 : 0), on: null, last: sure ? { who, at: now } : t[toy].last } });
