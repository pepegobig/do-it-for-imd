// Chooses the username of a wallet (../shared/names.ts). When this browser may not do it alone, the wallet signs a text, for free.
import { shortAddress as short } from "../shared/earn.ts";
import { type Named, nameText } from "../shared/names.ts";
import { player } from "./arcade.tsx";
import { ask } from "./wallet.ts";

type Answer = Partial<Named> & { problem?: string; sign?: boolean };
const post = async (body: object): Promise<Answer> => (await fetch("/api/name", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, player }) })).json();
export const nameNow = async (address: string): Promise<Named | null> => { const out = await post({ address }).catch(() => null); return out && out.mine !== undefined ? { name: out.name ?? null, mine: out.mine, ...(out.fresh ? { fresh: true } : {}) } : null; };

/** Returns what is wrong, or null. `signing` is called before the wallet opens. */
export async function chooseName(address: string, name: string, signing: () => void): Promise<string | null> {
  const out = await post({ address, name });
  if (!out.sign) return out.problem ?? null;
  if (!("ethereum" in window)) return `${out.problem} Open this page in the browser of your wallet to do it.`;
  signing();
  try {
    const [account] = await ask<string[]>("eth_requestAccounts");
    if (account?.toLowerCase() !== address.toLowerCase()) return `Your wallet is open with ${short(account ?? "0x")}. Choose ${short(address)} in it, then try again.`;
    const at = Date.now(), text = `0x${Array.from(new TextEncoder().encode(nameText(address, name, at)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
    return (await post({ address, name, at, signature: await ask<string>("personal_sign", [text, account]) })).problem ?? null;
  } catch (e) { return e instanceof Error ? e.message.replace("Nothing was charged.", "The username did not change.") : "Your wallet did not answer."; }
}
