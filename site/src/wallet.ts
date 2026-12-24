// The visitor's wallet: 0.5 IMD on Ethereum, paid straight to IMD (x402 v2, "exact" scheme over Permit2).
import { IMD, type Offer, PERMIT2, PRICE, signOrder, WalletError } from "../shared/x402.ts";

interface Provider { request(a: { method: string; params?: unknown[] }): Promise<unknown> }
const provider = () => {
  const p = (window as { ethereum?: Provider }).ethereum;
  if (!p) throw new WalletError("No wallet found. Install one such as MetaMask, or open this page in your wallet's browser.");
  return p;
};
async function ask<T>(method: string, params: unknown[] = []): Promise<T> {
  try { return (await provider().request({ method, params })) as T; } catch (e) {
    const { code, message } = e as { code?: number; message?: string };
    throw new WalletError(code === 4001 ? "You closed the wallet window. Nothing was charged." : message?.slice(0, 160) || "Your wallet did not answer.");
  }
}
const pad = (v: string | bigint) => (typeof v === "bigint" ? v.toString(16) : v.toLowerCase().replace(/^0x/, "")).padStart(64, "0");
const read = async (to: string, data: string) => BigInt((await ask<string>("eth_call", [{ to, data }, "latest"])) || "0x0");

/** Connects on Ethereum and returns the address. */
export async function connect(): Promise<string> {
  const [account] = await ask<string[]>("eth_requestAccounts");
  if (!account) throw new WalletError("Your wallet did not share an address.");
  if ((await ask<string>("eth_chainId")) !== "0x1") await ask("wallet_switchEthereumChain", [{ chainId: "0x1" }]);
  const code = await ask<string>("eth_getCode", [account, "latest"]);
  if (code !== "0x" && !code.startsWith("0xef0100")) throw new WalletError("IMD does not take payments from contract wallets such as a Safe yet. Please use an ordinary wallet.");
  return account;
}
export async function funds(account: string) {
  const [balance, allowed] = await Promise.all([read(IMD, "0x70a08231" + pad(account)), read(IMD, "0xdd62ed3e" + pad(account) + pad(PERMIT2))]);
  return { balance, allowed };
}
/** Allows Permit2 to move exactly one payment. The wallet pays a small network fee in ETH. */
export async function allow(account: string) {
  const hash = await ask<string>("eth_sendTransaction", [{ from: account, to: IMD, data: "0x095ea7b3" + pad(PERMIT2) + pad(PRICE) }]);
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const receipt = await ask<{ status: string } | null>("eth_getTransactionReceipt", [hash]);
    if (receipt) { if (receipt.status === "0x1") return; throw new WalletError("The approval failed on Ethereum. Please try again."); }
  }
  throw new WalletError("Ethereum is slow right now. When the approval is done, press the button again.");
}

export const sign = (o: Offer, account: string, onSecond: () => void) =>
  signOrder(o, account, (m, step) => { if (step === 2) onSecond(); return ask<string>("eth_signTypedData_v4", [account, JSON.stringify(m)]); });
