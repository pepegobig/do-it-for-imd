// Reads Swarm Derby's contracts on Robinhood Chain. Read-only.
import type { Derby } from "../shared/types.ts";
import { address, arrayAt, callData, dateOfDay, dayOf, imd, isZero, words } from "./lib.ts";
import { readAll, ROBINHOOD, ROBINHOOD_LOGS, rpc } from "./rpc.ts";

export const DERBY_V1 = "0xBa58BC6b5aCf8043DAEa2Bf1BF6C1c09cF84b03C";
export const DERBY_V2 = "0x53d9aa0b925c5148bcc5f98f394872687f4c831c";
const AUCTION = "0x9794943b691c76be4247f252adc920d9c33ee8ca";
const TURNS_BOUGHT = "0x13daa21a239e5704156c30acf2e5703c9ffd93f09461b809fb3df4c6ce5bfa98";
const SPAN = 9_000_000; // the RPC takes at most 10,000,000 blocks in one log query
const ARCADE = 0; // the players' league (1 is the agents' league)

export interface Totals { block: number; turns: number; spent: string; burned: string }
/** Every turn sold by both contracts up to this block, counted from their logs on 2026-12-24. Counting goes on from here. */
export const COUNTED: Totals = { block: 145_489_710, turns: 60, spent: "6000000000000000000", burned: "2400000000000000000" };

/** Adds the turns bought since `from.block`. Each log's data is (count, cost, burned). */
export async function addTurns(from: Totals): Promise<Totals> {
  const head = Number(await rpc<string>(ROBINHOOD, "eth_blockNumber", []));
  let { block, turns } = from, spent = BigInt(from.spent), burned = BigInt(from.burned);
  while (block < head) {
    const to = Math.min(head, block + SPAN);
    const range = { topics: [TURNS_BOUGHT], fromBlock: "0x" + (block + 1).toString(16), toBlock: "0x" + to.toString(16) };
    // One address for each query: the RPC allows only 100,000 blocks when a query names several.
    const logs = await Promise.all([DERBY_V1, DERBY_V2].map((address) => rpc<{ data: string }[]>([ROBINHOOD_LOGS], "eth_getLogs", [{ address, ...range }])));
    for (const l of logs.flat()) {
      const [n = 0n, cost = 0n, burn = 0n] = words(l.data);
      turns += Number(n); spent += cost; burned += burn;
    }
    block = to;
  }
  return { block, turns, spent: spent.toString(), burned: burned.toString() };
}

export async function readDerby(now: number, totals: Totals): Promise<Derby> {
  const day = dayOf(now), next = day + 1;
  const [board = [], dayPot = [], rollover = [], vault = [], open = [], auction = [], minNext = []] = await readAll(ROBINHOOD, [
    [DERBY_V2, callData("0x28d0caeb", ARCADE, day)],
    [DERBY_V2, callData("0xccbeef50", ARCADE, day)],
    [DERBY_V2, callData("0xef2bb7e2", ARCADE)],
    [DERBY_V2, callData("0x81a36fb6", ARCADE)],
    [DERBY_V2, callData("0x8b93abed", ARCADE)],
    [AUCTION, callData("0x1200617f", next)],
    [AUCTION, callData("0xf77b741c", next)],
  ]);
  const players = arrayAt(board, 0), feet = arrayAt(board, 1);
  // The rollover joins today's pot only when no earlier day is still unpaid (the game page has the same rule).
  const unpaid = arrayAt(open, 0).some((d) => Number(d) < day);
  return {
    pot: imd((dayPot[0] ?? 0n) + (unpaid ? 0n : rollover[0] ?? 0n)),
    slamVault: imd(vault[0] ?? 0n),
    leader: isZero(players[0]) ? null : address(players[0]!),
    leaderFeet: Number(feet[0] ?? 0n),
    burned: imd(BigInt(totals.burned)), spent: imd(BigInt(totals.spent)), turns: totals.turns,
    auction: {
      opensFor: dateOfDay(next), topBid: imd(auction[1] ?? 0n), minNextBid: imd(minNext[0] ?? 0n), endsAt: Number(auction[2] ?? 0n) * 1000,
    },
  };
}
