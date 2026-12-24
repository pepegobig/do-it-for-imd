import { useEffect, useRef, useState } from "react";
import { count, useArcade } from "./arcade.tsx";
import { DONATE } from "../shared/catalog.ts";
import { BUY_IMDUSD } from "../shared/token.ts";
import type { State } from "../shared/types.ts";
import { HookSign } from "./hooksign.tsx";
import { Games } from "./screen.tsx";

function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

function Donate({ state }: { state: State | undefined }) {
  const [copied, setCopied] = useState(false), field = useRef<HTMLInputElement>(null);
  async function copy() {
    try { await navigator.clipboard.writeText(DONATE); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { field.current?.select(); }
  }
  return (
    <section className="donate" aria-labelledby="donate">
      <p className="line"><b id="donate">Too lazy to play?</b><span>Then at least donate so others can play.</span></p>
      <ul>
        {([["IMD", state?.pool?.total], ["imdUSD", state?.pool?.imdusd], ["ETH", state?.pool?.eth], ["DOITFORIMD", state?.pool?.token && Math.floor(Number(state.pool.token)).toLocaleString("en-US")]] as const).map(([token, have]) => <li key={token}><b>{have ?? "–"}</b> {token === "imdUSD" ? <a href={BUY_IMDUSD} target="_blank" rel="noopener" title="Buy imdUSD">imdUSD</a> : token}</li>)}
      </ul>
      <div><input ref={field} readOnly value={DONATE} aria-label="Donation address" onFocus={(e) => e.target.select()} /><button type="button" className="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div>
      <small>All on Ethereum. IMD also works on Robinhood Chain. {state ? (state.freeLeft > 0 ? `${count(state.freeLeft, "free order")} left today.` : "Free orders come back at midnight UTC.") : ""}</small>
    </section>
  );
}

export function Home() {
  const state = useArcade(), now = useNow();
  return (
    <>
      <h1 className="sr">Do It For IMD</h1>
      <div className="lead">
        <HookSign />
        <Donate state={state} />
      </div>
      <Games state={state} now={now} />
    </>
  );
}
