// What the players' wallet does on Ethereum by itself: free swaps and wishes for visitors without a wallet, and collecting the 1% of
// each trade for the donation wallet. It holds small amounts, and other contracts may take only what grant() allows them.
import { encodeFunctionData, isAddress, keccak256, parseAbi } from "viem/utils";
import { privateKeyToAccount } from "viem/accounts";
import type { Side } from "../shared/hookplay.ts";
import { gamePool, HOOK, IMDUSD, LAUNCH, LAUNCH_FACTORY, POOL_ID, POOL_MANAGER, poolOf, QUOTER, ROUTER, TOKEN } from "../shared/token.ts";
import { IMD, PERMIT2 } from "../shared/x402.ts";
import { abi as erc20, arrived, balanceCall, gameSwapIn, type Hex, openCall, openedCall, quoteAnswer, quoteCall, type Receipt, routerCall, swappedIn } from "../shared/uniswap.ts";
import { DONATE, type FreeKind } from "../shared/catalog.ts";
import { BAD } from "./board.ts";
import { LINK, OrderError } from "./orders.ts";
import { each, ETHEREUM, rpc } from "./rpc.ts";

const ONE = 10n ** 18n, GWEI = 10n ** 9n;
const MOST_FEE = 300_000_000_000_000n; // 0.0003 ETH: above this network fee a free swap waits for a quieter hour. The hourly brake (MOST_GWEI in pool.ts) counts with it
const CLAIM_FROM = ONE; // collecting costs a network fee, so at least this much must wait, in imdUSD
/** A transaction that was sent. `raw` is the signed text, so that it can be sent again and never a second one instead. */
export interface Pending { hash: string; nonce: number; raw: string | null }
export type Sent = (tx: Pending) => void;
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

const broadcast = (raw: string) => Promise.all(ETHEREUM.map((server) => rpc<Hex>([server], "eth_sendRawTransaction", [raw]).then(() => "", (e) => String(e))));
/** Adds up what one free action really costs in network fees, with its approvals and also when Ethereum refuses it. `sure` turns false when a
 *  receipt does not say it. */
export interface Meter { wei: bigint; sure: boolean }
const HEX = /^0x[0-9a-f]{1,32}$/i;
function read(meter: Meter | undefined, r: Receipt | null) {
  if (!meter) return;
  if (r && HEX.test(r.gasUsed ?? "") && HEX.test(r.effectiveGasPrice ?? "")) meter.wei += BigInt(r.gasUsed!) * BigInt(r.effectiveGasPrice!); else meter.sure = false;
}
/** Signs and sends one transaction. Callers wait in line, so that two never take the same number. `sent` hears the hash
 *  before the transaction leaves. When this throws, no server took it. */
async function send(key: string, to: string, data: Hex, { value = 0n, most = MOST_FEE, sent = () => {} }: { value?: bigint; most?: bigint; sent?: Sent } = {}): Promise<Hex> {
  const account = privateKeyToAccount(key as Hex), from = account.address;
  const [count, gas, block, asked] = await Promise.all([
    ask<Hex>("eth_getTransactionCount", [from, "pending"]), ask<Hex>("eth_estimateGas", [{ from, to, data, value: `0x${value.toString(16)}` }]),
    ask<{ baseFeePerGas: Hex }>("eth_getBlockByNumber", ["latest", false]), ask<Hex>("eth_maxPriorityFeePerGas", []),
  ]);
  const base = BigInt(block.baseFeePerGas), tip = BigInt(asked) < GWEI / 20n ? GWEI / 20n : BigInt(asked) > GWEI / 3n ? GWEI / 3n : BigInt(asked), limit = (BigInt(gas) * 12n) / 10n;
  const cap = most / limit; // the transaction can never cost more than `most`, also when the network gets dearer on the way
  if (cap < base + tip) throw new OrderError("ethereum is expensive right now, so the donations wait. try again later.");
  const raw = await account.signTransaction({ type: "eip1559", chainId: 1, nonce: Number(count), to: to as Hex, data, value, gas: limit, maxFeePerGas: base * 2n + tip < cap ? base * 2n + tip : cap, maxPriorityFeePerGas: tip });
  const hash = keccak256(raw);
  sent({ hash, nonce: Number(count), raw });
  const said = await broadcast(raw);
  // A server that did not answer in time may still have taken it, so only clear refusals count.
  if (said.every((s) => s && !/already known|known transaction|timeout|timed out|aborted/i.test(s))) throw new Error(said.join(" | ").slice(0, 700));
  return hash;
}
/** How a transaction that was sent earlier ended. It fails only when Ethereum refused it, or when two servers say that another one took
 *  its number. Until then it stays open and is sent again as it is, so a second one can never happen beside it. */
