// Turns the 1% of DOITFORIMD buys into IMD, which pays for new games (the owner, 2026-12-25). IMD's factory sends that 1% to the donation wallet:
// from buys it is imdUSD, from sells it is DOITFORIMD. The DOITFORIMD stays for the FREE button, so the pot never sells our token for this.
// Only what came from the factory is used, never donated imdUSD: the ledger adds each arrival and takes off each purchase, both
// read from Ethereum. refill.mts runs this before it moves anything.
import fs from "node:fs";
import { DONATE } from "../shared/catalog.ts";
import { IMDUSD, LAUNCH_FACTORY, POOL_MANAGER } from "../shared/token.ts";
import { type Hop, TRANSFER } from "../shared/uniswap.ts";
import { IMD } from "../shared/x402.ts";
import { rpc } from "../worker/rpc.ts";

const ONE = 10n ** 18n, NONE = "0x0000000000000000000000000000000000000000";
export const BUY_FROM = 3n * ONE, BUY_MOST = 25n * ONE; // imdUSD: less is not worth the network fee, more waits for the next hour
/** imdUSD to USDC to ETH to IMD, each in the biggest Uniswap v4 pool of the pair (read on 2026-12-25). */
export const TO_IMD: Hop[] = [
  { intermediateCurrency: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", fee: 100, tickSpacing: 1, hooks: "0x33cA5c16208EC08aC97d4f6315aaFA792A916044", hookData: "0x" },
  { intermediateCurrency: NONE, fee: 500, tickSpacing: 10, hooks: NONE, hookData: "0x" },
  { intermediateCurrency: IMD, fee: 10_000, tickSpacing: 200, hooks: NONE, hookData: "0x" },
];
interface Log { topics: string[]; data: string }
const pad = (a: string) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
/** What these transfers of imdUSD add to the ledger, and what they take off. */
export function change(logs: Log[]): bigint {
  const is = (l: Log, from: string, to: string) => l.topics[0] === TRANSFER && l.topics[1]?.toLowerCase() === pad(from) && l.topics[2]?.toLowerCase() === pad(to);
  return logs.reduce((sum, l) => sum + (is(l, LAUNCH_FACTORY, DONATE) ? BigInt(l.data) : is(l, DONATE, POOL_MANAGER) ? -BigInt(l.data) : 0n), 0n);
}
type Several = <T>(read: (server: string[]) => Promise<T>) => Promise<T[]>;
/** What each server says that the transfers in these blocks change. A server with an answer that cannot be read does not count. */
const changes = (from: number, to: number | "latest", topics: (string | null)[], several: Several) =>
  several((s) => rpc<Log[]>(s, "eth_getLogs", [{ address: IMDUSD, fromBlock: `0x${from.toString(16)}`, toBlock: to === "latest" ? to : `0x${to.toString(16)}`, topics }]).then(change));
const CAME = [TRANSFER, pad(LAUNCH_FACTORY), pad(DONATE)], WENT = [TRANSFER, pad(DONATE), pad(POOL_MANAGER)];
/** Fees that arrived after the ledger's last block. Servers may differ: here the most counts, because this money must not leave as a donation. */
export const newest = async (after: number, several: Several): Promise<bigint> => (await changes(after + 1, "latest", CAME, several)).reduce((a, b) => (a > b ? a : b));
/** The number that at least two servers give, or null. */
export const agreed = (all: bigint[], quorum: number): bigint | null => all.find((v) => all.filter((w) => w === v).length >= quorum) ?? null;
export interface Ledger { block: number; fees: string } // everything up to this block is counted; units of 10^-18
/** Counts up to `until`, as far as two servers agree. A new ledger starts there with nothing, so fees from before stay where they are. */
export async function count(file: string, until: number, several: Several, quorum: number): Promise<{ block: number; fees: bigint }> {
  let l: Ledger = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Ledger) : { block: until, fees: "0" };
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(l));
  while (l.block < until) {
    const from = l.block + 1, to = Math.min(l.block + 2000, until);
    const [came, went] = (await Promise.all([changes(from, to, CAME, several), changes(from, to, WENT, several)])).map((all) => agreed(all, quorum));
    if (came == null || went == null) { console.log("the servers do not agree on the swap fees, so they wait"); break; }
    const fees = BigInt(l.fees) + came + went;
    l = { block: to, fees: (fees > 0n ? fees : 0n).toString() };
    fs.writeFileSync(file, JSON.stringify(l));
  }
  return { block: l.block, fees: BigInt(l.fees) };
}
