// Puts the arcade's hook (../../hook) on Ethereum and opens the pools of its games. The address follows from the code, the settings below
// and a salt, so it is known before anything is sent, and it is the same on a fork. Uniswap reads the hook's rights from the last 14
// bits of the address, so the salt is searched until they fit. Build the contract first: forge build (in ../../hook).
//   KEYS_FILE=<key store> node wallet/hook.mts plan        prints the address and the cost, sends nothing
//   … deploy        sends the contract, or says that it is there
//   … open <game>   opens the pool with this number (pool in ../shared/catalog.ts). The Worker opens those of visitors' games by itself
// RPC=<url> uses another server, for a test on a fork. It never prints a key.
import fs from "node:fs";
import { concat, createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, fallback, formatEther, http, keccak256, numberToHex, parseAbi, parseAbiParameters } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { DONATE } from "../shared/catalog.ts";
import { POOL_ID, POOL_MANAGER, poolOf, TOKEN } from "../shared/token.ts";
import { idOf } from "../shared/uniswap.ts";
import { ETHEREUM } from "../worker/rpc.ts";

const PLAYERS = "0xd35Fed78f295Ae87fBf705C1b405C6c14aa31676"; // the players' wallet, which sends the prizes (FREE_WALLET in ../wrangler.jsonc)
const DEPLOYER = "0x4e59b44847b379578588920cA78FbF26c0B4956C"; // the usual CREATE2 deployer, the same on every network
const RIGHTS = 0x2888n; // beforeInitialize, beforeAddLiquidity, beforeSwap, beforeSwapReturnDelta
const DEAR = 3_000_000_000n; // above 3 gwei it waits
const [what = "plan", number] = process.argv.slice(2);

const home = poolOf(TOKEN), KEY = "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }";
const built = JSON.parse(fs.readFileSync(new URL("../../hook/out/ArcadeHook.sol/ArcadeHook.json", import.meta.url), "utf8")) as { bytecode: { object: `0x${string}` } };
const code = concat([built.bytecode.object, encodeAbiParameters(parseAbiParameters(["address, PoolKey, address, address", KEY]), [POOL_MANAGER, home, PLAYERS, DONATE as `0x${string}`])]);
const hash = keccak256(code);
let salt: `0x${string}` = "0x", hook: `0x${string}` = "0x";
for (let i = 0n; ; i++) {
  salt = numberToHex(i, { size: 32 });
  hook = `0x${keccak256(concat(["0xff", DEPLOYER, salt, hash])).slice(26)}`;
  if ((BigInt(hook) & 0x3fffn) === RIGHTS) break;
}

const text = fs.readFileSync(process.env.KEYS_FILE!, "utf8"), at = text.indexOf("## Agent payment wallet"), key = at < 0 ? null : /^- privateKey: (0x[0-9a-f]{64})$/m.exec(text.slice(at));
if (!key) throw new Error("no key of the donation wallet");
const from = privateKeyToAccount(key[1] as `0x${string}`), transport = fallback((process.env.RPC ? [process.env.RPC] : ETHEREUM).map((url) => http(url, { timeout: 15_000 })));
const pub = createPublicClient({ chain: mainnet, transport }), wallet = createWalletClient({ account: from, chain: mainnet, transport });
/** The hook cannot be repaired later, so everything that was fixed at the deployment is read back before a game's pool opens. */
async function check() {
  const abi = parseAbi([KEY, "function homePool() view returns (PoolKey)", "function prizes() view returns (address)", "function donations() view returns (address)", "function poolManager() view returns (address)"]), ask = { address: hook, abi } as const;
  const [pool, prizes, donations, manager] = await Promise.all([pub.readContract({ ...ask, functionName: "homePool" }), pub.readContract({ ...ask, functionName: "prizes" }), pub.readContract({ ...ask, functionName: "donations" }), pub.readContract({ ...ask, functionName: "poolManager" })]);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (!same(idOf(pool), POOL_ID) || !same(prizes, PLAYERS) || !same(donations, DONATE) || !same(manager, POOL_MANAGER)) throw new Error("the hook on Ethereum has other settings");
  console.log(`checked: home pool ${idOf(pool)}, prizes to ${prizes}, donations to ${donations}`);
}
const there = async () => ((await pub.getCode({ address: hook })) ?? "0x") !== "0x";

async function send(name: string, tx: { to: `0x${string}`; data: `0x${string}` }) {
  const [gas, { maxFeePerGas }, held] = await Promise.all([pub.estimateGas({ account: from, ...tx }), pub.estimateFeesPerGas(), pub.getBalance({ address: from.address })]);
  const most = (gas * 12n) / 10n * maxFeePerGas;
  console.log(`${name}: ${gas} gas, at most ${formatEther(most)} ETH of ${formatEther(held)}`);
  if (what === "plan") return;
  if (maxFeePerGas > DEAR) throw new Error("the network fee is too high right now");
  const sent = await wallet.sendTransaction({ ...tx, gas: (gas * 12n) / 10n }), r = await pub.waitForTransactionReceipt({ hash: sent, timeout: 300_000 });
  console.log(`${name}: ${r.status} in block ${r.blockNumber}, ${formatEther(r.gasUsed * r.effectiveGasPrice)} ETH, ${sent}`);
  if (r.status !== "success") process.exitCode = 1;
}

console.log(`hook ${hook}, salt ${BigInt(salt)}, code ${hash}`);
if (what === "open") {
  const game = Number(number);
  if (!Number.isInteger(game) || game < 1 || game > 32_767) throw new Error("a game's number is 1 to 32767");
  if (!(await there())) throw new Error("the hook is not on Ethereum yet");
  await check();
  const key = { ...home, fee: 0, tickSpacing: game, hooks: hook };
  // Anybody may open a game's pool, and it is the same pool then: its price means nothing.
  const slot = keccak256(encodeAbiParameters(parseAbiParameters("bytes32, uint256"), [idOf(key), 6n])), state = await pub.readContract({ address: POOL_MANAGER, abi: parseAbi(["function extsload(bytes32) view returns (bytes32)"]), functionName: "extsload", args: [slot] });
  if (BigInt(state) !== 0n) console.log(`the pool of game ${game} is open: ${idOf(key)}`);
  else await send(`pool of game ${game}`, { to: POOL_MANAGER, data: encodeFunctionData({ abi: parseAbi([KEY, "function initialize(PoolKey key, uint160 sqrtPriceX96) returns (int24)"]), args: [key, 2n ** 96n] }) });
} else if (await there()) { console.log("the hook is on Ethereum"); await check(); }
else await send("hook", { to: DEPLOYER, data: concat([salt, code]) });
