// Lends the visitor's wallet to the game in the frame, within the rules of shared/wallet-rules.ts. The wallet sees this site, so the
// visitor connects once for all games, and the wallet still asks before each transaction.
import { type Game, frameUrl } from "../shared/catalog.ts";
import { isRead, plain, refusalOf, ROBINHOOD_CHAIN, WALLET_RULES, type WalletRule } from "../shared/wallet-rules.ts";

interface Provider { request(a: { method: string; params?: unknown[] }): Promise<unknown>; on?(k: string, f: (v: unknown) => void): void; removeListener?(k: string, f: (v: unknown) => void): void }
const browserWallet = () => (window as { ethereum?: Provider }).ethereum;
const problem = (message: string, code: number) => Object.assign(new Error(message), { code });
const chainHex = (rule: WalletRule) => "0x" + rule.chain.toString(16);

async function answer(rule: WalletRule, method: string, params: unknown[]): Promise<unknown> {
  const wallet = browserWallet();
  if (!wallet) { if (method === "eth_accounts") return []; throw problem("No wallet found. Install one such as MetaMask, or open this site in your wallet's browser.", 4900); }
  const accounts = async () => (await wallet.request({ method: "eth_accounts" })) as string[];
  /** Puts the wallet on the game's chain, and adds Robinhood Chain when the wallet does not know it. */
  async function rightChain() {
    const there = async () => ((await wallet!.request({ method: "eth_chainId" })) as string).toLowerCase() === chainHex(rule);
    const turn = () => wallet!.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex(rule) }] });
    if (await there()) return;
    try { await turn(); } catch (e) {
      const x = e as { code?: number; data?: { originalError?: { code?: number } } };
      if (rule.chain !== 4663 || (x.code ?? x.data?.originalError?.code) !== 4902 && x.data?.originalError?.code !== 4902) throw e;
      await wallet!.request({ method: "wallet_addEthereumChain", params: [ROBINHOOD_CHAIN] });
      if (!(await there())) await turn(); // a wallet may add a network without changing to it
    }
    for (let i = 0; !(await there()); i++) { // some wallets change a moment after they answer
      if (i === 4) throw problem("Your wallet is still on another network. Change it there and try again.", 4901);
      await new Promise((ok) => setTimeout(ok, 300));
    }
  }
  if (isRead(method)) return wallet.request({ method, params });
  switch (method) {
    case "eth_requestAccounts": return wallet.request({ method });
    case "wallet_requestPermissions": case "wallet_getPermissions": {
      const list = method === "wallet_getPermissions" ? await accounts() : ((await wallet.request({ method: "eth_requestAccounts" })) as string[]);
      return list.length ? [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: list }] }] : [];
    }
    case "wallet_revokePermissions": return null; // the visitor stays connected to this site
    case "wallet_switchEthereumChain": case "wallet_addEthereumChain": {
      const want = String((params[0] as { chainId?: unknown } | undefined)?.chainId ?? "").toLowerCase();
      if (want !== chainHex(rule)) throw problem("This game may not change to that network.", 4902);
      await rightChain();
      return null;
    }
    case "eth_sendTransaction": case "wallet_sendCalls": {
      const first = (params[0] ?? {}) as Record<string, unknown>, calls = method === "eth_sendTransaction" ? [first] : Array.isArray(first.calls) ? first.calls : [];
      const why = refusalOf(rule, calls);
      if (why) throw problem(why, 4100);
      const mine = (await accounts()).map((a) => a.toLowerCase());
      if (!mine.includes(String(first.from).toLowerCase())) throw problem("Connect your wallet first.", 4100);
      if (first.chainId !== undefined && Number(first.chainId) !== rule.chain) throw problem("This game may not use that network.", 4100);
      await rightChain();
      const own = method === "eth_sendTransaction" ? { ...plain(first), chainId: chainHex(rule) }
        : { version: first.version, id: first.id, from: first.from, chainId: chainHex(rule), atomicRequired: first.atomicRequired, calls: calls.map(plain) };
      return wallet.request({ method, params: [JSON.parse(JSON.stringify(own))] });
    }
    default: throw problem("This game may not do that with your wallet.", 4200);
  }
}

/** Answers the wallet requests of the game in `frame` until the returned function is called. */
export function lendWallet(frame: HTMLIFrameElement, game: Game): () => void {
  const rule = WALLET_RULES[game.id];
  if (!rule) return () => {};
  const origin = new URL(frameUrl(game), location.href).origin, wallet = browserWallet();
  let busy = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const told: { accountsChanged?: string; chainChanged?: string } = {}; // what the game knows. A change that its own request caused is no news to it
  const post = (m: Record<string, unknown>) => frame.contentWindow?.postMessage({ imdWallet: 1, ...m }, origin);
  const learn = (method: string, params: unknown[], result: unknown) => {
    if (method === "eth_requestAccounts" || method === "eth_accounts") told.accountsChanged = JSON.stringify(result);
    if (method === "eth_chainId") told.chainChanged = JSON.stringify(result);
    if (/^wallet_(switch|add)EthereumChain$/.test(method)) told.chainChanged = JSON.stringify((params[0] as { chainId: string }).chainId.toLowerCase());
  };
  async function news() {
    if (busy || !wallet) return;
    for (const [event, method] of [["accountsChanged", "eth_accounts"], ["chainChanged", "eth_chainId"]] as const) {
      const now = await wallet.request({ method }).catch(() => undefined), text = JSON.stringify(now);
      if (now === undefined || told[event] === undefined || told[event]!.toLowerCase() === text.toLowerCase()) continue;
      told[event] = text; post({ event, value: now });
    }
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(() => void news(), 400); };
  async function onMessage(e: MessageEvent) {
    const d = e.data as { imdWallet?: unknown; id?: unknown; method?: unknown; params?: unknown } | null;
    if (e.source !== frame.contentWindow || e.origin !== origin || d?.imdWallet !== 1 || typeof d.id !== "number" || typeof d.method !== "string") return;
    const params = Array.isArray(d.params) ? d.params : [];
    busy++;
    try { const result = await answer(rule!, d.method, params); learn(d.method, params, result); post({ id: d.id, result }); } catch (x) {
      const { message, code } = x as { message?: string; code?: number };
      post({ id: d.id, error: { message: code === -32002 ? "Your wallet is still waiting for an answer. Open it, then try again." : String(message ?? "Your wallet did not answer.").slice(0, 300), code: typeof code === "number" ? code : -32603 } });
    } finally { busy--; later(); }
  }
  window.addEventListener("message", onMessage);
  wallet?.on?.("accountsChanged", later); wallet?.on?.("chainChanged", later);
  return () => { window.removeEventListener("message", onMessage); wallet?.removeListener?.("accountsChanged", later); wallet?.removeListener?.("chainChanged", later); clearTimeout(timer); };
}
