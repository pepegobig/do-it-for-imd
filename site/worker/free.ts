// The free order of the day. The shared wallet (FREE_KEY, a Worker secret) signs the same two messages as a visitor's wallet.
// It holds only a small amount, its Permit2 allowance is bounded, and it pays nobody but IMD's own payment address.
import { privateKeyToAccount } from "viem/accounts";
import { type Offer, PRICE, signOrder } from "../shared/x402.ts";
import { openOrder, OrderError, payOrder } from "./orders.ts";

const IMD_PAY_TO = "0x4e0fa57bde726079356537e2f34d671e9f41adbc"; // GET /requests/capabilities, 2026-12-02 and 2026-12-24

/** The arcade's books: who used the free order today, and which orders are waiting for their payment. */
export interface Purse {
  recall(ticket: string): Promise<{ id: string; token: string } | null>;
  remember(ticket: string, id: string, token: string): Promise<void>;
  reserve(visitor: string): Promise<{ problem: string } | { slot: number }>;
  release(slot: number): Promise<void>;
  track(id: string, token: string, slot: number | null): Promise<void>;
  untrack(id: string, token: string): Promise<void>; // also gives the free order back
}

export async function freeOrder(body: Record<string, unknown>, key: string | undefined, visitor: string, purse: Purse) {
  if (!key || !/^0x[0-9a-f]{64}$/.test(key)) throw new OrderError("Free orders are closed right now. You can still pay with your own wallet.");
  // A browser that lost our answer asks again with the same ticket and gets its order, not a second one.
  const ticket = typeof body.ticket === "string" && /^[0-9a-f]{32}$/.test(body.ticket) ? body.ticket : null, sent = ticket && (await purse.recall(ticket));
  if (sent) return sent;
  const slot = await purse.reserve(visitor);
  if ("problem" in slot) throw new OrderError(slot.problem);
  let offer: Offer, signed: Awaited<ReturnType<typeof signOrder>>;
  try {
    offer = await openOrder(body);
    if (offer.accepted.payTo.toLowerCase() !== IMD_PAY_TO || offer.accepted.amount !== PRICE.toString()) throw new OrderError("IMD changed its price or address, so free orders are closed for now.", offer.accepted);
    const account = privateKeyToAccount(key as `0x${string}`);
    signed = await signOrder(offer, account.address, (m) => {
      const { EIP712Domain: _, ...types } = m.types;
      return account.signTypedData({ ...m, types } as unknown as Parameters<typeof account.signTypedData>[0]);
    });
  } catch (e) { await purse.release(slot.slot); throw e; } // nothing was sent, so the visitor keeps the free order
  if (ticket) await purse.remember(ticket, offer.id, offer.token);
  await purse.track(offer.id, offer.token, slot.slot); // from here on only IMD's answer decides if the free order is used
  try { await payOrder({ id: offer.id, token: offer.token, ...signed }); } catch (e) {
    if (!(e instanceof OrderError)) throw e;
    await purse.untrack(offer.id, offer.token);
    throw new OrderError("The free order did not go through, so you still have it. Please try again in a few minutes.", e.detail);
  }
  return { id: offer.id, token: offer.token };
}
