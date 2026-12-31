// Swaps imdUSD and DOITFORIMD in their Uniswap v4 pool, from the visitor's wallet through Uniswap's Universal Router. The router
// may take exactly this swap's amount, by a Permit2 signature that ends after 20 minutes. Loaded only when somebody swaps.
import { makeGolden } from "./golden.ts";
import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, parseAbi, parseAbiParameters } from "viem/utils";
import { abi, arrived, balanceCall, type Hex, playerData, quoteAnswer, quoteCall, type Receipt, routerCall } from "../shared/uniswap.ts";
import { IMDUSD, type PoolKey, poolOf, QUOTER, ROUTER } from "../shared/token.ts";
import { PERMIT2, WalletError } from "../shared/x402.ts";
import { ask, connect, sent } from "./wallet.ts";

const permit2 = parseAbi(["function allowance(address, address, address) view returns (uint160 amount, uint48 expiration, uint48 nonce)"]);
const SLIPPAGE_BPS = 300n; // the pool is small, and other swaps may come first
const APPROVE_TIMES = 20n; // one approval covers this many swaps of the same size

const call = (to: string, data: Hex, from?: string) => ask<Hex>("eth_call", [{ to, data, ...(from ? { from } : {}) }, "latest"]);
const balanceOf = async (token: string, who: Hex) => decodeFunctionResult({ abi, functionName: "balanceOf", data: await call(token, balanceCall(who)) });

export const quote = async (key: PoolKey, zeroForOne: boolean, amount: bigint) => quoteAnswer(await call(QUOTER, quoteCall(key, zeroForOne, amount)));
/** The router's first command: Permit2 lets it take exactly this swap's amount. */
const permitInput = (token: string, amount: bigint, until: number, nonce: number, signature: Hex) =>
  encodeAbiParameters(parseAbiParameters(["Permit p, bytes signature", "struct Details { address token; uint160 amount; uint48 expiration; uint48 nonce; }", "struct Permit { Details details; address spender; uint256 sigDeadline; }"]),
    [{ details: { token: token as Hex, amount, expiration: until, nonce }, spender: ROUTER, sigDeadline: BigInt(until) }, signature]);

const names = (list: string) => list.split(",").map((f) => { const [type, name] = f.trim().split(" "); return { name: name!, type: type! }; });
const permitMessage = (token: string, amount: bigint, expiration: number, nonce: number, deadline: bigint) => ({
  types: {
    EIP712Domain: names("string name,uint256 chainId,address verifyingContract"), PermitDetails: names("address token,uint160 amount,uint48 expiration,uint48 nonce"),
    PermitSingle: names("PermitDetails details,address spender,uint256 sigDeadline"),
  },
  domain: { name: "Permit2", chainId: 1, verifyingContract: PERMIT2 }, primaryType: "PermitSingle",
  message: { details: { token, amount: amount.toString(), expiration: String(expiration), nonce: String(nonce) }, spender: ROUTER, sigDeadline: deadline.toString() },
});

const LAST = "imd-swaps", VALID_S = 1200; // the router takes a swap for 20 minutes
interface Last { hash: string; account: Hex; output: string; until: number }
/** Swaps that were sent and whose end nobody has seen. Several tabs may each have one. */
const open = (): Last[] => { try { return (JSON.parse(localStorage.getItem(LAST) ?? "[]") as Last[]) ?? []; } catch { return []; } };
const save = (list: Last[]) => { try { localStorage.setItem(LAST, JSON.stringify(list)); } catch { /* private window */ } };
const forget = (hash: string) => save(open().filter((l) => l.hash !== hash));
/** Tells the counter about a swap that went through. The site checks it on Ethereum. It is only for fun, so a failure is silent. */
const count = (hash: string) => fetch("/api/click", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hash }) }).then(makeGolden, makeGolden); // and a real swap makes the door on the front page golden
/** A swap that was sent earlier, in any tab, also before a reload. It must be settled before a new one. */
export async function lastSwap(): Promise<{ got: bigint; token: string } | null> {
  if (open().length) await connect(false); // the wallet must look on Ethereum
  for (const last of open()) {
    const receipt = await ask<Receipt | null>("eth_getTransactionReceipt", [last.hash]);
    // After its deadline, with ten minutes to spare, the router would refuse the swap, so it cannot happen any more.
    if (!receipt && Date.now() / 1000 < last.until + 600) throw new WalletError("your last swap still waits for Ethereum. look in your wallet, and try again in a minute.");
    forget(last.hash);
    if (receipt?.status === "0x1") await count(last.hash);
    if (receipt?.status === "0x1") return { got: arrived(receipt, last.output, last.account), token: last.output };
  }
  return null;
}

