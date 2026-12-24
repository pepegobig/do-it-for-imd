// Reads the two Christmas projects on Ethereum: the Swarmvent Calendar and the IMD Christmas Tree. Read-only.
import type { Season } from "../shared/types.ts";
import { callData, dayOf, imd } from "./lib.ts";
import { ETHEREUM, readAll } from "./rpc.ts";

const CALENDAR = "0xa6c835f3791bea91820267155e1291b752128376";
const TREE = "0xb17540eb2fb03ef710107b5815162463ff017c1f";
const FIRST_DOOR = dayOf(Date.UTC(2026, 11, 1));
const TREE_CLOSES = Date.UTC(2027, 0, 1);

export async function readSeason(now: number): Promise<Season> {
  const number = dayOf(now) - FIRST_DOOR + 1; // door N is open on December N, UTC
  const doorOpen = number >= 1 && number <= 24;
  const [pool = [], wishes = [], open = [], door = []] = await readAll(ETHEREUM, [
    [TREE, "0x84be59d1"], [TREE, "0x40569449"], [TREE, "0x729205e7"], // giftPool(), wishCount(), salesOpen()
    ...(doorOpen ? [[CALENDAR, callData("0xc1f45b6c", number)] as [string, string]] : []),
  ]);
  return {
    // doorInfo returns (offset, status, words, failure, orders, orderedAt, requestedAt, deliveredAt, raised, ...). status: 0 collects words, 1 is ordered, 3 has its art.
    door: doorOpen && door.length > 8
      ? { number, collecting: door[1] === 0n, ready: door[1] === 3n, words: Number(door[2]), raised: imd(door[8]!), goal: "0.5", closesAt: (FIRST_DOOR + number) * 86_400_000 }
      : null,
    tree: { open: open[0] === 1n && now < TREE_CLOSES, wishes: Number(wishes[0] ?? 0n), pool: imd(pool[0] ?? 0n), closesAt: TREE_CLOSES },
  };
}
