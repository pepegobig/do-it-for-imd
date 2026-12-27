// Ping-pong with real swaps, on the pink "v4 hooks" sign of Pepes Armed With AI (the owner's words, 2026-12-24 and 2026-12-27). Each hit
// swaps imdUSD and DOITFORIMD in the token's Uniswap v4 pool on Ethereum. 1% of each swap goes to the wallet that pays for players.
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CHART, TOKEN } from "../shared/token.ts";
import type { State } from "../shared/types.ts";
import { WalletError } from "../shared/x402.ts";
import { pressEnded, pressId, useArcade } from "./arcade.tsx";
import { Court, useRally } from "./court.tsx";
import { needMore } from "./more.tsx";

const SAYS = ["that's the whole game.", "again? respect.", "you are very good at this.", "professional button clicker."];
const ONE = 10n ** 18n;
/** "1.5" -> units of 10^-18, or null when it is not a positive amount. */
export const units = (v: string) => { const m = /^(\d{1,12})(?:\.(\d{1,18}))?$/.exec(v.trim()); const n = m ? BigInt(m[1]!) * ONE + BigInt((m[2] ?? "").padEnd(18, "0")) : 0n; return n > 0n ? n : null; };
export const nice = (v: bigint) => { const n = Number(v) / 1e18; return n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 }); };

