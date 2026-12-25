// DOITFORIMD for the page: how many one imdUSD buys right now (Uniswap's quoter), and how many wait in the donation wallet. The
// number on the pink sign is only a first estimate: the swap asks the pool again.
import { DONATE } from "../shared/catalog.ts";
import { gamePool, HOOK_GAMES, IMDUSD, poolOf, QUOTER, TOKEN } from "../shared/token.ts";
import { balanceCall, brought, broughtAnswer, type Hex, quoteAnswer, quoteCall } from "../shared/uniswap.ts";
import { ETHEREUM, rpc } from "./rpc.ts";

const call = (to: string, data: string) => rpc<Hex>(ETHEREUM, "eth_call", [{ to, data }, "latest"]);

/** Whole DOITFORIMD that the swaps in each game brought for its players. They are in the players' wallet since the swap. */
export async function readPrizes(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const game of Object.keys(HOOK_GAMES)) {
    const key = gamePool(game);
    if (key) out[game] = Number(broughtAnswer(await call(key.hooks, brought(key))).prizes / 10n ** 18n);
  }
  return out;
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
