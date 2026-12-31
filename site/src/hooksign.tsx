// Ping-pong with real swaps, on the pink "v4 hooks" sign of Pepes Armed With AI (the owner's words, 2026-12-24 and 2026-12-27). Each hit
// swaps imdUSD and DOITFORIMD in the token's Uniswap v4 pool on Ethereum. 1% of each swap goes to the wallet that pays for players.
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CHART, TOKEN } from "../shared/token.ts";
import { useArcade } from "./arcade.tsx";
import { Court, useRally } from "./court.tsx";
import { freePress, nice, useOwnSwap } from "./presses.ts";

export function HookSign() {
  const state = useArcade(), client = useQueryClient(), rally = useRally(), side = rally?.r.side ?? "right";
  const [flying, setFlying] = useState(false), [note, setNote] = useState(""), [link, setLink] = useState(""), [open, setOpen] = useState(false); // open: the row for a swap with the visitor's coins
  const own = useOwnSwap((text) => { setNote(text); setLink(""); }), busy = flying || own.busy;
  useEffect(() => { if (busy || !note) return; const t = setTimeout(() => { setNote(""); setLink(""); }, 20_000); return () => clearTimeout(t); }, [busy, note]); // then the links come back

  async function hitFree() {
    if (busy) return;
    setFlying(true); setNote("nice hit! the ball flies until ethereum confirms the swap."); setLink("");
    const out = await freePress("hit");
    setNote(out.note); setLink(out.link); setFlying(false);
    if (out.ok) void client.invalidateQueries({ queryKey: ["state"] });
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
        {open && (
          <p className="line do">
            <input value={own.amount} onChange={(e) => own.type(e.target.value)} inputMode="decimal" maxLength={16} disabled={busy} aria-label={`How much ${own.from}`} style={{ width: `${Math.max(2, own.amount.length) + 2.4}ch` }} />
            <button type="button" onClick={() => void own.press()} disabled={busy}>swap {own.from} for {own.to}</button>
            <button type="button" className="flip" data-back={own.back || undefined} aria-label={`Turn around: swap ${own.to} for ${own.from}`} title="Turn around" onClick={() => own.turn()} disabled={busy}>⇄</button>
            {own.about !== null && <span>≈ {nice(own.about)}</span>}
          </p>
        )}
        <div className="small below">
          <p role="status">{note ? <em key={note}>{note} {link && <a href={link} target="_blank" rel="noopener">see it</a>}</em>
            : <><button type="button" className="ask" aria-expanded={open} disabled={busy} onClick={() => { if (!open) own.start(side); setOpen(!open); }}>{open ? "close" : "golden smash with my own coins"}</button> <button type="button" className="ask" popoverTarget="why">how does it work?</button></>}</p>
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
