import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { findGame, MADE_HOST, openAdds, remixable } from "../shared/catalog.ts";
import type { Rule } from "../shared/earn.ts";
import { count, useArcade, useGames, usePlaying } from "./arcade.tsx";
import { Art } from "./art.tsx";
import { Earn, EarnBox, earnOrder, NO_EARN } from "./earn.tsx";
import { ORDER_PRICE } from "./games.ts";
import { LevelOrder, LevelSteps } from "./levels.tsx";
import { NotFound } from "./main.tsx";
import { type Kind, PayButtons, savedOrders, usePay } from "./order.tsx";
import { Frame } from "./play.tsx";

const LOOKS = ["Surprise me", "Pixel art", "Cartoon", "Neon", "Paper cut-out", "Clean and simple"];
const IDEAS: Record<"game" | "hook", [string, string][]> = {
  game: [
    ["Penguin Post", "A penguin delivers letters across melting ice. Each hop cracks a tile, so you must plan the route before the ice is gone. A level is a map of ice, letters and houses."],
    ["Night Baker", "You bake bread in the dark. Listen to the ovens and take each loaf out before it burns. A level sets how many ovens there are and how fast they bake."],
    ["Tiny Trains", "Draw tracks so that every tiny train reaches the station of its colour before two of them crash. A level is a map with trains and stations."],
  ],
  hook: [
    ["Lucky Lighthouse", "Keep the lighthouse burning. Every swap feeds the lamp with 1% of the trade, and when the lamp is full it pays a random swapper of the last hour."],
    ["Dragon Hoard", "Every swap adds gold to a sleeping dragon's hoard. The swap that wakes the dragon takes most of the gold, and nobody knows when it wakes."],
    ["Tug of War", "Buyers pull the rope left and sellers pull it right. When the flag crosses a line, the winning side shares the pot."],
  ],
};

/** Continues an order that was paid before the page closed. */
function useResume(resume: () => void) {
  const once = useRef(false);
  useEffect(() => { if (!once.current) { once.current = true; resume(); } });
}

