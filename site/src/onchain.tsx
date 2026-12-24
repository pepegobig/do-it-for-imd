import { useArcade } from "./arcade.tsx";
import { AUCTION, DERBY, EXPLORER, HOOK_SOURCE } from "./games.ts";

/** The competitors that the owner named, described by what their own sites said on 2026-12-24. */
const RIVALS = [
  { name: "Spawn", url: "https://www.spawn.co/", what: "Free multiplayer games, made by chatting with an AI." },
  { name: "Imagine", url: "https://imaginestudio.fun/", what: "Describe a game, then build it, play it and remix it." },
  { name: "Flip", url: "https://flip.money/", what: "One prompt makes a game that people play with real money. In closed beta." },
  { name: "Playmint", url: "https://playmint.xyz/", what: "Multiplayer games on Solana. Many have their own coin." },
  { name: "OpenGame", url: "https://opengame.io/", what: "Free browser games from independent creators, and game jams." },
];

export function OnChain() {
  const d = useArcade()?.derby;
  const n = (v: string | number | undefined) => (v === undefined ? "–" : v);
  return (
    <>
      <h1 className="sr">On-chain</h1>
      <div className="halves">
        <section aria-labelledby="today">
          <h2 id="today">On-chain today</h2>
          <p>What already runs on a blockchain, what does not yet, and where to check it yourself.</p>
          <div className="figures" aria-label="Swarm Derby so far">
            <p><b>{n(d?.burned)}</b>IMD burned</p><p><b>{n(d?.spent)}</b>IMD spent on turns</p><p><b>{n(d?.turns)}</b>turns bought</p><p><b>{n(d?.slamVault)}</b>IMD in the slam vault</p>
          </div>
        </section>
        <section aria-labelledby="unites">
          <h2 id="unites">Swarm Unites</h2>
          <p>Let's show our competitors that we are the #1 swarm. Come back daily to help us become #1.</p>
          <ul className="rivals" aria-label="Our competitors">
            {RIVALS.map((r) => <li key={r.name}><a href={r.url} target="_blank" rel="noopener"><b>{r.name}</b><span>{r.what}</span><small>{new URL(r.url).host.replace("www.", "")}</small></a></li>)}
          </ul>
        </section>
      </div>
      <div className="ledger">
        <article>
          <h2>Swarm Derby</h2><p className="tag on">Live on Robinhood Chain</p>
          <p>Turns, swings, the daily pot and the payouts all happen in the contract. From each turn, 40% is burned, 45% goes into that day's pot, 10% goes into the slam vault and 5% runs the game. A second contract runs the daily ballpark auction.</p>
          <p className="links"><a href={EXPLORER + DERBY} target="_blank" rel="noopener">Game contract</a><a href={EXPLORER + AUCTION} target="_blank" rel="noopener">Auction contract</a></p>
        </article>
        <article>
          <h2>Feed Squeek</h2><p className="tag part">Orders are paid in IMD</p>
          <p>A level order is a payment in IMD on Ethereum, and IMD keeps a public record of who built it. High scores are kept in your own browser for now.</p>
          <p className="links"><a href="https://explorer.imd.fun/" target="_blank" rel="noopener">IMD orders</a></p>
        </article>
        <article>
          <h2>Pepes Armed With AI</h2><p className="tag next">Test network so far</p>
          <p>The live game uses pretend balances. Its jackpot was built as a Uniswap v4 hook, a small contract that runs inside every swap of a trading pool.</p>
          <ol className="hook"><li><b>1%</b> of each swap goes into the pot.</li><li>Each swap earns a ticket that rolls from <b>1 to 100</b>.</li><li>A <b>77</b> wins 90% of the pot.</li></ol>
          <p className="links"><a href={HOOK_SOURCE} target="_blank" rel="noopener">Hook source code</a></p>
        </article>
      </div>
    </>
  );
}
