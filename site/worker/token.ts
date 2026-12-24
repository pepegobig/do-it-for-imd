// DOITFORIMD for the page: how many one imdUSD buys right now (Uniswap's quoter), and how many wait in the donation wallet. The
// number on the pink sign is only a first estimate: the swap asks the pool again.
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem/utils";
import { DONATE } from "../shared/catalog.ts";
import { IMDUSD, poolOf, QUOTER, TOKEN } from "../shared/token.ts";
import { ETHEREUM, rpc } from "./rpc.ts";

const abi = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct Quote { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }",
  "function quoteExactInputSingle(Quote params) returns (uint256 amountOut, uint256 gasEstimate)", "function balanceOf(address) view returns (uint256)",
]);
const call = (to: string, data: string) => rpc<`0x${string}`>(ETHEREUM, "eth_call", [{ to, data }, "latest"]);

export interface TokenNumbers { per: string | null; held: string | null }
/** Each number keeps its last good value when only that one cannot be read. */
export async function readToken(old: TokenNumbers | null): Promise<TokenNumbers> {
  const poolKey = poolOf(TOKEN), zeroForOne = poolKey.currency0.toLowerCase() === IMDUSD.toLowerCase();
  const [per, held] = await Promise.allSettled([
    call(QUOTER, encodeFunctionData({ abi, functionName: "quoteExactInputSingle", args: [{ poolKey, zeroForOne, exactAmount: 10n ** 18n, hookData: "0x" }] }))
      .then((data) => decodeFunctionResult({ abi, functionName: "quoteExactInputSingle", data })[0] / 10n ** 18n),
    call(TOKEN, encodeFunctionData({ abi, functionName: "balanceOf", args: [DONATE] })).then((data) => decodeFunctionResult({ abi, functionName: "balanceOf", data })),
  ]);
  for (const [name, r] of [["quote", per], ["balance", held]] as const) if (r.status === "rejected") console.log(JSON.stringify({ event: "source_failed", source: `token ${name}`, error: String(r.reason).slice(0, 300) }));
  return {
    per: per.status === "fulfilled" ? (per.value > 0n ? per.value.toString() : null) : old?.per ?? null, // null: one token costs more than one imdUSD
    held: held.status === "fulfilled" ? held.value.toString() : old?.held ?? null,
  };
}
