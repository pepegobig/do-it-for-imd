// One wallet for the whole site. The site connects to the visitor's wallet, and a game in a frame asks the site (bridge-client.ts in
// the frame, src/bridge.ts on the site). These rules say what a game may ask for: only its own contracts on its own chain. So a
// game page that somebody changes or breaks into still cannot reach for anything else in the wallet.
export interface WalletRule {
  chain: number;
  contracts: string[]; // the game's own contracts: the wallet may call them
  tokens: string[]; // ERC-20s that the game takes: the wallet may approve them for the contracts above, and nothing else
  gift?: bigint; // the most ETH that a plain transfer may move (Swarm Derby fills its quick-swing key)
}
const IMD = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7";
export const WALLET_RULES: Record<string, WalletRule> = {
  "swarm-derby": { chain: 4663, contracts: ["0x53d9aa0b925c5148bcc5f98f394872687f4c831c", "0x9794943b691c76be4247f252adc920d9c33ee8ca"], tokens: ["0x5f7bb59365ce557c26dbcaa4ee9d39a4b95b7127"], gift: 2_000_000_000_000_000n },
  "pepes-armed": { chain: 1, contracts: [], tokens: [] }, // reads balances only
  swarmvent: { chain: 1, contracts: ["0xa6c835f3791bea91820267155e1291b752128376"], tokens: [IMD] },
  changeme: { chain: 1, contracts: ["0x23356e4960e00314949049ecf4651bd284294639"], tokens: [IMD] },
  "christmas-tree": { chain: 1, contracts: ["0xb17540eb2fb03ef710107b5815162463ff017c1f"], tokens: [] },
};
/** The one network that a game may add to the wallet. Its details come from here, never from the game. */
export const ROBINHOOD_CHAIN = { chainId: "0x1237", chainName: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"], blockExplorerUrls: ["https://robinhoodchain.blockscout.com"] };

const READS = new Set(["eth_accounts", "eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_feeHistory", "eth_getBalance", "eth_getCode",
  "eth_getStorageAt", "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionReceipt", "eth_getTransactionByHash", "eth_getTransactionCount", "eth_getLogs", "wallet_getCapabilities", "wallet_getCallsStatus"]);
export const isRead = (method: string) => READS.has(method);

const APPROVE = "0x095ea7b3";
const hex = (v: unknown) => (typeof v === "string" && /^0x[0-9a-fA-F]*$/.test(v) ? v.toLowerCase() : null);
/** The transaction without anything that a game does not need to choose: the wallet sets the fees, and no other kind of transaction fits. */
export function plain(call: unknown): Record<string, unknown> {
  const c = (call ?? {}) as Record<string, unknown>;
  return Object.fromEntries(["from", "to", "data", "input", "value", "gas"].filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
}
/** Why these calls are not allowed together, or null when they are. A plain transfer comes alone, so a list cannot add up to more. */
export const refusalOf = (rule: WalletRule, calls: unknown[]): string | null =>
  !calls.length ? "This transaction is not complete." : calls.map((c) => refusal(rule, c)).find(Boolean) ?? (calls.length > 1 && calls.some((c) => !rule.contracts.includes(String((c as { to?: unknown }).to).toLowerCase()) && !rule.tokens.includes(String((c as { to?: unknown }).to).toLowerCase())) ? "This game may send only one plain transfer at a time." : null);
/** Why this call is not allowed, or null when it is. `call` is a transaction of eth_sendTransaction or an item of wallet_sendCalls. */
export function refusal(rule: WalletRule, call: unknown): string | null {
  const c = (call ?? {}) as Record<string, unknown>, to = hex(c.to), data = hex(c.data ?? c.input ?? "0x"), value = hex(c.value ?? "0x0");
  if (!to || to.length !== 42 || data === null || value === null || (c.data !== undefined && c.input !== undefined && c.data !== c.input)) return "This transaction is not complete.";
  if (rule.contracts.includes(to)) return null;
  if (rule.tokens.includes(to)) {
    const spender = "0x" + data.slice(34, 74);
    return data.length === 138 && data.startsWith(APPROVE) && /^0{24}$/.test(data.slice(10, 34)) && rule.contracts.includes(spender) && BigInt(value === "0x" ? 0 : value) === 0n ? null : "This game may only allow its own contract to take this token.";
  }
  if (rule.gift && data === "0x" && BigInt(value === "0x" ? 0 : value) <= rule.gift) return null;
  return "This game may only use its own contracts, so the site stopped this.";
}
