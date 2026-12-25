// The simplest game on the site: one button, on the pink "v4 hooks" sign of Pepes Armed With AI (the owner's words, 2026-12-24). It
// swaps imdUSD and DOITFORIMD in the token's Uniswap v4 pool on Ethereum. 1% of each swap goes to the wallet that pays for players.
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BUY_IMDUSD, CHART, TOKEN } from "../shared/token.ts";
import type { State } from "../shared/types.ts";
import { WalletError } from "../shared/x402.ts";
import { pressEnded, pressId, useArcade } from "./arcade.tsx";
import { needMore } from "./more.tsx";

const SAYS = ["that's the whole game.", "again? respect.", "you are very good at this.", "professional button clicker."];
const ONE = 10n ** 18n;
/** "1.5" -> units of 10^-18, or null when it is not a positive amount. */
const units = (v: string) => { const m = /^(\d{1,12})(?:\.(\d{1,18}))?$/.exec(v.trim()); const n = m ? BigInt(m[1]!) * ONE + BigInt((m[2] ?? "").padEnd(18, "0")) : 0n; return n > 0n ? n : null; };
const nice = (v: bigint) => { const n = Number(v) / 1e18; return n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 }); };

export function HookSign() {
  const state = useArcade(), client = useQueryClient();
  const [back, setBack] = useState(false), [amount, setAmount] = useState("1"), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [done, setDone] = useState(0);
  const [link, setLink] = useState("");
  const [real, setReal] = useState<bigint | null>(null); // the pool's own answer for this amount, after a first press
  const [from, to] = back ? ["$DOITFORIMD", "imdUSD"] : ["imdUSD", "$DOITFORIMD"], per = state?.tokensPerImdusd ?? null, value = units(amount);
  const about = real ?? (per && value ? (back ? value / BigInt(per) : value * BigInt(per)) : null);

  function turn() { setBack(!back); setNote(""); setLink(""); setReal(null); setAmount(back ? "1" : per ?? "50000"); }
  async function press() {
    if (busy) return;
    if (!value) return setNote("type an amount first, for example 1.");
    setBusy(true); setLink("");
    try {
      const { swap, lastSwap, PriceMoved } = await import("./swap.ts");
      const last = await lastSwap();
      if (last) return setNote(`your last swap went through: you got ${nice(last.got)} ${last.token === TOKEN ? "$DOITFORIMD" : "imdUSD"}. press again for another one.`);
      const got = await swap(TOKEN, back, value, about, setNote).catch((e: unknown) => {
        if (!(e instanceof PriceMoved)) throw e;
        setReal(e.now); setNote(`for this amount you get about ${nice(e.now)} ${to}. press again to swap.`);
        return null;
      });
      if (got === null) return;
      setNote(`you got ${nice(got)} ${to}. ${SAYS[done % SAYS.length]}`); setDone(done + 1); setReal(null);
    } catch (e) { setNote(e instanceof WalletError ? e.message : "that did not work. look in your wallet before you try again."); } finally { setBusy(false); void client.invalidateQueries({ queryKey: ["state"] }); }
  }
  /** No wallet needed: the donations swap once for the visitor, and what comes back stays in the pot. */
  async function pressFree() {
    if (busy) return;
    setBusy(true); setNote("swapping with donated money. ethereum needs up to a minute."); setLink("");
    try {
      const id = pressId(back ? "sell" : "buy");
      const r = await fetch("/api/swap/free", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ back, id }) });
      const out = (await r.json()) as { problem?: string; coin?: string; hash?: string; sure?: boolean; paid?: string; got?: string | null; back?: boolean };
      const [gave, took] = out.back ? ["$DOITFORIMD", "imdUSD"] : ["imdUSD", "$DOITFORIMD"]; // the pot swaps the way that it can pay for
      pressEnded(id, r.status, out.sure);
      if (r.status === 402) needMore(out.coin ?? from);
      if (!r.ok || !out.hash) return setNote(`${(out.problem ?? "that did not work. please try again.").replace(/^\w/, (c) => c.toLowerCase())}`);
      setLink(`https://etherscan.io/tx/${out.hash}`);
      setNote(out.got ? `the pot swapped ${nice(BigInt(out.paid!))} ${gave} for ${nice(BigInt(out.got))} ${took}. it stays in the pot for the next pepe. ${SAYS[done % SAYS.length]}` : out.sure ? "your last free swap went through. press again for another one." : "your swap is on its way. ethereum is slow right now."); setDone(done + 1);
      void client.invalidateQueries({ queryKey: ["state"] });
    } catch { setNote("the connection broke. press again: a swap that went through is found first."); } finally { setBusy(false); }
  }
  return (
    <section className="hooksign" aria-labelledby="hook">
      <svg className="rope" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M7 30 L50 5 L93 30" /></svg>
      <i className="nail" aria-hidden="true" />
      <div className="poster">
        <svg className="outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M.6 2.5 Q50 .2 99.3 2 L99.8 97 Q50 99.6 .2 98 Z" /></svg>
        <p className="line"><b id="hook">v4hooks for retarded pepes only</b><span>total clicks <strong>{(state?.clicks?.total ?? 0).toLocaleString("en-US")}</strong></span></p>
        <p className="line do">
          <input value={amount} onChange={(e) => { setAmount(e.target.value); setNote(""); setReal(null); }} inputMode="decimal" maxLength={16} disabled={busy} aria-label={`How much ${from}`} style={{ width: `${Math.max(2, amount.length) + 2.4}ch` }} />
          <button type="button" onClick={() => void press()} disabled={busy}>swap {from} for {to}</button>
          <button type="button" className="flip" data-back={back || undefined} aria-label={`Turn around: swap ${to} for ${from}`} title="Turn around" onClick={turn} disabled={busy}>⇄</button>
          {about !== null && <span>≈ {nice(about)}</span>}
          <button type="button" className="gratis" onClick={() => void pressFree()} disabled={busy} title="No wallet needed. The donations pay.">click this button, its FREE!</button>
        </p>
        <p className="small" role="status">{note ? <em key={note}>{note} {link && <a href={link} target="_blank" rel="noopener">see it on Etherscan</a>}</em> : <>literally all you have to do is click this button. 1% of your own swaps lets other retarded pepes play. <button type="button" className="ask" popoverTarget="why">what does it do?</button> · <a href={BUY_IMDUSD} target="_blank" rel="noopener">get imdUSD</a> · <a href={`https://etherscan.io/token/${TOKEN}`} target="_blank" rel="noopener">real contract {TOKEN.slice(0, 6)}…{TOKEN.slice(-4)}</a> <a className="chart" href={CHART} target="_blank" rel="noopener" title="Chart and trades on the IMD explorer" aria-label="Chart and trades on the IMD explorer"><svg viewBox="0 0 32 32" width="17" height="17" aria-hidden="true"><path d="M1.5 1.5h29v29h-29zM16 8.5l7.5 7.5-7.5 7.5L8.5 16z" /></svg></a></>}</p>
      </div>
      <div id="why" className="more" popover="auto" role="dialog" aria-labelledby="why-title">
        <div>
          <h2 id="why-title">What do the buttons do?</h2>
          <p><b>The yellow one is free.</b> It swaps coins from the donation pot, not yours. What it buys goes back into the pot, and you need no wallet. It earns nothing: it is there to try a real swap.</p>
          <p><b>The pink one swaps your own coins.</b> You keep what you get, and 1% goes into the pot. When you buy $DOITFORIMD, that 1% buys IMD for new games.</p>
          <p><b>The pot lets people play for free.</b> Donations and that 1% fill it.</p>
          <p className="ends"><Link to="/how" className="button">How it all works</Link><button type="button" className="ghost" popoverTarget="why" popoverTargetAction="hide">Close</button></p>
        </div>
      </div>
    </section>
  );
}
