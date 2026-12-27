// What waits for players: the players' wallet on Ethereum, which pays for everything that is free here, and the donations. They
// arrive in the agent wallet, which also holds our own money, so OURS is taken off first. ../../refill.sh moves them to the players'
// wallet every hour, a little at a time, because the key of that wallet is on a server.
import { IMD, PERMIT2, PRICE } from "../shared/x402.ts";
import { DONATE } from "../shared/catalog.ts";
import { SENT_MOST } from "../shared/earn.ts";
import { IMDUSD, TOKEN } from "../shared/token.ts";
import { callData } from "./lib.ts";
import type { Pot } from "./purse.ts";
import { ETHEREUM, readAll, ROBINHOOD } from "./rpc.ts";

const ROBINHOOD_IMD = "0x5F7Bb59365ce557C26dbcAa4EE9d39A4b95B7127";
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
/** Our own money in the donation wallet, in units of 10^-18. Lower a number when we spend from that wallet for ourselves or move
 *  our own money out of it. A number that is too high hides new donations, a number that is too low shows our money as donated. */
export const OURS = { ethereum: 2_750_000_000_000_000_000n, robinhood: 4_268_500_000_000_000_000n, eth: 2_213_237_687_713_798n, imdusd: 0n };

/** Units of 10^-18 as text. ready and pot are in the players' wallet, donated, imdusd and eth still wait in the donation wallet.
 *  allowed is what IMD's payments may still take. */
export interface Pool { ready: string; allowed: string; donated: string; imdusd: string; eth: string; pot: Pot }
const balanceOf = (who: string) => callData("0x70a08231", BigInt(who));
const over = (have: bigint, ours: bigint) => (have > ours ? have - ours : 0n);

export async function readPool(wallet: string, servers = ETHEREUM): Promise<Pool> {
  const all = (await readAll(servers, [
    [IMD, balanceOf(wallet)], [IMD, callData("0xdd62ed3e", BigInt(wallet), BigInt(PERMIT2))], // allowance
    [IMD, balanceOf(DONATE)], [IMDUSD, balanceOf(DONATE)], [MULTICALL, callData("0x4d2301cc", BigInt(DONATE))], // getEthBalance
    [IMDUSD, balanceOf(wallet)], [TOKEN, balanceOf(wallet)], [MULTICALL, callData("0x4d2301cc", BigInt(wallet))], // for free swaps
  ])).map((words) => words[0]);
  if (all.length !== 8 || all.some((v) => v === undefined)) throw new Error("no balance in the answer");
  const [ready, allowed, imd, imdusd, eth, potUsd, potToken, potEth] = all as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
  return {
    ready: ready.toString(), allowed: allowed.toString(), donated: over(imd, OURS.ethereum).toString(), imdusd: over(imdusd, OURS.imdusd).toString(), eth: over(eth, OURS.eth).toString(),
    pot: { imdusd: potUsd.toString(), token: potToken.toString(), eth: potEth.toString() },
  };
}

// ── what the donations can pay for ──
export type Coin = "IMD" | "ETH" | "imdUSD" | "DOITFORIMD";
/** The name of a coin as the page writes it. */
export const shown = (coin: Coin) => (coin === "DOITFORIMD" || coin === "imdUSD" ? `$${coin}` : coin);
export type Free = "order" | "wish" | "change" | "buy" | "sell" | "prize"; // prize: what a play to earn game pays
const ONE = 10n ** 18n, MILLI = ONE / 1000n;
const FEE = (3n * MILLI) / 10n; // the network fee of one free action must fit in this
const FEES_LEFT = 2n * MILLI; // wishes leave this much, or nothing else could pay its network fee
const SPARE = MILLI / 2n; // stays in the donation wallet for the network fees of the refill
type Held = Record<Coin, { pot: bigint; gifts: bigint }> & { stuck: boolean }; // stuck: no donated ETH is left for the fees of the refill
/** `token` is the DOITFORIMD in the donation wallet. `sent` is what free orders will still take out of the players' wallet. */
export const heldOf = (p: Pool, token: string | null, sent = 0n): Held => ({
  IMD: { pot: over(BigInt(p.ready), sent), gifts: BigInt(p.donated) }, ETH: { pot: BigInt(p.pot.eth), gifts: over(BigInt(p.eth), SPARE) },
  imdUSD: { pot: BigInt(p.pot.imdusd), gifts: BigInt(p.imdusd) }, DOITFORIMD: { pot: BigInt(p.pot.token), gifts: BigInt(token ?? 0) },
  stuck: BigInt(p.eth) < MILLI / 10n,
});
/** The coin that is missing for a free action, or null when the players' wallet can pay now. soon: the refill brings it. */
export function missing(what: Free, held: Held, per: string | null): { coin: Coin; soon: boolean } | null {
  if (what === "sell" && !per) return { coin: "DOITFORIMD", soon: true }; // without a price nobody knows how many a sell needs
  const needs: [Coin, bigint, bigint?][] = what === "order" ? [["IMD", PRICE]] : what === "change" ? [["IMD", ONE / 10n], ["ETH", FEE]] : what === "wish" ? [["ETH", MILLI + FEE, FEES_LEFT]]
    : what === "prize" ? [["DOITFORIMD", BigInt(SENT_MOST) * ONE, BigInt(per ?? 0) * ONE], ["ETH", FEE]] // it leaves enough for the free button
    : what === "buy" ? [["imdUSD", ONE], ["ETH", FEE]] : [["DOITFORIMD", BigInt(per!) * ONE], ["ETH", FEE]];
  const gone = needs.map(([coin, need, left = 0n]) => ({ coin, soon: held[coin].pot + held[coin].gifts >= need + left, now: held[coin].pot >= need && held[coin].pot + held[coin].gifts >= need + left })).filter((n) => !n.now);
  const worst = gone.find((n) => !n.soon) ?? gone[0];
  return !worst ? null : worst.soon && held.stuck ? { coin: "ETH", soon: false } : { coin: worst.coin, soon: worst.soon };
}

