// Pays for an order from the visitor's wallet, step by step, and opens the order's page when IMD has accepted it.
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ORDER_PRICE } from "./games.ts";
import { type Offer, PRICE, WalletError } from "../shared/x402.ts";
import { useArcade } from "./arcade.tsx";
import { allow, connect, funds, sign } from "./wallet.ts";

export type Kind = "game" | "hook" | "remix" | "level";
export interface Saved { job: string; title: string; kind: Kind; at: number }
const KEY = "imd-orders", PENDING = "imd-order-pending", TICKET = "imd-free-ticket";
const load = <T,>(key: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? none; } catch { return none; } };
const store = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } };
export const savedOrders = () => load<Saved[]>(KEY, []);
interface Pending { id: string; token: string; title: string; kind: Kind }
interface Ticket { ticket: string; title: string; kind: Kind; at: number }

/** A WalletError means that the site or IMD refused, and nothing was taken. Any other error means that the answer was lost. */
async function api<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = (await r.json()) as T & { problem?: string };
  if (r.status >= 500) throw new Error(out.problem ?? String(r.status));
  if (!r.ok || out.problem) throw new WalletError(out.problem ?? "The site did not answer. Please try again.");
  return out;
}

export function usePay() {
  const go = useNavigate();
  const [step, setStep] = useState(""), [error, setError] = useState(""), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  /** Waits until IMD has admitted a paid order. The pending order is kept, so a closed tab loses nothing. */
  async function follow(p: Pending) {
    setStep("Payment sent. IMD is starting the build");
    for (let i = 0; here.current; i++) {
      const s = await api<{ status: string; job: string | null }>("/api/order/status", { id: p.id, token: p.token }).catch(() => null);
      if (s?.job) {
        store(KEY, [{ job: s.job, title: p.title, kind: p.kind, at: Date.now() }, ...savedOrders()].slice(0, 30)); store(PENDING, null);
        return void (here.current && go({ to: "/made/$job", params: { job: s.job } })); // the order is saved, also when the visitor went on
      }
      if (s && ["payment_failed", "expired", "refused"].includes(s.status)) { store(PENDING, null); throw new WalletError("IMD did not complete the payment. Please check your wallet before you try again."); }
      if (i === 60) setStep("This takes longer than usual. Leave the page open or come back later: it continues by itself");
      await new Promise((r) => setTimeout(r, i < 60 ? 4000 : 30_000));
    }
  }
  async function run(work: () => Promise<void>) {
    setError("");
    try { await work(); } catch (e) { setError(e instanceof WalletError ? e.message : "The connection broke. Please try again: a payment that already went through is found first, so you never pay twice."); } finally { setStep(""); }
  }
  /** An order whose payment is not settled yet comes first: its status says if a new payment is needed. */
  const settle = async () => {
    let open = load<Pending | null>(PENDING, null);
    const t = load<Ticket | null>(TICKET, null);
    if (!open && t?.ticket) { // a free order whose answer never came: the site knows it by its ticket, if it was sent
      const sent = await api<{ order: { id: string; token: string } | null }>("/api/order/recall", { ticket: t.ticket });
      if (sent.order) { open = { ...sent.order, title: t.title, kind: t.kind }; store(PENDING, open); }
      if (sent.order || Date.now() - t.at > 180_000) store(TICKET, null);
    }
    if (open) await follow(open);
    return !!open;
  };
  const pay = (kind: Kind, title: string, body: Record<string, unknown>) => run(async () => {
    if (await settle()) return;
    setStep("Open your wallet to connect");
    const account = await connect(), have = await funds(account);
    if (have.balance < PRICE) throw new WalletError(`This wallet holds less than ${ORDER_PRICE} IMD on Ethereum. Add IMD and try again.`);
    setStep("Checking your idea with IMD");
    let offer = await api<Offer>("/api/order", { kind, ...body });
    if (have.allowed < PRICE) {
      setStep(`1 of 3: allow ${ORDER_PRICE} IMD in your wallet, then wait for Ethereum`);
      await allow(account);
      offer = await api<Offer>("/api/order", { kind, ...body }); // a quote lasts 10 minutes, so take a new one after the wait
    }
    setStep("2 of 3: sign the payment in your wallet");
    const signed = await sign(offer, account, () => setStep("3 of 3: sign the order in your wallet"));
    const pending: Pending = { id: offer.id, token: offer.token, title, kind };
    store(PENDING, pending);
    try { await api("/api/order/pay", { id: offer.id, token: offer.token, ...signed }); } catch (e) {
      if (e instanceof WalletError) { store(PENDING, null); throw e; } // refused. A lost answer goes on to the status, so that nobody pays twice
    }
    await follow(pending);
  });
  /** The free order of the day: the shared wallet pays, so the visitor needs no wallet. */
  const free = (kind: Kind, title: string, body: Record<string, unknown>) => run(async () => {
    if (await settle()) return;
    setStep("Checking your idea with IMD, then paying from the players' wallet");
    // The ticket stays until the answer is here, so that a second try after a lost answer finds the first order.
    // An earlier ticket may belong to a try that still runs, so a refusal of this try does not throw it away. settle() does, later.
    const earlier = load<Ticket | null>(TICKET, null);
    const ticket = earlier?.ticket ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (!earlier) store(TICKET, { ticket, title, kind, at: Date.now() } satisfies Ticket);
    const sent = await api<{ id: string; token: string }>("/api/order/free", { kind, ...body, ticket }).catch((e: unknown) => { if (e instanceof WalletError && !earlier) store(TICKET, null); throw e; });
    const pending: Pending = { ...sent, title, kind };
    store(PENDING, pending); store(TICKET, null);
    await follow(pending);
  });
  const resume = () => { if (load<Pending | null>(PENDING, null) || load<Ticket | null>(TICKET, null)) void run(async () => void (await settle())); };
  return { pay, free, resume, step, error, setError };
}

/** Two ways to order: free from the players' wallet while it lasts, or paid from the visitor's own wallet. */
export function PayButtons({ step, error, label, onFree, onPay }: { step: string; error: string; label: string; onFree: () => void; onPay: () => void }) {
  const left = useArcade()?.freeLeft ?? 0;
  return (
    <div className="pay">
      <div>
        {left > 0 && <button type="button" className="button" disabled={!!step} onClick={onFree}>{label} for free</button>}
        <button type="button" className={left > 0 ? "button plain" : "button"} disabled={!!step} onClick={onPay}>{left > 0 ? `Pay ${ORDER_PRICE} IMD from my wallet` : `${label} for ${ORDER_PRICE} IMD`}</button>
      </div>
      {step ? <p role="status">{step}</p> : <p className="hint">{left > 0 ? `Each person gets one free order a day. ${left} left for everybody today.` : "No free orders are left today. New ones come at midnight UTC, as long as there is IMD for players."}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