export async function outcome(key: string, { hash, nonce, raw }: Pending): Promise<"done" | "failed" | "open"> {
  // The count comes first: a server that has seen the number used, and still has no receipt, knows that this one is dead.
  const counts = await each<Hex>(ETHEREUM, "eth_getTransactionCount", [privateKeyToAccount(key as Hex).address, "latest"]), receipts = await each<Receipt>(ETHEREUM, "eth_getTransactionReceipt", [hash]);
  const receipt = receipts.find((r) => r);
  if (receipt) return receipt.status === "0x1" ? "done" : "failed";
  if (receipts.filter((r, i) => r === null && Number(counts[i] ?? 0) > nonce).length >= Math.min(2, ETHEREUM.length)) return "failed";
  if (raw) await broadcast(raw);
  // Without the signed text (from before 2026-12-25) it cannot be sent again. When two servers do not know it any more, it is gone.
  else if ((await each<unknown>(ETHEREUM, "eth_getTransactionByHash", [hash])).filter((t) => t === null).length >= Math.min(2, ETHEREUM.length)) return "failed";
  return "open";
}
async function receiptOf(hash: Hex, seconds: number): Promise<Receipt | null> {
  for (let i = 0; i < seconds / 3; i++) {
    const r = await rpc<Receipt>(ETHEREUM, "eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  return null;
}

const permit2 = parseAbi(["function allowance(address, address, address) view returns (uint160 amount, uint48 expiration, uint48 nonce)", "function approve(address token, address spender, uint160 amount, uint48 expiration)"]);
/** Lets a contract take up to `full` from the players' wallet when less than `need` is left of what it may take. */
async function grant(key: string, token: string, spender: string, need: bigint, full: bigint, meter?: Meter) {
  const args = [privateKeyToAccount(key as Hex).address, spender as Hex] as const;
  if (BigInt(await call(token, encodeFunctionData({ abi: erc20, functionName: "allowance", args }))) >= need) return;
  await settled(await send(key, token, encodeFunctionData({ abi: erc20, functionName: "approve", args: [spender as Hex, full] })), meter);
}
/** The same for Uniswap's router, which takes tokens through Permit2, for a year. */
async function grantRouter(key: string, token: Hex, need: bigint, full: bigint, meter?: Meter) {
  await grant(key, token, PERMIT2, need, full, meter);
  const me = privateKeyToAccount(key as Hex).address, now = Math.floor(Date.now() / 1000);
  const out = await call(PERMIT2, encodeFunctionData({ abi: permit2, functionName: "allowance", args: [me, token, ROUTER] }));
  if (BigInt(out.slice(0, 66)) >= need && BigInt("0x" + out.slice(66, 130)) > now + 3600) return;
  await settled(await send(key, PERMIT2, encodeFunctionData({ abi: permit2, functionName: "approve", args: [token, ROUTER, full, now + 365 * 86_400] })), meter);
}
async function settled(hash: Hex, meter?: Meter) {
  const receipt = await receiptOf(hash, 90);
  read(meter, receipt);
  if (receipt?.status !== "0x1") throw new OrderError(BUSY, `approval ${hash}`, 503);
  await new Promise((ok) => setTimeout(ok, 3000)); // the other servers learn of the new block a moment later
}
/** IMD's payments may take up to 30 IMD, renewed when `allowed` runs low. */
export const ORDERS_LOW = 5n * ONE;
export const grantOrders = (key: string) => grant(key, IMD, PERMIT2, ORDERS_LOW, 30n * ONE);

/** A swap in our pool that went through, or null for any other transaction: its time, the coin that it sold (left is imdUSD), and the game's pool when it
 *  was made in a game. */
export async function swapOf(hash: string): Promise<{ at: number; who: string; from: Side | null; game: ReturnType<typeof gameSwapIn> } | null> {
  const receipt = await receiptOf(hash as Hex, 9);
  if (!receipt || !swappedIn(receipt, POOL_ID, POOL_MANAGER)) return null;
  const { timestamp } = await ask<{ timestamp: Hex }>("eth_getBlockByNumber", [receipt.blockNumber, false]);
  const who = receipt.from ?? "0x0", from = arrived(receipt, TOKEN, who) > 0n ? "left" : arrived(receipt, IMDUSD, who) > 0n ? "right" : null;
  return { at: Number(timestamp) * 1000, who, from, game: gameSwapIn(receipt, HOOK) };
}

/** Opens the pool of a visitor's game in the arcade's hook (../../hook), unless it is open. */
export async function openPool(key: string, n: number, sent: Sent): Promise<"open" | "sent" | "failed"> {
  const pool = gamePool(n)!;
  if (BigInt(await call(POOL_MANAGER, openedCall(pool))) !== 0n) return "open";
  const receipt = await receiptOf(await send(key, POOL_MANAGER, openCall(pool), { most: 100_000_000_000_000n, sent }), 60);
  return !receipt ? "sent" : receipt.status === "0x1" ? "open" : "failed";
}

export interface Pot { imdusd: string; token: string; eth: string } // units of 10^-18 as text
export interface FreeSwap { hash: string; sure: boolean; paid: string; got: string | null; back: boolean } // not sure: Ethereum still works on it
/** One swap from the pot into the pot, in the token's own pool or in the pool of a game (its number in the hook): `usd` of imdUSD, or as many
 *  DOITFORIMD as that buys. */
export async function freeSwap(key: string, back: boolean, sent?: Sent, meter?: Meter, game?: number | null, usd = ONE): Promise<FreeSwap> {
  const pool = gamePool(game) ?? poolOf(TOKEN), me = privateKeyToAccount(key as Hex).address, [input, output] = back ? [TOKEN, IMDUSD] : [IMDUSD, TOKEN];
  const usdFirst = pool.currency0.toLowerCase() === IMDUSD.toLowerCase(), zeroForOne = back !== usdFirst;
  let hash: Hex, amount: bigint;
  try {
    amount = back ? quoteAnswer(await call(QUOTER, quoteCall(pool, usdFirst, usd))) : usd;
    if (BigInt(await call(input, balanceCall(me))) < amount) throw new OrderError(BUSY, "the pot holds too little", 503);
    await grantRouter(key, input as Hex, amount, back ? 20_000_000n * ONE : 200n * ONE, meter);
    const least = (quoteAnswer(await call(QUOTER, quoteCall(pool, zeroForOne, amount))) * 97n) / 100n;
    hash = await send(key, ROUTER, routerCall(pool, zeroForOne, amount, least, BigInt(Math.floor(Date.now() / 1000) + 600)), { sent });
  } catch (e) { throw e instanceof OrderError ? e : new OrderError(BUSY, String(e).slice(0, 500), 503); }
  const receipt = await receiptOf(hash, 60);
  read(meter, receipt);
  if (receipt && receipt.status !== "0x1") throw new OrderError("the price moved, so ethereum refused the swap. nothing was swapped. please try again.", hash);
  return { hash, sure: !!receipt, paid: amount.toString(), got: receipt ? arrived(receipt, output, me).toString() : null, back };
}

// ── things in other builders' projects that the donations pay for ──
const CHANGEME = "0x23356e4960e00314949049ecf4651bd284294639", TREE = "0xb17540eb2fb03ef710107b5815162463ff017c1f";
const projects = parseAbi([
  "function contribute(string wish, uint256 amount, uint256 maxPrice) returns (uint256, bool)",
  "function buy(uint16 slot, uint8 kind, uint24 color, string wish, address referrer) payable",
]);
const HALF = ONE / 2n, TENTH = ONE / 10n, COLORS = [0xff4b1f, 0xffb64d, 0xff8cb3, 0x9fe0b8, 0xa9b8ff, 0xffe9a8];
/** The visitor's text as the project's contract takes it, or null when it does not fit. It stays public for ever, so it is checked first. */
export function addText(kind: FreeKind, v: unknown): string | null {
  const t = (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim(), low = t.toLowerCase();
  if (BAD.test(t) || BAD.test(t.replace(/\b(\w)[ .-](?=\w\b)/g, "$1")) || LINK.test(t)) return null;
  if (kind === "change") return /^[a-z0-9 .,!?'":;()-]{3,140}$/.test(low) && /[a-z0-9]/.test(low) ? low : null;
  return t.length >= 3 && t.length <= 140 && new TextEncoder().encode(t).length <= 280 && /[\p{L}\p{N}]/u.test(t) && !/[\p{Cc}\p{Cf}\p{Co}<>]/u.test(t.replace(/\u200d/g, "")) ? t : null;
}
export interface FreeAdd { hash: string; sure: boolean; paid: string }
/** Puts one wish into a project and pays for it. The players' wallet is its owner, so anything that it wins goes to the pot. */
export async function freeAdd(key: string, kind: FreeKind, text: string, sent?: Sent, meter?: Meter): Promise<FreeAdd> {
  let hash: Hex, paid: string;
  const refused = (e: unknown) => /revert/i.test(String(e));
  try {
    if (kind === "change") {
      paid = "0.1 IMD";
      await grant(key, IMD, CHANGEME, TENTH, 3n * ONE, meter);
      hash = await send(key, CHANGEME, encodeFunctionData({ abi: projects, functionName: "contribute", args: [text, TENTH, HALF] }), { most: 2_000_000_000_000_000n, sent });
    } else {
      paid = "0.001 ETH";
      const hang = () => send(key, TREE, encodeFunctionData({ abi: projects, functionName: "buy", args: [Math.floor(Math.random() * 10_000), 1, COLORS[Math.floor(Math.random() * COLORS.length)]!, text, "0x0000000000000000000000000000000000000000"] }), { value: ONE / 1000n, sent });
      hash = await hang().catch((e) => { if (refused(e)) return hang(); throw e; }); // the branch may be taken
    }
  } catch (e) {
    if (e instanceof OrderError) throw e;
    throw refused(e) ? new OrderError("the contract did not take this. please try other words.", String(e).slice(0, 500), 409) : new OrderError(BUSY, String(e).slice(0, 500), 503);
  }
  const receipt = await receiptOf(hash, 60);
  read(meter, receipt);
  if (receipt && receipt.status !== "0x1") throw new OrderError("ethereum refused this at the last moment. please try again.", hash);
  return { hash, sure: !!receipt, paid };
}

// ── play to earn ──
const NOT_PLAYERS = [TOKEN, IMDUSD, IMD, PERMIT2, ROUTER, QUOTER, POOL_MANAGER, LAUNCH_FACTORY, DONATE, "0x000000000000000000000000000000000000dead"].map((a) => a.toLowerCase());
/** A player's address in small letters, or null. A typo in an address with capital letters is found by its checksum. */
export function playerAddress(v: unknown): string | null {
  const a = typeof v === "string" ? v.trim() : "", low = a.toLowerCase();
  return isAddress(a) && BigInt(low) > 0xffffn && !NOT_PLAYERS.includes(low) ? low : null;
}
/** Sends DOITFORIMD from the players' wallet to a player. `tokens` is whole DOITFORIMD. */
export async function sendPrize(key: string, to: string, tokens: number, sent?: Sent, meter?: Meter): Promise<{ hash: string; sure: boolean; paid: string }> {
  let hash: Hex;
  try {
    hash = await send(key, TOKEN, encodeFunctionData({ abi: erc20, functionName: "transfer", args: [to as Hex, BigInt(tokens) * ONE] }), { most: 50_000_000_000_000n, sent });
  } catch (e) { throw e instanceof OrderError ? e : new OrderError(BUSY, String(e).slice(0, 500), 503); }
  const receipt = await receiptOf(hash, 60);
  read(meter, receipt);
  if (receipt && receipt.status !== "0x1") throw new OrderError("ethereum refused the payment.", hash);
  return { hash, sure: !!receipt, paid: String(tokens) };
}

const factory = parseAbi(["function claimFees(uint64 launchNumber) returns (uint256 amount0, uint256 amount1)"]);
/** Collects the trading fees of DOITFORIMD when enough wait. The factory itself sends 80% of them, the 1% of each trade, to the donation wallet. */
export async function claimFees(key: string, per: string | null, sent: Sent): Promise<{ hash: string; status: "claimed" | "sent" | "failed"; imdusd: string; token: string } | null> {
  const data = encodeFunctionData({ abi: factory, functionName: "claimFees", args: [BigInt(LAUNCH)] }), out = await call(LAUNCH_FACTORY, data);
  const usdFirst = poolOf(TOKEN).currency0.toLowerCase() === IMDUSD.toLowerCase(), [a, b] = [BigInt(out.slice(0, 66)), BigInt("0x" + out.slice(66, 130))].map((v) => (v * 8n) / 10n) as [bigint, bigint];
  const [imdusd, token] = usdFirst ? [a, b] : [b, a];
  if (imdusd + (per ? token / BigInt(per) : 0n) < CLAIM_FROM) return null;
  const hash = await send(key, LAUNCH_FACTORY, data, { sent }), receipt = await receiptOf(hash, 60), came = (what: string) => (receipt ? arrived(receipt, what, DONATE) : 0n).toString();
  return { hash, status: !receipt ? "sent" : receipt.status === "0x1" ? "claimed" : "failed", imdusd: came(IMDUSD), token: came(TOKEN) };
}
