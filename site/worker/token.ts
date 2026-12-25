// DOITFORIMD for the page: how many one imdUSD buys right now (Uniswap's quoter), and how many wait in the donation wallet. The
// number on the pink sign is only a first estimate: the swap asks the pool again.
import { DONATE } from "../shared/catalog.ts";
import { gamePool, HOOK, IMDUSD, poolOf, QUOTER, TOKEN } from "../shared/token.ts";
import { balanceCall, brought, type Hex, quoteAnswer, quoteCall } from "../shared/uniswap.ts";
import { ETHEREUM, readAll, rpc } from "./rpc.ts";

const call = (to: string, data: string) => rpc<Hex>(ETHEREUM, "eth_call", [{ to, data }, "latest"]);

/** What the hook booked for the pools with these numbers: whole DOITFORIMD for the players of each game (they are in the players' wallet since
 *  the swap), and how many swaps there were. */
export async function readBooked(numbers: number[]): Promise<Record<number, { prizes: number; swaps: number }>> {
  const answers: bigint[][] = [];
  for (let i = 0; i < numbers.length; i += 90) answers.push(...(await readAll(ETHEREUM, numbers.slice(i, i + 90).map((n) => [HOOK, brought(gamePool(n)!)])))); // one question holds at most 100
  return Object.fromEntries(numbers.map((n, i) => [n, { prizes: Number(answers[i]![0]! / 10n ** 18n), swaps: Number(answers[i]![2]!) }]));
}

export interface TokenNumbers { per: string | null; held: string | null }
/** Each number keeps its last good value when only that one cannot be read. */
export async function readToken(old: TokenNumbers | null): Promise<TokenNumbers> {
  const poolKey = poolOf(TOKEN), zeroForOne = poolKey.currency0.toLowerCase() === IMDUSD.toLowerCase();
  const [per, held] = await Promise.allSettled([
    call(QUOTER, quoteCall(poolKey, zeroForOne, 10n ** 18n)).then((data) => quoteAnswer(data) / 10n ** 18n),
    call(TOKEN, balanceCall(DONATE)).then((data) => BigInt(data)),
  ]);
  for (const [name, r] of [["quote", per], ["balance", held]] as const) if (r.status === "rejected") console.log(JSON.stringify({ event: "source_failed", source: `token ${name}`, error: String(r.reason).slice(0, 300) }));
  return {
    per: per.status === "fulfilled" ? (per.value > 0n ? per.value.toString() : null) : old?.per ?? null, // null: one token costs more than one imdUSD
    held: held.status === "fulfilled" ? held.value.toString() : old?.held ?? null,
  };
}
