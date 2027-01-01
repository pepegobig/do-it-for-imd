// Ping-pong on the pink sign (the owner, 2026-12-27). Each swap hits the ball to the other coin, so the swaps go back and forth and the pot stays
// even by itself. The ball flies as long as Ethereum needs. Everybody plays one rally together. The Worker keeps it (../worker/index.ts), and
// the page draws it (../src/hooksign.tsx).
import type { Side } from "./hookplay.ts";
import type { Toys, Turns } from "./toys.ts";

/** Somebody has to hit the ball back in this time, or pepe drops it. */
export const DROP_MS = 5 * 60_000;
/** Looks for the end of a swap that nobody waits for any more after this time, and then again. */
export const LOST_MS = 90_000;
/** left is imdUSD and right is $DOITFORIMD. from: where the ball was hit, so what the swap sells. real: with own coins, which is a golden ball. */
export interface Ball { from: Side; at: number; who: string; real?: true }
/** n: hits in a row that Ethereum confirmed. side: where the ball lies, or where it was hit. since: when it landed there, and null while no rally runs.
 *  last: the hit before, for its name and its colour. dropped: the end of the rally before. */
export interface Rally { n: number; best: number; side: Side; since: number | null; ball: Ball | null; last: (Ball & { landed: number }) | null; dropped: { n: number; at: number } | null }
/** With the other toys, because a page that watches the rally also sees them. */
export interface RallyView extends Rally { now: number; toys?: Toys; fidgets?: Turns }

export const other = (side: Side): Side => (side === "left" ? "right" : "left");
export const FRESH: Rally = { n: 0, best: 0, side: "right", since: null, ball: null, last: null, dropped: null };
/** Lets the clock run. Pepe drops a ball that nobody hit back, and the next rally starts on the side where the pot has more. */
export function clock(r: Rally, fuller: Side, now: number): Rally {
  if (r.ball) return r;
  if (r.since !== null && now - r.since >= DROP_MS) return { ...r, n: 0, side: fuller, since: null, last: null, dropped: { n: r.n, at: r.since + DROP_MS } };
  return r.since === null && r.side !== fuller ? { ...r, side: fuller } : r;
}
export const hit = (r: Rally, ball: Ball): Rally => ({ ...r, side: ball.from, ball });
/** Ethereum confirmed the swap: the ball is on the other side, and it counts. */
export const land = (r: Rally, now: number): Rally => {
  if (!r.ball) return r;
  const n = r.n + 1;
  return { ...r, n, best: Math.max(r.best, n), side: other(r.ball.from), since: now, ball: null, last: { ...r.ball, landed: now } };
};
/** Nothing was swapped, so the ball goes back to where it was. A running rally gets its time again, because this was not the player's fault. */
export const back = (r: Rally, now: number): Rally => (r.ball ? { ...r, side: r.ball.from, since: r.since === null ? null : now, ball: null } : r);
/** When something happens without a player. */
export const wakeAt = (r: Rally): number | null => (r.ball ? r.ball.at + LOST_MS : r.since === null ? null : r.since + DROP_MS);
/** The coin of which the pot has more, by what it is worth: `usd` and `token` in the same units, `per` tokens for one imdUSD. */
export const fuller = (usd: bigint, token: bigint, per: string | null): Side => (per && usd * BigInt(per) > token ? "left" : "right");
/** A hit from a side that has at least a quarter more swaps two imdUSD in place of one. So a rally also makes the two sides even. */
export const isHeavy = (side: Side, usd: bigint, token: bigint, per: string | null): boolean => {
  if (!per) return false;
  const [mine, its] = side === "left" ? [usd * BigInt(per), token] : [token, usd * BigInt(per)];
  return mine * 4n > its * 5n;
};
/** How far the ball is, from 0 to 1, after so many seconds. Nobody knows when Ethereum is ready, so it gets slower and never lands by itself. */
export const flown = (seconds: number) => 0.9 * (1 - Math.exp(-Math.max(0, seconds) / 11));
