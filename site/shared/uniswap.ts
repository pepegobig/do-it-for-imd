// The calls for one swap in a Uniswap v4 pool: the quoter's question and the Universal Router's transaction. The page uses them for a
// visitor's wallet (../src/swap.ts) and the Worker for the free swaps (../worker/purse.ts).
import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, keccak256, pad, parseAbi, parseAbiParameters, toBytes } from "viem/utils";
import type { PoolKey } from "./token.ts";

export type Hex = `0x${string}`;
const KEY = "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }";
export const abi = parseAbi([
  KEY, "struct Quote { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }",
  "function quoteExactInputSingle(Quote params) returns (uint256 amountOut, uint256 gasEstimate)",
  "function balanceOf(address) view returns (uint256)", "function allowance(address, address) view returns (uint256)", "function approve(address, uint256) returns (bool)", "function transfer(address, uint256) returns (bool)",
  "function execute(bytes commands, bytes[] inputs, uint256 deadline) payable",
]);
export const quoteCall = (poolKey: PoolKey, zeroForOne: boolean, exactAmount: bigint, hookData: Hex = "0x") => encodeFunctionData({ abi, functionName: "quoteExactInputSingle", args: [{ poolKey, zeroForOne, exactAmount, hookData }] });
export const quoteAnswer = (data: Hex) => decodeFunctionResult({ abi, functionName: "quoteExactInputSingle", data })[0];
export const balanceCall = (who: string) => encodeFunctionData({ abi, functionName: "balanceOf", args: [who as Hex] });

/** What the arcade's hook learns about a swap: who plays. It is only for the event, and gives no rights. */
export const playerData = (who: Hex): Hex => pad(who, { size: 32 });
const gamesAbi = parseAbi(["function games(bytes32) view returns (uint128 prizes, uint128 donations, uint64 swaps)"]);
/** Uniswap's name for a pool. */
export const idOf = (key: PoolKey): Hex => keccak256(encodeAbiParameters(parseAbiParameters("address, address, uint24, int24, address"), [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks]));
const MANAGER = parseAbi([KEY, "function initialize(PoolKey key, uint160 sqrtPriceX96) returns (int24)", "function extsload(bytes32) view returns (bytes32)"]);
/** Opens a game's pool. Anybody may do it, and the price means nothing, because the hook makes each swap in the token's own pool. */
export const openCall = (key: PoolKey): Hex => encodeFunctionData({ abi: MANAGER, functionName: "initialize", args: [key, 2n ** 96n] });
/** Reads the pool manager's storage for a pool: anything but zero means that it is open. */
export const openedCall = (key: PoolKey): Hex => encodeFunctionData({ abi: MANAGER, functionName: "extsload", args: [keccak256(encodeAbiParameters(parseAbiParameters("bytes32, uint256"), [idOf(key), 6n]))] });
/** What the swaps of a game brought: asks the hook contract about the game's pool. */
export const brought = (key: PoolKey): Hex => encodeFunctionData({ abi: gamesAbi, functionName: "games", args: [idOf(key)] });
const GAME_SWAP = keccak256(toBytes("GameSwap(bytes32,address,bool,uint256,uint256,uint256,uint256)"));
/** The swap in a game's pool that a transaction made, or null: the pool, and if it was a buy. */
export function gameSwapIn({ logs }: Receipt, hook: string): { pool: string; buy: boolean } | null {
  const l = logs.find((l) => l.address.toLowerCase() === hook.toLowerCase() && l.topics[0] === GAME_SWAP);
  return l ? { pool: l.topics[1]!.toLowerCase(), buy: BigInt(l.data.slice(0, 66)) === 1n } : null;
}

