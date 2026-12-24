// What waits for players: the players' wallet on Ethereum, which pays for free orders, and the donations. Donations arrive in
// the agent wallet, which also holds our own money, so OURS is taken off first.
import { IMD, PERMIT2, PRICE } from "../shared/x402.ts";
import { DONATE } from "../shared/catalog.ts";
import { IMDUSD, TOKEN } from "../shared/token.ts";
import { callData } from "./lib.ts";
import type { Pot } from "./purse.ts";
import { ETHEREUM, readAll, ROBINHOOD } from "./rpc.ts";

const ROBINHOOD_IMD = "0x5F7Bb59365ce557C26dbcAa4EE9d39A4b95B7127";
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
/** Our own money in the donation wallet, in units of 10^-18. Lower a number when we spend from that wallet for ourselves or move
 *  our own money out of it. A number that is too high hides new donations, a number that is too low shows our money as donated. */
export const OURS = { ethereum: 2_750_000_000_000_000_000n, robinhood: 4_268_500_000_000_000_000n, eth: 2_213_237_687_713_798n, imdusd: 0n };

export interface Pool { ready: string; donated: string; imdusd: string; eth: string; orders: number; pot: Pot } // units of 10^-18 as text
const balanceOf = (who: string) => callData("0x70a08231", BigInt(who));
const over = (have: bigint, ours: bigint) => (have > ours ? have - ours : 0n);

export async function readPool(wallet: string): Promise<Pool> {
  const all = (await readAll(ETHEREUM, [
    [IMD, balanceOf(wallet)], [IMD, callData("0xdd62ed3e", BigInt(wallet), BigInt(PERMIT2))], // allowance
    [IMD, balanceOf(DONATE)], [IMDUSD, balanceOf(DONATE)], [MULTICALL, callData("0x4d2301cc", BigInt(DONATE))], // getEthBalance
    [IMDUSD, balanceOf(wallet)], [TOKEN, balanceOf(wallet)], [MULTICALL, callData("0x4d2301cc", BigInt(wallet))], // for free swaps
  ])).map((words) => words[0]);
  if (all.length !== 8 || all.some((v) => v === undefined)) throw new Error("no balance in the answer");
  const [ready, allowed, imd, imdusd, eth, potUsd, potToken, potEth] = all as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
  return {
    ready: ready.toString(), donated: over(imd, OURS.ethereum).toString(), imdusd: over(imdusd, OURS.imdusd).toString(), eth: over(eth, OURS.eth).toString(),
    pot: { imdusd: potUsd.toString(), token: potToken.toString(), eth: potEth.toString() },
    orders: Number((ready < allowed ? ready : allowed) / PRICE),
  };
}
export async function readRobinhoodGifts(): Promise<string> {
  const [held] = await readAll(ROBINHOOD, [[ROBINHOOD_IMD, balanceOf(DONATE)]]);
  if (held?.[0] === undefined) throw new Error("no balance in the answer");
  return over(held[0], OURS.robinhood).toString();
}
