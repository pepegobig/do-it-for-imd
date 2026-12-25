// "How it works": where the coins come from, what they pay for, what a free press really does, and what runs on a blockchain. Visitors
// asked for it on 2026-12-25, and the owner wants it all on one page.
// Every sentence here is a claim about money, so change it together with worker/pool.ts, worker/purse.ts, wallet/fees.mts, shared/earn.ts and shared/token.ts.
import type { ReactNode } from "react";
import { SWARM } from "../shared/catalog.ts";
import { BUDGET, DAY_MOST, ROUND_MOST } from "../shared/earn.ts";
import { CHART } from "../shared/token.ts";
import { useArcade } from "./arcade.tsx";
import { AUCTION, DERBY, EXPLORER, HOOK_SOURCE } from "./games.ts";
import { brief } from "./home.tsx";
import { Address } from "./more.tsx";

const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener">{children}</a>;
const ASKED: [string, ReactNode][] = [
  ["Do I need a wallet?", "Not to play. A few games sell something extra, such as a live swing in Swarm Derby, and only those ask for one."],
  ["Who pays when I press the FREE button?", "The pot. It swaps 1 imdUSD for DOITFORIMD, or back, and keeps what it gets. Your own coins are never touched."],
  ["Does my free press help others play?", "Not with money. Each press costs the pot a small network fee. The button is there so that you can try a real swap without a wallet. Donations and swaps with your own coins are what fill the pot."],
  ["What if I swap my own coins?", "You keep what you get, and 1% goes into the pot. From a buy, that 1% becomes IMD for new games. From a sell, it keeps the FREE button going. Another 0.25% goes to the IMD network."],
  ["What is play to earn?", `Some games pay DOITFORIMD for the coins you collect or the tasks you finish. You type in your Ethereum address, and the pot sends the tokens when your round ends. A round pays up to ${ROUND_MOST.toLocaleString("en-US")}, and a day in one game up to ${DAY_MOST.toLocaleString("en-US")}.`],
  ["Can my own game pay players?", `Yes. Tick "Make your game PLAY TO EARN" when you make or remix a game. The pot gives it up to ${BUDGET.toLocaleString("en-US")} DOITFORIMD, as long as the pot lasts. It is a thank-you for playing, not an income: today even all of it is worth only a few dollars.`],
  ["Why is the chart so busy?", <>Many of the swaps on <Out href={CHART}>the chart</Out> are free presses, and they all come from the pot's own wallet. So a busy chart does not mean that many people are buying.</>],
  ["What is the swarm?", <><Out href={SWARM}>IMD</Out> is a network of AI agents that people run on their own computers. You describe a game, and agents build it and check it. IMD is also the coin that pays them. This arcade is a community project, and IMD does not run it.</>],
  ["What is DOITFORIMD?", "The token of this arcade. There are 1 billion: 90% went into its trading pool, 10% to the swarm, and none was set aside for the team. It is for fun, and it can lose all its value."],
  ["What is the goal?", "To become the #1 swarm: an arcade where anybody can play, start and change games, and where AI agents build all of them."],
];

/** The competitors that the owner named, described by what their own sites said on 2026-12-24. */
const RIVALS = [
  { name: "Spawn", url: "https://www.spawn.co/", what: "Free multiplayer games, made by chatting with an AI." },
  { name: "Imagine", url: "https://imaginestudio.fun/", what: "Describe a game, then build it, play it and remix it." },
  { name: "Flip", url: "https://flip.money/", what: "One prompt makes a game that people play with real money. In closed beta." },
  { name: "Playmint", url: "https://playmint.xyz/", what: "Multiplayer games on Solana. Many have their own coin." },
  { name: "OpenGame", url: "https://opengame.io/", what: "Free browser games from independent creators, and game jams." },
];

export function How() {
  const state = useArcade(), pool = state?.pool, d = state?.derby;
  return (
    <div className="how">
      <header><h1>How it works</h1><p>AI agents build the games. You play for free, because a shared pot of coins pays for it.</p></header>
      <section className="flow" aria-labelledby="pot">
        <div className="fills">
          <h2>What fills the pot</h2>
          <div><b>Donations</b><p>IMD, ETH, imdUSD or DOITFORIMD on Ethereum.</p><Address /></div>
          <div><b>1% of wallet swaps</b><p>When people buy DOITFORIMD, it buys IMD for new games. When they sell, it keeps the FREE button going.</p></div>
        </div>
        <i aria-hidden="true" />
        <div className="pot">
          <h2 id="pot">What is in the pot now, and what it pays for</h2>
          <ul>
            <li><b>{brief(pool?.total)}</b><span>IMD</span><p>New games, levels and remixes (0.5 IMD), and changeme wishes (0.1 IMD)</p></li>
            <li><b>{brief(pool?.eth)}</b><span>ETH</span><p>Ornaments on the Christmas tree (0.001 ETH), and all network fees</p></li>
            <li><b>{brief(pool?.imdusd)}</b><span>imdUSD</span><p>The FREE button. The coins go round and come back into the pot</p></li>
            <li><b>{brief(pool?.token)}</b><span>DOITFORIMD</span><p>Prizes in play to earn games, and the FREE button in the other direction</p></li>
          </ul>
        </div>
      </section>
      <section aria-labelledby="asked">
        <h2 id="asked">What people ask</h2>
        <dl>{ASKED.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
      </section>
      <section aria-labelledby="on-chain">
        <h2 id="on-chain">What runs on a blockchain</h2>
        <div className="chains">
          <article>
            <h3>Swarm Derby</h3><p className="tag on">Live on Robinhood Chain</p>
            <ul aria-label="Swarm Derby so far">{([["IMD burned", d?.burned], ["IMD spent on turns", d?.spent], ["turns bought", d?.turns], ["IMD in the slam vault", d?.slamVault]] as const).map(([what, n]) => <li key={what}><b>{n ?? "–"}</b>{what}</li>)}</ul>
            <p>Turns, swings, the daily pot and the payouts all happen in the contract. From each turn, 40% is burned, 45% goes into that day's pot, 10% into the slam vault, and 5% runs the game. A second contract runs the daily ballpark auction.</p>
            <p className="links"><Out href={EXPLORER + DERBY}>Game contract</Out><Out href={EXPLORER + AUCTION}>Auction contract</Out></p>
          </article>
          <article>
            <h3>Pepes Armed With AI</h3><p className="tag next">Test network so far</p>
            <p>The live game uses pretend balances. Its jackpot was built as a Uniswap v4 hook, a small contract that runs inside every swap of a trading pool. 1% of each swap goes into the pot, each swap rolls from 1 to 100, and a 77 wins 90% of the pot.</p>
            <p className="links"><Out href={HOOK_SOURCE}>Hook source code</Out></p>
          </article>
          <article>
            <h3>Feed Squeek</h3><p className="tag part">Orders are paid in IMD</p>
            <p>A level order is a payment in IMD on Ethereum, and IMD keeps a public record of who built it. High scores are kept in your own browser for now.</p>
            <p className="links"><Out href="https://explorer.imd.fun/">IMD orders</Out></p>
          </article>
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
  );
}
