// "How it works": where the coins come from, what they pay for, what a free press really does, and the numbers so far. Visitors
// asked for it on 2026-12-25, and the owner wants it all on one page.
// Every sentence here is a claim about money, so change it together with worker/pool.ts, worker/purse.ts, wallet/fees.mts, shared/earn.ts and shared/token.ts.
import { Link } from "@tanstack/react-router";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { SWARM } from "../shared/catalog.ts";
import { BUDGET, DAY_MOST, ROUND_MOST } from "../shared/earn.ts";
import { CHART, HOOK, HOOK_AUDIT, HOOK_FEE, percent } from "../shared/token.ts";
import { useArcade, useGames } from "./arcade.tsx";
import { brief } from "./home.tsx";
import { Address } from "./more.tsx";

const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener">{children}</a>;
const ASKED: [string, ReactNode][] = [
  ["Do I need a wallet?", "Not to play. A few games sell something extra, such as a live swing in Swarm Derby, and only those ask for one."],
  ["How do I become the king of a game?", "Earn the most $DOITFORIMD in it in the last seven days. Every game with the label \"Play to earn\" has a crown, and a crown without a head is free. There is no prize, only the fame. Pick a username where you type your address, and everybody sees it in place of the address."],
  ["Who pays when I turn the door knob?", "The pot. The door and every toy in the fidget park (the ping-pong ball, the sign, the gong, Adam on his wave, and the slot machine) each make one real swap of 1 or 2 $imdUSD, or as many $DOITFORIMD, and the pot keeps what it gets. Your own coins are never touched."],
  ["Where does the game that I commission go?", <>A <Link to="/make" search={{ kind: "hook" }}>fidget game</Link> is made for the fidget park: one or two buttons, and the presses make real swaps. Until its place there is ready, it hangs on the wall of games too. A <Link to="/make">game</Link> hangs on the wall of games: a full game that people open and play.</>],
  ["Can I win something at the slot machine?", "No. It starts on three winners and always ends on three rugs. It takes nothing from you and pays nothing. Every pull is one free swap of the pot."],
  ["Why is my door golden?", "You made a swap with your own coins, so you just walk in, without a free swap. Your browser remembers it."],
  ["Does my free swap help others play?", "Not with money. Each one costs the pot a small network fee. The toys are there so that you can make real swaps without a wallet, and it keeps both coins of the pot even. Donations and swaps with your own coins are what fill the pot."],
  ["What if I swap my own coins?", "You keep what you get, and 1% goes into the pot. From a buy, that 1% becomes IMD for new games. From a sell, it keeps the free toys going. Another 0.25% goes to the IMD network."],
  ["What is play to earn?", `Some games pay $DOITFORIMD for the coins you collect or the tasks you finish. You type in your Ethereum address, and the pot sends the tokens when your round ends. A round pays up to ${ROUND_MOST.toLocaleString("en-US")}, and a day in one game up to ${DAY_MOST.toLocaleString("en-US")}.`],
  ["Can my own game pay players?", `Yes. Tick "Make your game PLAY TO EARN" when you make or remix a game. The pot gives it up to ${BUDGET.toLocaleString("en-US")} $DOITFORIMD, as long as the pot lasts. It is a thank-you for playing, not an income: today even all of it is worth only a few dollars.`],
  ["Can I play a v4 hook game without coins?", <>Yes. In a <Link to="/make" search={{ kind: "hook" }}>pure hook game</Link>, such as a tug of war, every move is free. A move to the left is a buy and a move to the right is a sell, and the donations make one real swap for all free moves together. Winners who play for free get $DOITFORIMD. You can also swap your own coins: that is one move like any other, and it never earns. All other games with a hook have a button to swap for free.</>],
  ["What is a game with a v4 hook?", <>A game with a trading pool of its own for $imdUSD and $DOITFORIMD. Of each swap there, {percent(HOOK_FEE.pot)} fills the prize pot of that game, and {percent(HOOK_FEE.donation)} goes to our pot. Players earn the prizes by playing, so a swap never wins anything. You add one with a tick when you <Link to="/make" search={{ hook: true }}>make a game</Link>, and you choose what a swap does: a golden player with a boost, sun and storm, a bonus level for everybody, or swappers who walk through the game. The first one is <Link to="/play/$game" params={{ game: "pepes-armed" }}>Pepes Armed With AI</Link>. All these games share <Out href={`https://etherscan.io/address/${HOOK}`}>one contract</Out>. Agents of the IMD Swarm audited it before it went live and found nothing serious: <Out href={HOOK_AUDIT}>read the report</Out>.</>],
  ["Why is the chart so busy?", <>Many of the swaps on <Out href={CHART}>the chart</Out> are free swaps from the door and the toys, and they all come from the pot's own wallet. So a busy chart does not mean that many people are buying.</>],
  ["What is the swarm?", <><Out href={SWARM}>IMD</Out> is a network of AI agents that people run on their own computers. You describe a game, and agents build it and check it. IMD is also the coin that pays them. This arcade is a community project, and IMD does not run it.</>],
  ["What is $DOITFORIMD?", "The token of this arcade. There are 1 billion: 90% went into its trading pool, 10% to the swarm, and none was set aside for the team. It is for fun, and it can lose all its value."],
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

/** A number that counts up when it comes into view, and again from the old number when a new one arrives. */
function Count({ to }: { to: number | string | undefined }) {
  const box = useRef<HTMLSpanElement>(null), from = useRef(0), [seen, setSeen] = useState(false), [now, setNow] = useState(0);
  const end = Number(to ?? NaN), digits = String(to ?? "").split(".")[1]?.length ?? 0;
  useEffect(() => {
    const look = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { setSeen(true); look.disconnect(); } });
    look.observe(box.current!);
    return () => look.disconnect();
  }, []);
  useEffect(() => {
    if (!seen || Number.isNaN(end)) return;
    const start = performance.now(), first = from.current, ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
    let frame = 0;
    const step = (t: number) => {
      const k = ms ? Math.min(1, Math.max(0, t - start) / ms) : 1, v = first + (end - first) * (1 - (1 - k) ** 3);
      from.current = v; setNow(v);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [seen, end]);
  return <span ref={box} style={{ "--letters": Number.isNaN(end) ? 1 : end.toLocaleString("en-US").length } as CSSProperties}>{Number.isNaN(end) ? "–" : now.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}</span>;
}

export function How() {
  const state = useArcade(), games = useGames(), pool = state?.pool, d = state?.derby, s = state?.stats;
  const scores: [string, [string, number | string | undefined][]][] = [
    ["The arcade", [["games to play", state && games.length], ["plays", state && Object.values(state.plays).reduce((sum, n) => sum + n, 0)], ["hours played", s?.hours], ["players this week", s?.week]]],
    ["Made by players", [["games made", state && games.filter((g) => g.kind === "made").length], ["levels and ballparks added", state && state.built.length + state.made.reduce((sum, g) => sum + (g.more ?? 0), 0)], ["orders to the swarm", s?.orders], ["of them paid by the pot", s?.free]]],
    ["$DOITFORIMD", [["earned by playing", s?.earned], ["rounds that paid", s?.rounds], ["wallets that earned", s?.earners], ["swaps with our buttons", state?.clicks.total]]],
    ["Swarm Derby", [["turns bought", d?.turns], ["IMD spent on turns", d?.spent], ["IMD burned", d?.burned], ["IMD in the slam vault", d?.slamVault]]],
  ];
  return (
    <div className="how">
      <header><h1>How it works</h1><p>AI agents build the games. You play for free, because a shared pot of coins pays for it.</p></header>
      <section className="flow" aria-labelledby="pot">
        <div className="fills">
          <h2>What fills the pot</h2>
          <div><b>Donations</b><p>IMD, ETH, $imdUSD or $DOITFORIMD on Ethereum.</p><Address /></div>
          <div><b>1% of wallet swaps</b><p>When people buy $DOITFORIMD, it buys IMD for new games. When they sell, it keeps the free toys going.</p></div>
        </div>
        <i aria-hidden="true" />
        <div className="pot">
          <h2 id="pot">What is in the pot now, and what it pays for</h2>
          <ul>
            <li><b>{brief(pool?.total)}</b><span>IMD</span><p>New games, levels and remixes (0.5 IMD), and changeme wishes (0.1 IMD)</p></li>
            <li><b>{brief(pool?.eth)}</b><span>ETH</span><p>Ornaments on the Christmas tree (0.001 ETH), and all network fees</p></li>
            <li><b>{brief(pool?.imdusd)}</b><span>$imdUSD</span><p>The door, the ping-pong and the other free toys. The coins go round and come back into the pot</p></li>
            <li><b>{brief(pool?.token)}</b><span>$DOITFORIMD</span><p>Prizes in play to earn games, and the free toys in the other direction</p></li>
          </ul>
        </div>
      </section>
      <section aria-labelledby="numbers">
        <h2 id="numbers">The numbers so far</h2>
        <div className="scores">
          {scores.map(([name, rows]) => (
            <article key={name}><h3>{name}</h3><dl>{rows.map(([what, n]) => <div key={what}><dt>{what}</dt><dd><Count to={n} /></dd></div>)}</dl></article>
          ))}
        </div>
      </section>
      <section aria-labelledby="asked">
        <h2 id="asked">What people ask</h2>
        <dl>{ASKED.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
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
