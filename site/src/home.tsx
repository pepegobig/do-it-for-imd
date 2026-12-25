import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useArcade } from "./arcade.tsx";
import { BUY_IMDUSD } from "../shared/token.ts";
import type { State } from "../shared/types.ts";
import { HookSign } from "./hooksign.tsx";
import { Address } from "./more.tsx";
import { Games } from "./screen.tsx";

function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

/** Short numbers for the thin box: 2.09M, 11.02, 0.0298. */
export const brief = (v: string | null | undefined) => { const n = Number(v); return !v || Number.isNaN(n) ? "–" : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 4 }); };

function Donate({ state }: { state: State | undefined }) {
  return (
    <section className="donate" aria-labelledby="donate">
      <p className="line"><b id="donate">Too lazy to play?</b><span>Then at least donate so others can play.</span></p>
      <ul>
        {([["IMD", state?.pool?.total], ["imdUSD", state?.pool?.imdusd], ["ETH", state?.pool?.eth], ["DOITFORIMD", state?.pool?.token]] as const).map(([token, have]) => <li key={token}><b>{brief(have)}</b> {token === "imdUSD" ? <a href={BUY_IMDUSD} target="_blank" rel="noopener" title="Buy imdUSD">imdUSD</a> : token}</li>)}
      </ul>
      <Address />
      <small>All on Ethereum. IMD also works on Robinhood Chain. <Link to="/how">See what it pays for</Link></small>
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
