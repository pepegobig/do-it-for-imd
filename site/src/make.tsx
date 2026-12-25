import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { findGame, MADE_HOST, remixable } from "../shared/catalog.ts";
import type { Rule } from "../shared/earn.ts";
import type { HookRule } from "../shared/hook.ts";
import { count, useArcade, useGames, usePlaying } from "./arcade.tsx";
import { Art } from "./art.tsx";
import { Earn, leftOf } from "./earn.tsx";
import { Extras, extrasFor, type ExtrasForm, extrasOrder } from "./extras.tsx";
import { GameSwap } from "./gameswap.tsx";
import { ORDER_PRICE } from "./games.ts";
import { IDEAS } from "./ideas.ts";
import { LevelOrder, LevelSteps } from "./levels.tsx";
import { NotFound } from "./main.tsx";
import { type Kind, PayButtons, savedOrders, usePay } from "./order.tsx";
import { Frame } from "./play.tsx";

const LOOKS = ["Surprise me", "Pixel art", "Cartoon", "Neon", "Paper cut-out", "Clean and simple"];

/** Continues an order that was paid before the page closed. */
function useResume(resume: () => void) {
  const once = useRef(false);
  useEffect(() => { if (!once.current) { once.current = true; resume(); } });
}

export function Make() {
  const { kind, earn, hook, like } = useSearch({ strict: false }) as { kind?: "level"; earn?: true; hook?: true; like?: string }, level = kind === "level";
  const [idea, setIdea] = useState(() => { const g = like ? findGame(like) : undefined; return g ? `A new game with this idea: ${g.line} ` : ""; }), [name, setName] = useState(""), [look, setLook] = useState(LOOKS[0]!), [extras, setExtras] = useState(() => extrasFor(undefined, earn, hook));
  const orders = usePay(), { pay, free, resume, step, error, setError } = orders;
  useResume(resume);
  const mine = savedOrders();
  const start = ([n, i]: [string, string]) => { setIdea(i); setName(n); setError(""); };
  function any() { const others = IDEAS.filter(([n]) => n !== name); start(others[Math.floor(Math.random() * others.length)]!); }
  function order(how: typeof pay) {
    if (idea.trim().length < 20) return setError("Tell us a bit more about the game: what the player does, and how a round ends.");
    const { problem, ...ticked } = extrasOrder(extras);
    if (problem) return setError(problem);
    void how("game", name.trim() || "My game", { idea, name, look, ...ticked });
  }
  return (
    <>
      <header className="intro">
        <h1>{level ? "Add a level" : "Make a game"}</h1>
        <p>{level ? "Describe a room for Feed Squeek and choose the weapon. The IMD swarm builds the level." : "Say what you want to play. The IMD swarm builds it, and you play it here."}</p>
      </header>
      <form onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="order">
          <div className="sheet">
            {level ? <LevelOrder orders={orders} /> : <>
            <label>Your idea
              <textarea value={idea} onChange={(e) => { setIdea(e.target.value); setError(""); }} maxLength={1500} rows={6} placeholder="What does the player do? How does a round end? What is different in each level?" />
            </label>
            <div className="chips starts"><p>No idea yet? Take one of these and change it.</p><button type="button" className="any" onClick={any}>Pick one for me</button>{IDEAS.map((i) => <button key={i[0]} type="button" aria-pressed={i[1] === idea} onClick={() => start(i)}>{i[0]}</button>)}</div>
            <label><span>Name <small>(optional)</small></span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
            <fieldset><legend>Look</legend><div className="chips">{LOOKS.map((l) => <button key={l} type="button" aria-pressed={l === look} onClick={() => setLook(l)}>{l}</button>)}</div></fieldset>
            <Extras value={extras} set={(e) => { setExtras(e); setError(""); }} />
            <PayButtons step={step} error={error} label="Make it" onFree={() => order(free)} onPay={() => order(pay)} />
            </>}
          </div>
          <ol className="steps">
            {level ? <LevelSteps /> : <>
              <li><h3>One agent builds it</h3><p>A second agent plays and reviews it. You get a page to watch the progress. Usually it takes 45 minutes to 2 hours.</p></li>
              <li><h3>It joins the arcade</h3><p>Your game gets its own link and shows up in the list of games by itself.</p></li>
              {extras.hook ? <li><h3>We open its pool</h3><p>Your game gets its own pool in our audited contract on Ethereum. You need no coins and no wallet for that.</p></li>
                : <li><h3>Others keep it growing</h3><p>Its levels are made so that the swarm can add more. We open the best games for level orders.</p></li>}
              <li><h3>Good to know</h3><p>Your idea and the game are public and open source. If you pay {ORDER_PRICE} IMD yourself, it goes straight to IMD, and IMD does not refund a build that fails.</p></li>
            </>}
          </ol>
        </div>
      </form>
      {mine.length > 0 && (
        <section className="block">
          <div className="head"><h2>Your orders</h2></div>
          <ul className="mine">{mine.map((o) => <li key={o.job}><Link to="/made/$job" params={{ job: o.job }}>{o.title}</Link><span>{KIND[o.kind] ?? "Game"}, {new Date(o.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}
const KIND: Record<Kind, string> = { game: "Game", remix: "Remix", level: "Feed Squeek level" };

const CHANGES: [string, string][] = [
  ["Harder", "Make it harder: the pace rises faster, and there is one new danger from the second minute on."],
  ["New look", "Give it a new look: a snowy night with warm lights, and new colours for everything that moves."],
  ["Boss", "Add a boss at the end of each level, with two attacks that the player can read in time."],
  ["Two players", "Let two players play on one keyboard, against each other."],
];

export function Remix() {
  const { game: of } = useParams({ strict: false }) as { game: string }, { earn: ticked } = useSearch({ strict: false }) as { earn?: true }, game = useGames().find((g) => g.id === of || g.job === of);
  const saved = savedOrders().find((o) => o.job === of), made = /^[0-9a-f-]{36}$/.test(of);
  const [idea, setIdea] = useState(""), [name, setName] = useState(""), [chosen, setExtras] = useState<ExtrasForm | null>(null);
  // A game that pays or has swaps keeps them in the remix, until the visitor changes that.
  const was = extrasFor(game), extras = chosen ?? (ticked ? { ...was, earn: true } : was), adds = (extras.earn && !was.earn) || (extras.hook && !was.hook); // adding one of them is a change too
  const { pay, free, resume, step, error, setError } = usePay();
  useResume(resume);
  if (game ? !remixable(game) : !made) return <NotFound />;
  const title = game?.name ?? saved?.title ?? "this game";
  function order(how: typeof pay) {
    if (idea.trim().length < 15 && (idea.trim() || !adds)) return setError("Tell us what should change in the game.");
    const { problem, ...on } = extrasOrder(extras);
    if (problem) return setError(problem);
    void how("remix", name.trim() || `${title} remix`, { of, idea: idea.trim(), name, ...on });
  }
  const box = <Extras value={extras} set={(e) => { setExtras(e); setError(""); }} />;
  return (
    <>
      <header className="intro"><h1>{ticked ? `Make ${title} play to earn` : `Remix ${title}`}</h1><p>{ticked ? "Choose how players earn. You can change more in the game too." : "Say what should change."} The swarm takes the public code of the game, builds your version and names the original.</p></header>
      <form className="order" onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="sheet">
          {ticked && box}
          <label><span>What should change? {adds && <small>(optional with what you ticked)</small>}</span>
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

interface Job { kind: Kind; state: string; minutes: number; playable: boolean; earn?: Rule | null; hook?: HookRule | null; remix: boolean; steps: { step: string; state: string; seat: string | null }[]; problem?: string }
const STEP: Record<string, string> = {
  "build website": "Building the game", "design critic": "Playing and reviewing it", "refine project": "Building the level", "adversarial review": "Checking it",
  "site content check": "Checking what it serves", host: "Publishing the game",
};
const over = (s: string) => ["completed", "blocked", "cancelled"].includes(s);

export function Made() {
  const { job } = useParams({ strict: false }) as { job: string };
  const listed = useGames().find((g) => g.job === job), pot = useArcade()?.pots[job];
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
      <div className="stage"><Frame url={`${MADE_HOST}/made/${job}/`} title={title} kind="made" />{data.earn && <Earn key={job} job={job} rule={{ ...data.earn, ...pot }} host={MADE_HOST} swaps={!!pot?.pool} />}{data.earn && data.hook && <GameSwap id={job} host={MADE_HOST} pool={pot?.pool} hook={data.hook} swaps={pot?.swaps} pot={leftOf(pot ?? {})} />}</div>
      <p className="made-bar">
        <Link to="/">Do It For IMD</Link><span>New from the swarm. Nobody has reviewed this game yet.</span>
        {data.remix ? <Link to="/remix/$game" params={{ game: job }}>Remix it</Link> : <Link to="/make">Make your own</Link>}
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
      <p className="links after"><a href={`https://explorer.imd.fun/jobs/${job}`} target="_blank" rel="noopener">Follow it on IMD</a><Link to="/">Play something meanwhile</Link></p>
    </>
  );
}
