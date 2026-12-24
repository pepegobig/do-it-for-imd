// The simplest game on the site: one button, on the pink "v4 hooks" sign of Pepes Armed With AI (the owner's words, 2026-12-24).
// DOITFORIMD has no contract yet, so a click is a practice swap: it only counts. The real swap replaces `click` after the launch.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { State } from "../shared/types.ts";
import { useArcade } from "./arcade.tsx";

const SEND_MS = 2500;
const SAYS = ["that's the whole game.", "again? respect.", "you are very good at this.", "professional button clicker.", "no money moved. still fun."];

/** Counts clicks here at once and sends them in small groups, so that fast clicking stays cheap. */
function useClicks() {
  const client = useQueryClient(), waiting = useRef(0), [mine, setMine] = useState(0), [unsent, setUnsent] = useState(0);
  useEffect(() => {
    const send = async () => {
      const n = waiting.current;
      if (!n) return;
      waiting.current = 0;
      try {
        const r = await fetch("/api/click", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ n }) });
        if (!r.ok) throw new Error(String(r.status));
        const clicks = (await r.json()) as State["clicks"];
        client.setQueryData<State>(["state"], (s) => s && { ...s, clicks });
      } catch { /* these clicks are lost, and the next group is sent as usual */ }
      setUnsent((u) => Math.max(0, u - n));
    };
    const timer = setInterval(() => void send(), SEND_MS), leave = () => void send();
    window.addEventListener("pagehide", leave);
    return () => { clearInterval(timer); window.removeEventListener("pagehide", leave); void send(); };
  }, [client]);
  return { mine, unsent, click: () => { waiting.current++; setMine((m) => m + 1); setUnsent((u) => u + 1); } };
}

export function HookSign() {
  const today = useArcade()?.clicks?.today ?? 0, { mine, unsent, click } = useClicks(), [back, setBack] = useState(false);
  const [from, to] = back ? ["DOITFORIMD", "imdUSD"] : ["imdUSD", "DOITFORIMD"];
  return (
    <section className="hooksign" aria-labelledby="hook">
      <svg className="rope" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M7 30 L50 5 L93 30" /></svg>
      <i className="nail" aria-hidden="true" />
      <div className="poster">
        <svg className="outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M.6 2.5 Q50 .2 99.3 2 L99.8 97 Q50 99.6 .2 98 Z" /></svg>
        <p className="line"><b id="hook">for retarded pepes only</b><span>clicks today <strong>{(today + unsent).toLocaleString("en-US")}</strong></span></p>
        <p className="line do">
          <button type="button" onClick={click}>swap {from} for {to}</button>
          <button type="button" className="flip" data-back={back || undefined} aria-label={`Turn around: swap ${to} for ${from}`} title="Turn around" onClick={() => setBack(!back)}>⇄</button>
          <span key={mine} className={mine > 0 ? "says" : ""} role="status">{mine > 0 ? SAYS[(mine - 1) % SAYS.length] : "literally all you have to do is click this button"}</span>
        </p>
        <p className="small">doing this lets other retarded pepes play, once DOITFORIMD launches with its v4 hook. until then it's practice and no money moves. any token with that name today is a fake.</p>
      </div>
    </section>
  );
}
