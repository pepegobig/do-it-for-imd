import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useArcade, useGames } from "./arcade.tsx";
import { BUY_IMDUSD } from "../shared/token.ts";
import type { State } from "../shared/types.ts";
import { HookSign } from "./hooksign.tsx";
import { Crown } from "./icons.tsx";
import { ago, called } from "../shared/kings.ts";
import { Address } from "./more.tsx";
import { Games } from "./screen.tsx";

function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

/** Short numbers for the thin box: 2.09M, 11.02, 0.0298. */
export const brief = (v: string | null | undefined) => { const n = Number(v); return !v || Number.isNaN(n) ? "–" : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 4 }); };

export function Donate({ state }: { state: State | undefined }) {
  return (
    <section className="donate" aria-labelledby="donate">
      <p className="line"><b id="donate">No time to play?</b><span>Donate so others can play.</span></p>
      <Address />
      <div className="inpot" title="What the donations hold right now. It is not a suggestion: any amount helps.">
        <span><i aria-hidden="true" />In the pot now</span>
        <ul>
          {([["IMD", state?.pool?.total], ["$imdUSD", state?.pool?.imdusd], ["ETH", state?.pool?.eth], ["$DOITFORIMD", state?.pool?.token]] as const).map(([token, have]) => <li key={token}><b>{brief(have)}</b> {token === "$imdUSD" ? <a href={BUY_IMDUSD} target="_blank" rel="noopener" title="Buy $imdUSD">$imdUSD</a> : token}</li>)}
        </ul>
      </div>
      <small>Any amount helps. All on Ethereum. IMD also works on Robinhood Chain. <Link to="/how">See what it pays for</Link></small>
    </section>
  );
}

/** Who earned the most in all games together in the last seven days, and the last crown that somebody took. */
function Kings({ state, now }: { state: State | undefined; now: number }) {
  const games = useGames(), { top = [], news = null } = state?.kings ?? {}, game = news && games.find((g) => g.id === news.game);
  return (
    <section className="kings" aria-labelledby="kings">
      <h2 id="kings"><Crown />Kings this week</h2>
      {top.length > 0 ? <ol>{top.map((k, i) => <li key={k.who} title={k.who}><b>{i + 1}</b> {called(k)} <strong>{k.tokens.toLocaleString("en-US")}</strong></li>)}</ol>
        : <p>{state ? "All crowns are free. Earn $DOITFORIMD in a game and take one." : ""}</p>}
      {news && game && <p className="news"><b title={news.who}>{called(news)}</b> took <Link to="/play/$game" params={{ game: game.id }}>{game.name.split(":")[0]}</Link> {ago(news.at, now)}</p>}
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
      <Kings state={state} now={now} />
      <Games state={state} now={now} />
    </>
  );
}
