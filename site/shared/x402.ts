// The two messages that pay IMD for one order (x402 v2, "exact" scheme over Permit2). The first allows exactly this payment.
// The second ties it to exactly this quote. The visitor's wallet signs them in the browser, the free-order wallet on the server.
export const IMD = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7";
export const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const SPENDER = "0x402085c248EeA27D92E8b30b2C58ed07f9E20001"; // x402's Permit2 proxy for exact payments
export const PRICE = 500_000_000_000_000_000n; // 0.5 IMD. A quote above this is refused.

export interface Offer {
  id: string; token: string; resourceUrl: string; requesterScopeHash: string; resource?: { url: string; description?: string; mimeType?: string };
  accepted: { scheme: string; network: string; asset: string; amount: string; payTo: string; maxTimeoutSeconds: number; extra?: Record<string, unknown> };
  quote: { id: string; quoteHash: string; action: string; expiresAt: number; payment: { network: string; asset: string; amount: string; payTo: string } };
}
export class WalletError extends Error {}

/** IMD's canonical JSON: keys sorted, no spaces, whole numbers only. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  if (typeof v === "number" && !Number.isInteger(v)) throw new Error("not a whole number");
  return JSON.stringify(v);
}
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const fields = (list: string) => list.split(",").map((f) => { const [type, name] = f.trim().split(" "); return { name: name!, type: type! }; });

/** The two messages, built apart from the wallet so that they can be tested. */
export function permitMessage(o: Offer, from: string, now = Math.floor(Date.now() / 1000), nonce = BigInt("0x" + Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join(""))) {
  const a = o.accepted, p = o.quote.payment;
  if (a.scheme !== "exact" || a.network !== "eip155:1" || a.asset.toLowerCase() !== IMD || BigInt(a.amount) > PRICE || a.amount !== p.amount || a.payTo.toLowerCase() !== p.payTo.toLowerCase())
    throw new WalletError("IMD asked for a payment we do not expect, so we stopped here. Nothing was charged.");
  const authorization = {
    from, permitted: { token: a.asset, amount: a.amount }, spender: SPENDER, nonce: nonce.toString(),
    deadline: String(Math.min(now + a.maxTimeoutSeconds, o.quote.expiresAt - 5)), witness: { to: a.payTo, validAfter: "0" },
  };
  const { from: _, ...message } = authorization;
  return { authorization, data: {
    types: {
      EIP712Domain: fields("string name,uint256 chainId,address verifyingContract"),
      PermitWitnessTransferFrom: fields("TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline,Witness witness"),
      TokenPermissions: fields("address token,uint256 amount"), Witness: fields("address to,uint256 validAfter"),
    },
    domain: { name: "Permit2", chainId: 1, verifyingContract: PERMIT2 }, primaryType: "PermitWitnessTransferFrom", message,
  } };
}
export async function approvalMessage(o: Offer, payment: unknown) {
  const q = o.quote;
  return {
    types: {
      EIP712Domain: fields("string name,string version,uint256 chainId"),
      QuoteApproval: fields("string resource,bytes32 requesterScopeHash,string quoteId,bytes32 quoteHash,bytes32 paymentHash,string action,address asset,uint256 amount,address payTo,uint256 expiresAt"),
    },
    domain: { name: "IdentityMD Paid Action", version: "1", chainId: 1 }, primaryType: "QuoteApproval",
    message: {
      resource: o.resourceUrl, requesterScopeHash: "0x" + o.requesterScopeHash, quoteId: q.id, quoteHash: "0x" + q.quoteHash, paymentHash: "0x" + (await sha256(canonical(payment))),
      action: q.action, asset: q.payment.asset, amount: q.payment.amount, payTo: q.payment.payTo, expiresAt: String(q.expiresAt),
    },
  };
}
type Message = Awaited<ReturnType<typeof approvalMessage>> | ReturnType<typeof permitMessage>["data"];
/** Signs both messages with `sign` and returns what IMD needs. */
export async function signOrder(o: Offer, from: string, sign: (m: Message, step: 1 | 2) => Promise<string>) {
  const { authorization, data } = permitMessage(o, from);
  const signature = await sign(data, 1);
  const payment = { x402Version: 2, ...(o.resource ? { resource: o.resource } : {}), accepted: o.accepted, payload: { signature, permit2Authorization: authorization } };
  return { quoteSignature: await sign(await approvalMessage(o, payment), 2), payment: JSON.stringify(payment) };
}
