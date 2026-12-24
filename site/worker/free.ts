// A free order, paid with donations. There is no limit as long as the donations last (the owner, 2026-12-24). The players' wallet
// (FREE_KEY, a Worker secret) signs the same two messages as a visitor's wallet. It holds only a small amount, its Permit2 allowance
// is bounded, and it pays nobody but IMD's own payment address.
import { privateKeyToAccount } from "viem/accounts";
import { type Offer, PRICE, signOrder } from "../shared/x402.ts";
import { openOrder, OrderError, payOrder } from "./orders.ts";

const IMD_PAY_TO = "0x4e0fa57bde726079356537e2f34d671e9f41adbc"; // GET /requests/capabilities, 2026-12-02 and 2026-12-24

/** The arcade's books: which free orders were sent and wait for their payment, and if the donations can pay for another one. */
export interface Purse {
  claim(ticket: string): Promise<{ id: string; token: string } | "busy" | "yours">;
  remember(ticket: string, id: string, token: string): Promise<boolean>; // false: another request was faster
  drop(ticket: string): Promise<void>;
  cannotPay(ticket: string, visitor: string): Promise<{ problem: string; status: number; coin?: string } | null>;
  track(id: string, token: string, free: boolean): Promise<void>;
  untrack(id: string, token: string): Promise<void>;
}

export async function freeOrder(body: Record<string, unknown>, key: string | undefined, visitor: string, purse: Purse) {
  if (!key || !/^0x[0-9a-f]{64}$/.test(key)) throw new OrderError("Free orders are closed right now. You can still pay with your own wallet.");
  // A browser that lost our answer asks again with the same ticket and gets its order, not a second one.
  if (typeof body.ticket !== "string" || !/^[0-9a-f]{32}$/.test(body.ticket)) throw new OrderError("This page is old. Please refresh it and try again.");
  const ticket = body.ticket, claim = await purse.claim(ticket), busy = () => new OrderError("This order is already on its way. One moment please.", undefined, 429);
  if (claim === "busy") throw busy();
  if (claim !== "yours") return claim;
  let offer: Offer, signed: Awaited<ReturnType<typeof signOrder>>;
  try {
    const no = await purse.cannotPay(ticket, visitor);
    if (no) throw new OrderError(no.problem, no.coin, no.status);
    offer = await openOrder(body);
    if (offer.accepted.payTo.toLowerCase() !== IMD_PAY_TO || offer.accepted.amount !== PRICE.toString()) throw new OrderError("IMD changed its price or address, so free orders are closed for now.", offer.accepted);
    const account = privateKeyToAccount(key as `0x${string}`);
    signed = await signOrder(offer, account.address, (m) => {
      const { EIP712Domain: _, ...types } = m.types;
      return account.signTypedData({ ...m, types } as unknown as Parameters<typeof account.signTypedData>[0]);
    });
    if (!(await purse.remember(ticket, offer.id, offer.token))) throw busy();
  } catch (e) { await purse.drop(ticket); throw e; } // nothing was paid
  await purse.track(offer.id, offer.token, true); // from here on only IMD's answer decides if it was paid
  try { await payOrder({ id: offer.id, token: offer.token, ...signed }); } catch (e) {
    if (!(e instanceof OrderError)) throw e;
    await purse.untrack(offer.id, offer.token);
    throw new OrderError("The payment did not go through, so nothing was ordered. Please try again in a few minutes.", e.detail);
  }
  return { id: offer.id, token: offer.token };
}
