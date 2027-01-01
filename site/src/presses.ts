// The two kinds of swaps that a visitor can make: free ones, which the donations pay for, and ones with own coins.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { TOKEN } from "../shared/token.ts";
import type { Side } from "../shared/hookplay.ts";
import type { Toy } from "../shared/toys.ts";
import { WalletError } from "../shared/x402.ts";
import { pressEnded, pressId, useArcade } from "./arcade.tsx";
import { needMore } from "./more.tsx";

const ONE = 10n ** 18n, SAYS = ["that's the whole game.", "again? respect.", "you are very good at this.", "professional button clicker."];
/** "1.5" -> units of 10^-18, or null when it is not a positive amount. */
export const units = (v: string) => { const m = /^(\d{1,12})(?:\.(\d{1,18}))?$/.exec(v.trim()); const n = m ? BigInt(m[1]!) * ONE + BigInt((m[2] ?? "").padEnd(18, "0")) : 0n; return n > 0n ? n : null; };
export const nice = (v: bigint) => { const n = Number(v) / 1e18; return n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 }); };

export interface Pressed { ok: boolean; note: string; link: string; /** the same press can be sent again in a moment */ wait: boolean }
/** One free swap: a hit on the ping-pong ball, or a turn of a toy. What comes back stays in the pot, and no wallet is needed. */
export async function freePress(what: "hit" | Toy | (string & {})): Promise<Pressed> {
  const no = (note: string, wait = false): Pressed => ({ ok: false, note, link: "", wait });
  try {
    const id = pressId(what);
    const r = await fetch("/api/swap/free", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(what === "hit" ? { id } : { id, toy: what }) });
    const out = (await r.json()) as { problem?: string; coin?: string; hash?: string; sure?: boolean; paid?: string; got?: string | null; back?: boolean };
    const [gave, took] = out.back ? ["$DOITFORIMD", "$imdUSD"] : ["$imdUSD", "$DOITFORIMD"]; // the pot swaps the way that it can pay for
    pressEnded(id, r.status, out.sure);
    if (r.status === 402 && what !== "door") needMore(out.coin ?? "$imdUSD");
    if (!r.ok || !out.hash) return no((out.problem ?? "that did not work. please try again.").replace(/^\w/, (c) => c.toLowerCase()), r.status === 429);
    return { ok: true, wait: false, link: `https://etherscan.io/tx/${out.hash}`, note: out.got ? `swapped ${nice(BigInt(out.paid!))} ${gave} for ${nice(BigInt(out.got))} ${took}.` : out.sure ? "your last one went through. do it again." : "your swap is on its way. ethereum is slow right now." };
  } catch { return no("the connection broke. press again: a swap that went through is found first."); }
}

/** A swap with the visitor's own coins. When they come from the ball's side, the Worker makes them a golden smash (/api/click). */
export function useOwnSwap(say: (note: string) => void, finished?: () => void) {
  const state = useArcade(), client = useQueryClient(), [back, setBack] = useState(false), [amount, setAmount] = useState("1"), [busy, setBusy] = useState(false), [done, setDone] = useState(0);
  const [real, setReal] = useState<bigint | null>(null); // the pool's own answer for this amount, after a first press
  const [from, to] = back ? ["$DOITFORIMD", "$imdUSD"] : ["$imdUSD", "$DOITFORIMD"], per = state?.tokensPerImdusd ?? null, value = units(amount);
  const about = real ?? (per && value ? (back ? value / BigInt(per) : value * BigInt(per)) : null);
  function turn(next = !back) { setBack(next); say(""); setReal(null); setAmount(next ? per ?? "50000" : "1"); }
  async function press() {
    if (busy) return;
    if (!value) return say("type an amount first, for example 1.");
    setBusy(true);
    try {
      const { swap, lastSwap, PriceMoved } = await import("./swap.ts"), last = await lastSwap();
      if (last) { say(`your last swap went through: you got ${nice(last.got)} ${last.token === TOKEN ? "$DOITFORIMD" : "$imdUSD"}. press again for another one.`); return finished?.(); }
      const got = await swap(TOKEN, back, value, about, say).catch((e: unknown) => {
        if (!(e instanceof PriceMoved)) throw e;
        setReal(e.now); say(`for this amount you get about ${nice(e.now)} ${to}. press again to swap.`);
        return null;
      });
      if (got === null) return;
      say(`you got ${nice(got)} ${to}. ${SAYS[done % SAYS.length]}`); setDone(done + 1); setReal(null); finished?.();
    } catch (e) { say(e instanceof WalletError ? e.message : "that did not work. look in your wallet before you try again."); } finally { setBusy(false); void client.invalidateQueries({ queryKey: ["state"] }); }
  }
  return { from, to, back, amount, about, busy, turn, press, type: (v: string) => { setAmount(v); say(""); setReal(null); }, start: (side: Side) => turn(side === "right") };
}
