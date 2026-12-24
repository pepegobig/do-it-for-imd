// The visitor's wallet: 0.5 IMD on Ethereum, paid straight to IMD (x402 v2, "exact" scheme over Permit2).
import { IMD, type Offer, PERMIT2, PRICE, signOrder, WalletError } from "../shared/x402.ts";

interface Provider { request(a: { method: string; params?: unknown[] }): Promise<unknown> }
const provider = () => {
  const p = (window as { ethereum?: Provider }).ethereum;
  if (!p) throw new WalletError("No wallet found. Install one such as MetaMask, or open this page in your wallet's browser.");
  return p;
};
export async function ask<T>(method: string, params: unknown[] = []): Promise<T> {
  try { return (await provider().request({ method, params })) as T; } catch (e) {
    const { code, message } = e as { code?: number; message?: string };
    throw new WalletError(code === 4001 ? "You closed the wallet window. Nothing was charged." : message?.slice(0, 160) || "Your wallet did not answer.");
  }
}
const pad = (v: string | bigint) => (typeof v === "bigint" ? v.toString(16) : v.toLowerCase().replace(/^0x/, "")).padStart(64, "0");
const read = async (to: string, data: string) => BigInt((await ask<string>("eth_call", [{ to, data }, "latest"])) || "0x0");

/** Connects on Ethereum and returns the address. IMD orders need an ordinary wallet, a swap does not. */
export async function connect(order = true): Promise<string> {
  const [account] = await ask<string[]>("eth_requestAccounts");
  if (!account) throw new WalletError("Your wallet did not share an address.");
  if ((await ask<string>("eth_chainId")) !== "0x1") await ask("wallet_switchEthereumChain", [{ chainId: "0x1" }]);
  if (!order) return account;
  const code = await ask<string>("eth_getCode", [account, "latest"]);
  if (code !== "0x" && !code.startsWith("0xef0100")) throw new WalletError("IMD does not take payments from contract wallets such as a Safe yet. Please use an ordinary wallet.");
  return account;
}
export async function funds(account: string) {
  const [balance, allowed] = await Promise.all([read(IMD, "0x70a08231" + pad(account)), read(IMD, "0xdd62ed3e" + pad(account) + pad(PERMIT2))]);
  return { balance, allowed };
}
/** Allows Permit2 to move exactly one payment. The wallet pays a small network fee in ETH. */
export const allow = (account: string) => sent([{ from: account, to: IMD, data: "0x095ea7b3" + pad(PERMIT2) + pad(PRICE) }]);
export interface Receipt { status: string; logs: { address: string; topics: string[]; data: string }[] }
/** Sends a transaction and waits until Ethereum has it. `keep` gets its hash first, so that a slow transaction is not sent twice. */
export async function sent(params: unknown[], keep?: (hash: string) => void): Promise<Receipt> {
  const hash = await ask<string>("eth_sendTransaction", params);
  keep?.(hash);
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const receipt = await ask<Receipt | null>("eth_getTransactionReceipt", [hash]).catch(() => null); // a failed read is not a failed transaction
    if (receipt) { if (receipt.status === "0x1") return receipt; throw new WalletError("The transaction failed on Ethereum, so nothing was swapped or paid. Please try again."); }
  }
  throw new WalletError("Ethereum is slow right now. Look at the transaction in your wallet before you press the button again.");
}

export const sign = (o: Offer, account: string, onSecond: () => void) =>
  signOrder(o, account, (m, step) => { if (step === 2) onSecond(); return ask<string>("eth_signTypedData_v4", [account, JSON.stringify(m)]); });