function LevelReady() {
  const state = useArcade(), built = state?.built ?? [];
  return (
    <section className="block" aria-labelledby="ready">
      <div className="head"><h2 id="ready">Add to a game that is already here</h2></div>
      <ul className="ready">
        {openAdds(state?.season, Date.now()).map((a) => {
          const game = findGame(a.id)!, last = built.filter((b) => b.game === a.id);
          return (
            <li key={a.id}>
              <img src={game.art} alt="" width="720" height="450" loading="lazy" />
              <div>
                <h3>{game.name}</h3><p>{a.what}</p><p className="soft">{a.price}</p>
                {last[0] && <p className="soft">Added so far: {last.map((b) => b.name).join(", ")}</p>}
                {a.to === "levels" ? <Link to="/make" search={{ kind: "level" }} className="button dark">{a.action}</Link> : <Link to="/play/$game" params={{ game: a.id }} className="button dark">{a.to === "game" ? a.action : "Open it"}</Link>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Make() {
  const { kind: type = "game", earn: ticked, like } = useSearch({ strict: false }) as { kind?: "hook" | "level"; earn?: true; like?: string }, go = useNavigate();
  const [idea, setIdea] = useState(() => { const g = like ? findGame(like) : undefined; return g ? `A new game with this idea: ${g.line} ` : ""; }), [name, setName] = useState(""), [look, setLook] = useState(LOOKS[0]!), [earns, setEarns] = useState({ ...NO_EARN, on: !!ticked });
  const orders = usePay(), { pay, free, resume, step, error, setError } = orders;
  useResume(resume);
  const choose = (kind?: "hook") => { setError(""); void go({ to: "/make", search: kind ? { kind } : {}, replace: true, resetScroll: false }); };
  const mine = savedOrders(), hook = type === "hook";
  function order(how: typeof pay) {
    if (idea.trim().length < 20) return setError(hook ? "Tell us what the game is, and what a swap does in it." : "Tell us a bit more about the game: what the player does, and how a round ends.");
    if (hook && name.trim().length < 3) return setError("A game with a hook needs a name.");
    const { earn, problem } = hook ? {} : earnOrder(earns);
    if (problem) return setError(problem);
    void how(hook ? "hook" : "game", name.trim() || "My game", { idea, name, look, earn });
  }
  return (
    <>
      <header className="intro">
        <h1>{type === "level" ? "Add a level" : "Make a game"}</h1>
        <p>{type === "level" ? "Describe a room for Feed Squeek and choose the weapon. The IMD swarm builds the level." : "Choose a kind of game and say what you want to play. The IMD swarm builds it, and you play it here."}</p>
      </header>
      <form onSubmit={(e) => e.preventDefault()} noValidate>
        {type !== "level" && <fieldset className="kinds">
          <legend className="sr">Kind of game</legend>
          <label><input type="radio" name="kind" checked={!hook} onChange={() => choose()} />
            <b>A game with levels</b><span>Free to play and made to grow: its levels are built so that the swarm can add more.</span><small>Usually 45 minutes to 2 hours</small></label>
          <label><input type="radio" name="kind" checked={hook} onChange={() => choose("hook")} />
            <b>A game with a v4 hook</b><span>The game lives inside a Uniswap v4 trading pool, so every swap is a move. It starts on a test network with test money.</span><small>Usually 2 to 4 hours</small></label>
        </fieldset>}
        <div className="order">
          <div className="sheet">
            {type === "level" ? <LevelOrder orders={orders} /> : <>
            <label>{hook ? "Your idea, and what a swap does in it" : "Your idea, and what a level changes"}
              <textarea value={idea} onChange={(e) => { setIdea(e.target.value); setError(""); }} maxLength={1500} rows={6}
                placeholder={hook ? "What do people see? What does each swap do? When does the pot pay out?" : "What does the player do? How does a round end? What is different in each level?"} />
            </label>
            <p className="chips"><span>Need a start?</span>{IDEAS[hook ? "hook" : "game"].map(([n, i]) => <button key={n} type="button" onClick={() => { setIdea(i); setName(n); setError(""); }}>{n}</button>)}</p>
            <label><span>Name {!hook && <small>(optional)</small>}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
            <fieldset><legend>Look</legend><div className="chips">{LOOKS.map((l) => <button key={l} type="button" aria-pressed={l === look} onClick={() => setLook(l)}>{l}</button>)}</div></fieldset>
            {!hook && <EarnBox value={earns} set={(e) => { setEarns(e); setError(""); }} example="Coins float over the ice, and each delivered letter is a task." />}
            <PayButtons step={step} error={error} label="Make it" onFree={() => order(free)} onPay={() => order(pay)} />
            </>}
          </div>
          <ol className="steps">
            {type === "level" ? <LevelSteps /> : hook ? (
              <>
                <li><h3>The swarm writes the hook</h3><p>One agent writes and tests the contract. Other agents try to break it before it goes on the test network.</p></li>
                <li><h3>Then it builds the game</h3><p>The game has a practice mode, so everybody can play it here without a wallet.</p></li>
                <li><h3>Real money comes later</h3><p>The best hook games can move to Ethereum with IMD, and with DOITFORIMD. Each one needs a security audit first.</p></li>
              </>
            ) : (
              <>
                <li><h3>One agent builds it</h3><p>A second agent plays and reviews it. You get a page to watch the progress.</p></li>
                <li><h3>It joins the arcade</h3><p>Your game gets its own link and shows up in the list of games by itself.</p></li>
                <li><h3>Others keep it growing</h3><p>Its levels are made so that the swarm can add more. We open the best games for level orders.</p></li>
              </>
            )}
            {type !== "level" && <li><h3>Good to know</h3><p>Your idea and the game are public and open source. If you pay {ORDER_PRICE} IMD yourself, it goes straight to IMD, and IMD does not refund a build that fails.</p></li>}
          </ol>
        </div>
      </form>
      {type !== "level" && <LevelReady />}
      {mine.length > 0 && (
        <section className="block">
          <div className="head"><h2>Your orders</h2></div>
          <ul className="mine">{mine.map((o) => <li key={o.job}><Link to="/made/$job" params={{ job: o.job }}>{o.title}</Link><span>{KIND[o.kind]}, {new Date(o.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}
const KIND: Record<Kind, string> = { game: "Game", hook: "Game with a v4 hook", remix: "Remix", level: "Feed Squeek level" };

const CHANGES: [string, string][] = [
  ["Harder", "Make it harder: the pace rises faster, and there is one new danger from the second minute on."],
  ["New look", "Give it a new look: a snowy night with warm lights, and new colours for everything that moves."],
  ["Boss", "Add a boss at the end of each level, with two attacks that the player can read in time."],
  ["Two players", "Let two players play on one keyboard, against each other."],
];

export function Remix() {
  const { game: of } = useParams({ strict: false }) as { game: string }, { earn: ticked } = useSearch({ strict: false }) as { earn?: true }, game = useGames().find((g) => g.id === of || g.job === of);
  const saved = savedOrders().find((o) => o.job === of), made = /^[0-9a-f-]{36}$/.test(of);
  const [idea, setIdea] = useState(""), [name, setName] = useState(""), [earns, setEarns] = useState({ ...NO_EARN, on: !!ticked });
  const { pay, free, resume, step, error, setError } = usePay();
  useResume(resume);
  if (game ? !remixable(game) : !made) return <NotFound />;
  const title = game?.name ?? saved?.title ?? "this game";
  function order(how: typeof pay) {
    if (idea.trim().length < 15 && (idea.trim() || !earns.on)) return setError("Tell us what should change in the game."); // play to earn alone is a change too
    const { earn, problem } = earnOrder(earns);
    if (problem) return setError(problem);
    void how("remix", name.trim() || `${title} remix`, { of, idea: idea.trim(), name, earn });
  }
  const box = <EarnBox value={earns} set={(e) => { setEarns(e); setError(""); }} example="Coins lie on the road, and each car that is brought back is a task." />;
  return (
    <>
      <header className="intro"><h1>{ticked ? `Make ${title} play to earn` : `Remix ${title}`}</h1><p>{ticked ? "Say how players earn. You can change more in the game too." : "Say what should change."} The swarm takes the public code of the game, builds your version and names the original.</p></header>
      <form className="order" onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="sheet">
          {ticked && box}
          <label><span>What should change? {earns.on && <small>(optional with play to earn)</small>}</span>
            <textarea value={idea} onChange={(e) => { setIdea(e.target.value); setError(""); }} maxLength={1500} rows={6} placeholder="A new look, a new enemy, another rule, a different speed" />
          </label>
          <p className="chips"><span>Need a start?</span>{CHANGES.map(([n, c]) => <button key={n} type="button" onClick={() => { setIdea(idea.trim() ? `${idea.trim()} ${c}` : c); setError(""); }}>{n}</button>)}</p>
          <label><span>Name of your version <small>(optional)</small></span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          {!ticked && box}
          <PayButtons step={step} error={error} label="Remix it" onFree={() => order(free)} onPay={() => order(pay)} />
        </div>
        <div className="aside">
          {game && <Art game={game} />}
          <p>The original stays as it is. Your remix is a game of its own, with its own link, and its code is public too.</p>
          {game && <p className="links"><Link to="/play/$game" params={{ game: game.id }}>Play the original</Link><a href={game.code ?? game.source} target="_blank" rel="noopener">Its source code</a></p>}
        </div>
      </form>
    </>
  );
}

interface Job { kind: Kind; state: string; minutes: number; playable: boolean; earn?: Rule | null; remix: boolean; site: string | null; steps: { step: string; state: string; seat: string | null }[]; problem?: string }
const STEP: Record<string, string> = {
  "build website": "Building the game", "design critic": "Playing and reviewing it", "refine project": "Building the level", "adversarial review": "Checking it",
  "site content check": "Checking what it serves", contract: "Writing and testing the hook", deploy: "Putting the hook on the test network", host: "Publishing the game",
};
const over = (s: string) => ["completed", "blocked", "cancelled"].includes(s);

export function Made() {
  const { job } = useParams({ strict: false }) as { job: string };
  const listed = useGames().find((g) => g.job === job);
  const { data, error } = useQuery({
    queryKey: ["job", job], queryFn: async () => {
      const r = await fetch(`/api/job/${encodeURIComponent(job)}`), out = (await r.json()) as Job;
      if (r.status >= 500) throw new Error(out.problem); // IMD does not answer right now: keep the last view and ask again
      return out;
    },
    refetchInterval: (q) => (q.state.data && (over(q.state.data.state) || q.state.data.problem) ? false : 20_000),
  });
  usePlaying(data?.playable && listed ? listed.id : null);
  const title = savedOrders().find((o) => o.job === job)?.title ?? listed?.name ?? "A new game";
  if (!data) return <header className="intro"><h1>{error ? "One moment" : "Loading"}</h1>{error && <p>IMD does not answer right now. This page keeps trying.</p>}</header>;
  if (data.problem) return <header className="intro"><h1>Nothing here</h1><p>{data.problem} <Link to="/make">Make a game</Link></p></header>;
  if (data.playable) return (
    <div className="player">
      <h1 className="sr">{title}</h1>
      <div className="stage"><Frame url={`${MADE_HOST}/made/${job}/`} title={title} kind="made" />{data.earn && <Earn key={job} job={job} rule={listed?.earn ?? data.earn} />}</div>
      <p className="made-bar">
        <Link to="/">Do It For IMD</Link><span>New from the swarm. Nobody has reviewed this game yet.</span>
        {data.remix ? <Link to="/remix/$game" params={{ game: job }}>Remix it</Link> : data.site ? <a href={data.site} target="_blank" rel="noopener">Play with a test wallet on its own site</a> : <Link to="/make">Make your own</Link>}
      </p>
    </div>
  );
  const failed = data.state === "blocked" || data.state === "cancelled";
  return (
    <>
      <header className="intro">
        <h1>{failed ? "This one did not work" : data.state === "completed" ? "Your level is built" : `${title} is being built`}</h1>
        <p>{failed ? "The swarm could not finish this order. IMD does not refund it. You can try again with a simpler idea."
          : data.state === "completed" ? "A person looks at it first. Then it goes into Feed Squeek for everyone."
          : `${count(data.minutes, "minute")} so far. You can close this page and come back with the same link.`}</p>
      </header>
      <ol className="progress">
        {data.steps.map((s) => <li key={s.step} data-state={s.state === "accepted" ? "done" : failed ? "failed" : "open"}><b>{STEP[s.step] ?? s.step}</b><span>{s.state === "accepted" ? `Done${s.seat ? ` by agent #${s.seat}` : ""}` : failed ? "Stopped" : s.seat ? `Agent #${s.seat} is on it` : "Waiting"}</span></li>)}
      </ol>
      <p className="links after">{!job.startsWith("w-") && <a href={`https://explorer.imd.fun/jobs/${job}`} target="_blank" rel="noopener">Follow it on IMD</a>}<Link to="/">Play something meanwhile</Link></p>
    </>
  );
}