/** The swap would bring clearly less than the visitor saw. `now` is what it brings at this moment. */
export class PriceMoved extends WalletError { readonly now: bigint; constructor(now: bigint) { super("the price moved."); this.now = now; } }

/** Swaps `amount` (18 decimals) and returns how much arrived. `seen` is the estimate on the page: the swap brings at least 97% of
 *  it, or of the pool's present answer when that is more, or it does not happen. `say` tells the visitor what the wallet asks for. `game` is the pool of a game with the arcade's hook. */
export async function swap(token: string, sell: boolean, amount: bigint, seen: bigint | null, say: (step: string) => void, game?: PoolKey): Promise<bigint> {
  const key = game ?? poolOf(token), [input, output, name] = sell ? [token, IMDUSD, "$DOITFORIMD"] : [IMDUSD, token, "$imdUSD"], zeroForOne = key.currency0.toLowerCase() === input.toLowerCase();
  say("open your wallet to connect");
  const account = (await connect(false)) as Hex;
  if ((await balanceOf(input, account)) < amount) throw new WalletError(`this wallet does not hold that much ${name} on Ethereum.`);
  const now = await quote(key, zeroForOne, amount), share = (v: bigint) => (v * (10_000n - SLIPPAGE_BPS)) / 10_000n;
  if (share(now) === 0n) throw new WalletError("that is too little to swap.");
  if (seen === null || now < share(seen)) throw new PriceMoved(now); // show the real number before the wallet opens
  const least = share(seen > now ? seen : now);
  const approved = decodeFunctionResult({ abi, functionName: "allowance", data: await call(input, encodeFunctionData({ abi, functionName: "allowance", args: [account, PERMIT2] })) });
  if (approved < amount) {
    say(`first time: allow ${name} in your wallet, then wait for Ethereum`);
    await sent([{ from: account, to: input, data: encodeFunctionData({ abi, functionName: "approve", args: [PERMIT2, amount * APPROVE_TIMES] }) }]);
  }
  const [, , nonce] = decodeFunctionResult({ abi: permit2, functionName: "allowance", data: await call(PERMIT2, encodeFunctionData({ abi: permit2, functionName: "allowance", args: [account, input as Hex, ROUTER] })) });
  const until = Math.floor(Date.now() / 1000) + VALID_S;
  say("sign the swap in your wallet");
  const signature = await ask<Hex>("eth_signTypedData_v4", [account, JSON.stringify(permitMessage(input, amount, until, nonce, BigInt(until)))]);
  const data = routerCall(key, zeroForOne, amount, least, BigInt(until), permitInput(input, amount, until, nonce, signature), game ? playerData(account) : "0x");
  try { await call(ROUTER, data, account); } catch { throw new WalletError("the price moved while you signed, so nothing was swapped. please try again."); } // before it costs gas
  say("confirm the swap in your wallet, then wait for Ethereum");
  let hash = "";
  const receipt = await sent([{ from: account, to: ROUTER, data }], (h) => { hash = h; save([...open(), { hash, account, output, until }]); });
  forget(hash);
  await count(hash);
  return arrived(receipt, output, account);
}
