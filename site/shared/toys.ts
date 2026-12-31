// The other toys that swap like the ping-pong table (the owner, 2026-12-30): the knob of the v4hook door, the sign that spins and the gong.
// Each turn is one free swap of the donation pot. The Worker keeps who plays (../worker/index.ts), and the room shows it (../src/world).
export const TOYS = ["door", "sign", "gong"] as const;
export type Toy = (typeof TOYS)[number];
export const isToy = (v: unknown): v is Toy => TOYS.includes(v as Toy);
interface Turn { who: string; at: number }
/** n: turns that Ethereum confirmed. on: a turn that Ethereum does not know yet. last: the turn before. */
export interface ToyView { n: number; on: Turn | null; last: Turn | null }
export type Toys = Record<Toy, ToyView>;
export const STILL: Toys = { door: { n: 0, on: null, last: null }, sign: { n: 0, on: null, last: null }, gong: { n: 0, on: null, last: null } };
/** A turn whose end nobody heard is over after this time. */
export const FORGET_MS = 3 * 60_000;
/** What a page may show now. Everybody has a door of his own, so a door never shows as busy. */
export const seen = (t: Toys, now: number): Toys => Object.fromEntries(TOYS.map((k) => [k, { ...t[k], on: k !== "door" && t[k].on && now - t[k].on.at < FORGET_MS ? t[k].on : null }])) as Toys;
export const turned = (t: Toys, toy: Toy, who: string, now: number): Toys => (toy === "door" ? t : { ...t, [toy]: { ...t[toy], on: { who, at: now } } });
/** The end of a turn. Only a swap that Ethereum confirmed counts. */
export const rested = (t: Toys, toy: Toy, who: string, now: number, sure: boolean): Toys => ({ ...t, [toy]: { n: t[toy].n + (sure ? 1 : 0), on: null, last: sure ? { who, at: now } : t[toy].last } });