/** One exact-input swap that settles all and takes all, after an optional Permit2 permit. It brings at least `least` or it fails. */
export function routerCall(key: PoolKey, zeroForOne: boolean, amount: bigint, least: bigint, deadline: bigint, permit?: Hex, hookData: Hex = "0x"): Hex {
  const [input, output] = zeroForOne ? [key.currency0, key.currency1] : [key.currency1, key.currency0], pair = parseAbiParameters("address, uint256");
  const swap = encodeAbiParameters(parseAbiParameters(["Swap s", "struct Swap { PoolKey poolKey; bool zeroForOne; uint128 amountIn; uint128 amountOutMinimum; bytes hookData; }", KEY]),
    [{ poolKey: key, zeroForOne, amountIn: amount, amountOutMinimum: least, hookData }]);
  const v4 = encodeAbiParameters(parseAbiParameters("bytes, bytes[]"), ["0x060c0f", [swap, encodeAbiParameters(pair, [input, amount]), encodeAbiParameters(pair, [output, least])]]); // SWAP_EXACT_IN_SINGLE, SETTLE_ALL, TAKE_ALL
  // PERMIT2_PERMIT, V4_SWAP. The permit may fail (0x80): when somebody else sent it first, it is already in force.
  return encodeFunctionData({ abi, functionName: "execute", args: permit ? ["0x8a10", [permit, v4], deadline] : ["0x10", [v4], deadline] });
}

const SWAP = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f"; // Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)
/** One pool on the way of a longer swap: the coin that comes out of it, and its settings. ETH is the zero address. */
export interface Hop { intermediateCurrency: Hex; fee: number; tickSpacing: number; hooks: Hex; hookData: Hex }
const HOP = "struct Hop { address intermediateCurrency; uint24 fee; int24 tickSpacing; address hooks; bytes hookData; }";
const pathAbi = parseAbi([HOP, "struct Ask { address exactCurrency; Hop[] path; uint128 exactAmount; }", "function quoteExactInput(Ask params) returns (uint256 amountOut, uint256 gasEstimate)"]);
export const pathQuoteCall = (from: Hex, path: Hop[], exactAmount: bigint) => encodeFunctionData({ abi: pathAbi, functionName: "quoteExactInput", args: [{ exactCurrency: from, path, exactAmount }] });
export const pathQuoteAnswer = (data: Hex) => decodeFunctionResult({ abi: pathAbi, functionName: "quoteExactInput", data })[0];
/** One exact-input swap through several pools. It brings at least `least` or it fails. */
export function pathCall(from: Hex, path: Hop[], amountIn: bigint, amountOutMinimum: bigint, deadline: bigint): Hex {
  const pair = parseAbiParameters("address, uint256"), to = path.at(-1)!.intermediateCurrency;
  const swap = encodeAbiParameters(parseAbiParameters(["Swap s", "struct Swap { address currencyIn; Hop[] path; uint128 amountIn; uint128 amountOutMinimum; }", HOP]), [{ currencyIn: from, path, amountIn, amountOutMinimum }]);
  const v4 = encodeAbiParameters(parseAbiParameters("bytes, bytes[]"), ["0x070c0f", [swap, encodeAbiParameters(pair, [from, amountIn]), encodeAbiParameters(pair, [to, amountOutMinimum])]]); // SWAP_EXACT_IN, SETTLE_ALL, TAKE_ALL
  return encodeFunctionData({ abi, functionName: "execute", args: ["0x10", [v4], deadline] });
}
/** True when the transaction went through and swapped in the pool `id`. */
export const swappedIn = ({ status, logs }: Receipt, id: string, manager: string) =>
  status === "0x1" && logs.some((l) => l.address.toLowerCase() === manager && l.topics[0] === SWAP && l.topics[1]?.toLowerCase() === id);
export const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export interface Receipt { status: string; from?: string; blockNumber: string; gasUsed?: string; effectiveGasPrice?: string; logs: { address: string; topics: string[]; data: string }[] }
/** How much of `token` a transaction brought to `who`. It is in the receipt, so nothing after a confirmed swap can make it look like a failure. */
export const arrived = ({ logs }: Receipt, token: string, who: string) =>
  logs.filter((l) => l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER && BigInt(l.topics[2] ?? 0) === BigInt(who)).reduce((sum, l) => sum + BigInt(l.data), 0n);