export function HookSign() {
  const state = useArcade(), client = useQueryClient(), rally = useRally(), side = rally?.r.side ?? "right";
  const [back, setBack] = useState(false), [amount, setAmount] = useState("1"), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [done, setDone] = useState(0);
  const [link, setLink] = useState(""), [own, setOwn] = useState(false); // own: the row for a swap with the visitor's coins is open
  const [real, setReal] = useState<bigint | null>(null); // the pool's own answer for this amount, after a first press
  const [from, to] = back ? ["$DOITFORIMD", "$imdUSD"] : ["$imdUSD", "$DOITFORIMD"], per = state?.tokensPerImdusd ?? null, value = units(amount);
  const about = real ?? (per && value ? (back ? value / BigInt(per) : value * BigInt(per)) : null);

  useEffect(() => { if (busy || !note) return; const t = setTimeout(() => { setNote(""); setLink(""); }, 20_000); return () => clearTimeout(t); }, [busy, note]); // then the links come back

  function turn(to = !back) { setBack(to); setNote(""); setLink(""); setReal(null); setAmount(to ? per ?? "50000" : "1"); }
  /** The visitor's own coins. When they come from the ball's side, the Worker makes them a golden smash (/api/click). */
  async function press() {
    if (busy) return;
    if (!value) return setNote("type an amount first, for example 1.");
    setBusy(true); setLink("");
    try {
      const { swap, lastSwap, PriceMoved } = await import("./swap.ts");
      const last = await lastSwap();
      if (last) return setNote(`your last swap went through: you got ${nice(last.got)} ${last.token === TOKEN ? "$DOITFORIMD" : "$imdUSD"}. press again for another one.`);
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
  async function hitFree() {
    if (busy) return;
    setBusy(true); setNote("nice hit! the ball flies until ethereum confirms the swap."); setLink("");
    try {
      const id = pressId("hit");
      const r = await fetch("/api/swap/free", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const out = (await r.json()) as { problem?: string; coin?: string; hash?: string; sure?: boolean; paid?: string; got?: string | null; back?: boolean };
      const [gave, took] = out.back ? ["$DOITFORIMD", "$imdUSD"] : ["$imdUSD", "$DOITFORIMD"]; // the pot swaps the way that it can pay for
      pressEnded(id, r.status, out.sure);
      if (r.status === 402) needMore(out.coin ?? "$imdUSD");
      if (!r.ok || !out.hash) return setNote(`${(out.problem ?? "that did not work. please try again.").replace(/^\w/, (c) => c.toLowerCase())}`);
      setLink(`https://etherscan.io/tx/${out.hash}`);
      setNote(out.got ? `swapped ${nice(BigInt(out.paid!))} ${gave} for ${nice(BigInt(out.got))} ${took}.` : out.sure ? "your last hit went through. hit it again." : "your hit is on its way. ethereum is slow right now."); setDone(done + 1);
      void client.invalidateQueries({ queryKey: ["state"] });
    } catch { setNote("the connection broke. press again: a hit that went through is found first."); } finally { setBusy(false); }
  }
  const r = rally?.r;
  return (
    <section className="hooksign" aria-labelledby="hook">
      <svg className="rope" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M7 30 L50 5 L93 30" /></svg>
      <i className="nail" aria-hidden="true" />
      <div className="poster">
        <svg className="outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M.6 2.5 Q50 .2 99.3 2 L99.8 97 Q50 99.6 .2 98 Z" /></svg>
        <p className="line"><b id="hook">v4hooks for IMD traction</b><span className="score"><span>rally <strong>{r?.n ?? 0}</strong></span> <span>record <strong>{r?.best ?? 0}</strong></span> <span>total clicks <strong>{(state?.clicks?.total ?? 0).toLocaleString("en-US")}</strong></span></span></p>
        <Court rally={rally}><button type="button" className="gratis" onClick={() => void hitFree()} disabled={busy || !r || !!r.ball} title={`No wallet needed. The donations swap ${side === "left" ? "$imdUSD for $DOITFORIMD" : "$DOITFORIMD for $imdUSD"}.`}>click this button, its FREE!</button></Court>
        {own && (
          <p className="line do">
            <input value={amount} onChange={(e) => { setAmount(e.target.value); setNote(""); setReal(null); }} inputMode="decimal" maxLength={16} disabled={busy} aria-label={`How much ${from}`} style={{ width: `${Math.max(2, amount.length) + 2.4}ch` }} />
            <button type="button" onClick={() => void press()} disabled={busy}>swap {from} for {to}</button>
            <button type="button" className="flip" data-back={back || undefined} aria-label={`Turn around: swap ${to} for ${from}`} title="Turn around" onClick={() => turn()} disabled={busy}>⇄</button>
            {about !== null && <span>≈ {nice(about)}</span>}
          </p>
        )}
        <div className="small below">
          <p role="status">{note ? <em key={note}>{note} {link && <a href={link} target="_blank" rel="noopener">see it</a>}</em>
            : <><button type="button" className="ask" aria-expanded={own} disabled={busy} onClick={() => { if (!own) turn(side === "right"); setOwn(!own); }}>{own ? "close" : "golden smash with my own coins"}</button> <button type="button" className="ask" popoverTarget="why">how does it work?</button></>}</p>
          <span><a href={`https://etherscan.io/token/${TOKEN}`} target="_blank" rel="noopener">real contract {TOKEN.slice(0, 6)}…{TOKEN.slice(-4)}</a> <a className="chart" href={CHART} target="_blank" rel="noopener" title="Chart and trades on the IMD explorer" aria-label="Chart and trades on the IMD explorer"><svg viewBox="0 0 32 32" width="17" height="17" aria-hidden="true"><path d="M1.5 1.5h29v29h-29zM16 8.5l7.5 7.5-7.5 7.5L8.5 16z" /></svg></a></span>
        </div>
      </div>
      <div id="why" className="more" popover="auto" role="dialog" aria-labelledby="why-title">
        <div>
          <h2 id="why-title">Ping-pong with real swaps</h2>
          <p><b>Each hit is one swap.</b> $imdUSD is on the left and $DOITFORIMD is on the right. The ball flies until Ethereum confirms the swap, and then it is the other side's turn.</p>
          <p><b>The yellow button is free.</b> It swaps coins from the donation pot, not yours. What comes back stays in the pot, and you need no wallet. It earns nothing. Because the ball goes back and forth, both sides of the pot stay even.</p>
          <p><b>Everybody plays the same rally.</b> When nobody hits the ball back within five minutes, pepe drops it and a new rally starts.</p>
          <p><b>A golden smash is a swap with your own coins.</b> You keep what you get, and 1% goes into the pot, which lets people play for free. When you buy $DOITFORIMD, that 1% buys IMD for new games.</p>
          <p className="ends"><Link to="/how" className="button">How it all works</Link><button type="button" className="ghost" popoverTarget="why" popoverTargetAction="hide">Close</button></p>
        </div>
      </div>
    </section>
  );
}
