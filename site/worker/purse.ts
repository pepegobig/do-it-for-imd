// What the players' wallet does on Ethereum by itself: free swaps for visitors without a wallet, and collecting the 1% of each trade
// for the donation wallet. It holds small amounts, and the router may take only what .runtime/paywallet/players-wallet.mts allowed.
import { encodeFunctionData, keccak256, parseAbi } from "viem/utils";
import { privateKeyToAccount } from "viem/accounts";
import { IMDUSD, LAUNCH, LAUNCH_FACTORY, poolOf, QUOTER, ROUTER, TOKEN } from "../shared/token.ts";
import { arrived, balanceCall, type Hex, quoteAnswer, quoteCall, type Receipt, routerCall } from "../shared/uniswap.ts";
import { OrderError } from "./orders.ts";
import { ETHEREUM, rpc } from "./rpc.ts";

const ONE = 10n ** 18n, GWEI = 10n ** 9n;
const MOST_FEE = 300_000_000_000_000n; // 0.0003 ETH: above this network fee a free swap waits for a quieter hour
const CLAIM_FROM = ONE; // collecting costs a network fee, so at least this much must wait, in imdUSD
const BUSY = "ethereum does not answer right now. please try again in a minute.";
/** Asks all servers, and once more after a moment: they often limit Cloudflare's addresses for a second or two. */
const ask = async <T>(method: string, params: unknown[]): Promise<T> => {
  try { return await rpc<T>(ETHEREUM, method, params); } catch (e) {
    if (/revert/i.test(String(e))) throw e;
    await new Promise((ok) => setTimeout(ok, 1500));
    return rpc<T>(ETHEREUM, method, params);
  }
};
const call = (to: string, data: Hex) => ask<Hex>("eth_call", [{ to, data }, "latest"]);

/** Signs and sends one transaction. Callers wait in line, so that two never take the same number. `signed` hears the hash before the
 *  transaction leaves. When this throws, no server took it. */
async function send(key: string, to: string, data: Hex, signed: (hash: string) => void = () => {}): Promise<Hex> {
  const account = privateKeyToAccount(key as Hex), from = account.address;
  const [count, gas, block, asked] = await Promise.all([
    ask<Hex>("eth_getTransactionCount", [from, "pending"]), ask<Hex>("eth_estimateGas", [{ from, to, data }]),
    ask<{ baseFeePerGas: Hex }>("eth_getBlockByNumber", ["latest", false]), ask<Hex>("eth_maxPriorityFeePerGas", []),
  ]);
  const base = BigInt(block.baseFeePerGas), tip = BigInt(asked) < GWEI / 20n ? GWEI / 20n : BigInt(asked) > GWEI / 3n ? GWEI / 3n : BigInt(asked), limit = (BigInt(gas) * 12n) / 10n;
  if (BigInt(gas) * (base + tip) > MOST_FEE) throw new OrderError("ethereum is expensive right now, so free swaps wait. try again later.");
  const raw = await account.signTransaction({ type: "eip1559", chainId: 1, nonce: Number(count), to: to as Hex, data, gas: limit, maxFeePerGas: base * 2n + tip, maxPriorityFeePerGas: tip });
  const hash = keccak256(raw);
  signed(hash);
  const said = await Promise.all(ETHEREUM.map((server) => rpc<Hex>([server], "eth_sendRawTransaction", [raw]).then(() => "", (e) => String(e))));
  // A server that did not answer in time may still have taken it, so only clear refusals count.
  if (said.every((s) => s && !/already known|known transaction|timeout|timed out|aborted/i.test(s))) throw new Error(said.join(" | ").slice(0, 700));
  return hash;
}
async function receiptOf(hash: Hex, seconds: number): Promise<Receipt | null> {
  for (let i = 0; i < seconds / 3; i++) {
    const r = await rpc<Receipt>(ETHEREUM, "eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  return null;
}

export interface Pot { imdusd: string; token: string; eth: string } // units of 10^-18 as text
export interface FreeSwap { hash: string; paid: string; got: string | null; back: boolean } // got: null while Ethereum still works on it
/** One swap of 1 imdUSD, or of as many DOITFORIMD as 1 imdUSD buys, from the pot into the pot. `sent` hears the hash before the
 *  transaction leaves. An OrderError with status 503 means that nothing was sent. */
export async function freeSwap(key: string, back: boolean, sent: (hash: string) => void): Promise<FreeSwap> {
  const pool = poolOf(TOKEN), me = privateKeyToAccount(key as Hex).address, [input, output] = back ? [TOKEN, IMDUSD] : [IMDUSD, TOKEN];
  const usdFirst = pool.currency0.toLowerCase() === IMDUSD.toLowerCase(), zeroForOne = back !== usdFirst;
  let hash: Hex, amount: bigint;
  try {
    amount = back ? quoteAnswer(await call(QUOTER, quoteCall(pool, usdFirst, ONE))) : ONE;
    if (BigInt(await call(input, balanceCall(me))) < amount) throw new OrderError(`the pot has no ${back ? "DOITFORIMD" : "imdUSD"} left. turn the arrows around, or donate.`);
    const least = (quoteAnswer(await call(QUOTER, quoteCall(pool, zeroForOne, amount))) * 97n) / 100n;
    hash = await send(key, ROUTER, routerCall(pool, zeroForOne, amount, least, BigInt(Math.floor(Date.now() / 1000) + 600)), sent);
  } catch (e) { throw e instanceof OrderError ? e : new OrderError(BUSY, String(e).slice(0, 500), 503); }
  const receipt = await receiptOf(hash, 60);
  if (receipt && receipt.status !== "0x1") throw new OrderError("the price moved, so ethereum refused the swap. nothing was swapped. please try again.", hash);
  return { hash, paid: amount.toString(), got: receipt ? arrived(receipt, output, me).toString() : null, back };
}

const factory = parseAbi(["function claimFees(uint64 launchNumber) returns (uint256 amount0, uint256 amount1)"]);
/** Collects the trading fees of DOITFORIMD when enough wait. The factory itself sends 80% of them, the 1% of each trade, to the donation wallet. */
export async function claimFees(key: string, per: string | null): Promise<{ hash: string; imdusd: string; token: string } | null> {
  const data = encodeFunctionData({ abi: factory, functionName: "claimFees", args: [BigInt(LAUNCH)] }), out = await call(LAUNCH_FACTORY, data);
  const usdFirst = poolOf(TOKEN).currency0.toLowerCase() === IMDUSD.toLowerCase(), [a, b] = [BigInt(out.slice(0, 66)), BigInt("0x" + out.slice(66, 130))].map((v) => (v * 8n) / 10n) as [bigint, bigint];
  const [imdusd, token] = usdFirst ? [a, b] : [b, a];
  if (imdusd + (per ? token / BigInt(per) : 0n) < CLAIM_FROM) return null;
  const hash = await send(key, LAUNCH_FACTORY, data);
  return { hash, imdusd: imdusd.toString(), token: token.toString() };
}