// ── protection against scripts (the owner, 2026-12-24). The page never speaks of it, because no normal player should meet it. ──
export type Spend = "order" | "wish" | "change" | "swap" | "prize";
export const spendOf = (what: Free): Spend => (what === "buy" || what === "sell" ? "swap" : what);
/** What one visitor may take in a day (UTC). People behind one address count as one visitor. More prizes than this go out together, with tick(). */
export const A_DAY: Record<Spend, number> = { order: 8, wish: 8, change: 15, swap: 50, prize: 30 };
/** The IMD that one free action takes, and the most ETH that it may take with its network fee, in gwei (`most` in purse.ts). The real fee
 *  replaces that number when the transaction has gone through. A swap gives its coins back, and prizes have limits of their own (shared/earn.ts). */
const TAKES_IMD: Record<Spend, bigint> = { order: PRICE, wish: 0n, change: ONE / 10n, swap: 0n, prize: 0n };
export const MOST_GWEI: Record<Spend, number> = { order: 0, wish: 1_300_000, change: 2_000_000, swap: 300_000, prize: 50_000 };
const LEAST_AN_HOUR = { IMD: 2n * PRICE, ETH: (26n * MILLI) / 10n };
export interface Hour { counts: Partial<Record<Spend, number>>; gwei: number } // what the last hour took
/** True when one more could take over a quarter of a coin within an hour, for all visitors together. So a script with many addresses
 *  cannot empty the donations at once, and with more donations more people can play. */
export function tooFast(what: Spend, held: Held, hour: Hour): boolean {
  const imd = (Object.entries(hour.counts) as [Spend, number][]).reduce((sum, [k, n]) => sum + TAKES_IMD[k] * BigInt(n), 0n), eth = BigInt(Math.ceil(hour.gwei)) * 1_000_000_000n;
  const over = (coin: "IMD" | "ETH", used: bigint, cost: bigint) => {
    const quarter = (held[coin].pot + held[coin].gifts + used) / 4n;
    return cost > 0n && used + cost > (quarter > LEAST_AN_HOUR[coin] ? quarter : LEAST_AN_HOUR[coin]);
  };
  return over("IMD", imd, TAKES_IMD[what]) || over("ETH", eth, BigInt(MOST_GWEI[what]) * 1_000_000_000n);
}
/** The first of these that the players' wallet can pay now, or why none of them can. */
export function firstPaid(options: Free[], held: Held, per: string | null): { what: Free } | { coin: Coin; soon: boolean } {
  const lacks = options.map((what) => ({ what, no: missing(what, held, per) })), paid = lacks.find((l) => !l.no);
  return paid ? { what: paid.what } : (lacks.find((l) => l.no!.soon) ?? lacks[0]!).no!;
}
/** What the refill moves now: when the players' wallet runs low, as much as fills it up again. Dust stays where it is. */
export function topUps(held: Held, per: string | null): [Coin, bigint][] {
  const plan: [Coin, low: bigint, full: bigint][] = [["ETH", 4n * MILLI, 8n * MILLI], ["IMD", (3n * ONE) / 2n, 3n * ONE], ["imdUSD", 2n * ONE, 5n * ONE], ["DOITFORIMD", BigInt(per ?? 0) * 2n * ONE, BigInt(per ?? 0) * 5n * ONE]];
  return plan.flatMap(([coin, low, full]): [Coin, bigint][] => {
    const { pot, gifts } = held[coin], amount = gifts < full - pot ? gifts : full - pot;
    return pot < low && amount >= full / 100n && amount > 0n ? [[coin, amount]] : [];
  });
}

export async function readRobinhoodGifts(): Promise<string> {
  const [held] = await readAll(ROBINHOOD, [[ROBINHOOD_IMD, balanceOf(DONATE)]]);
  if (held?.[0] === undefined) throw new Error("no balance in the answer");
  return over(held[0], OURS.robinhood).toString();
}
