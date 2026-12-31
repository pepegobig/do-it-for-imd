import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { findGame, ownHost, remixable, withMade } from "../shared/catalog.ts";
import type { Rule } from "../shared/earn.ts";
import type { HookRule } from "../shared/hook.ts";
import { pays, type PlayKind, PLAYS, type PlayRule, SIZES, WIN } from "../shared/hookplay.ts";
import { count, useArcade, useGames } from "./arcade.tsx";
import { Art } from "./art.tsx";
import { Extras, extrasFor, type ExtrasForm, extrasOrder } from "./extras.tsx";
import { ORDER_PRICE } from "./games.ts";
import { IDEAS, WORLDS } from "./ideas.ts";
import { GameLevel, LevelOrder, LevelSteps } from "./levels.tsx";
import { NotFound } from "./main.tsx";
import { type Kind, PayButtons, savedOrders, usePay } from "./order.tsx";
import { Player } from "./play.tsx";

const LOOKS = ["Surprise me", "Pixel art", "Cartoon", "Neon", "Paper cut-out", "Clean and simple"];

/** The plain hook game in practice mode, from the page that the swarm starts with (../../games/hook-games). */
const Preview = ({ kind, size }: { kind: PlayKind; size: number }) => <iframe key={kind} title={`Try ${PLAYS[kind].name}`} src={`${ownHost("hook-games")}/g/hook-games/?kind=${kind}&size=${size}`} loading="lazy" sandbox="allow-scripts allow-same-origin" />;

/** Where a finished game goes, with a picture of the place (the owner, 2026-12-31: a visitor must know the difference). */
const Place = ({ park }: { park: boolean }) => <img src={park ? "/place-park.webp" : "/place-wall.webp"} alt="" width={800} height={375} />;
const OWN: [PlayKind, string][] = [["toy", "Nobody, it's just for fun"], ["teams", "The side with more moves"], ["goal", "Everybody together"]];
/** A game that is only a v4 hook: which one or an own idea, its world, how long a round is, and what a win pays. */
function HookForm({ rule, set, idea, name, start, setIdea }: { rule: { kind: PlayKind; size: 0 | 1 | 2; win: string }; set: (r: { kind: PlayKind; size: 0 | 1 | 2; win: string }) => void; idea: string; name: string; start: (i: [string, string]) => void; setIdea: (x: string) => void }) {
  const mine = Object.values(WORLDS).flat().some(([n, i]) => i === idea && n === name); // a start that was not changed goes when the game changes
  const seconds = PLAYS[rule.kind].most[rule.size], own = !!PLAYS[rule.kind].own, take = (kind: PlayKind) => { set({ ...rule, kind }); if (mine) start(["", ""]); };
  return (
    <>
      <fieldset className="plays"><legend>Choose the game</legend>
        {(Object.keys(PLAYS) as PlayKind[]).filter((k) => !PLAYS[k].own).map((k) => (
          <label key={k}><input type="radio" name="play" checked={k === rule.kind} onChange={() => take(k)} /><b>{PLAYS[k].name}</b><span>{PLAYS[k].what}</span></label>
        ))}
        <label><input type="radio" name="play" checked={own} onChange={() => take("toy")} /><b>Describe your own</b><span>Your idea, in your words. You say what each press does.</span></label>
      </fieldset>
      <label>{own ? "Your game" : "Its world"}
        <textarea value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={1500} rows={own ? 6 : 4} placeholder={own ? "What happens when somebody presses the button? What do people see and hear? What changes when many people play?" : "Where does it play? Who is in it? What happens to the losers?"} />
      </label>
      {own && <fieldset><legend>Who wins?</legend><div className="chips">{OWN.map(([k, text]) => <button key={k} type="button" aria-pressed={k === rule.kind} onClick={() => take(k)}>{text}</button>)}</div><p className="hint">{PLAYS[rule.kind].what} The arcade counts the moves of everybody{pays(rule.kind) ? " and pays the winners" : ""}.</p></fieldset>}
      <div className="chips starts"><p>No idea yet? Take one of these and change it.</p>{WORLDS[rule.kind].map((w) => <button key={w[0]} type="button" aria-pressed={w[1] === idea} onClick={() => start(w)}>{w[0]}</button>)}</div>
      {pays(rule.kind) && <><fieldset><legend>One round</legend><div className="chips">{SIZES.map((s, i) => <button key={s} type="button" aria-pressed={i === rule.size} onClick={() => set({ ...rule, size: i as 0 | 1 | 2 })}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}<span className="soft">up to {seconds < 120 ? `${seconds} seconds` : `${seconds / 60} minutes`}</span></div></fieldset>
      <label className="earn-pays">A win pays<input type="number" inputMode="numeric" min={1} max={WIN.most} value={rule.win} onChange={(e) => set({ ...rule, win: e.target.value })} />$DOITFORIMD to each winner</label></>}
    </>
  );
}

/** Continues an order that was paid before the page closed. */
function useResume(resume: () => void) {
  const once = useRef(false);
  useEffect(() => { if (!once.current) { once.current = true; resume(); } });
}

export function Make() {
  const { kind, earn, hook, like, of } = useSearch({ strict: false }) as { kind?: "level" | "hook"; earn?: true; hook?: true; like?: string; of?: string }, level = kind === "level", pure = kind === "hook", v4 = pure || !!hook, go = useNavigate(); // v4: this is the page for v4 hooks. Games without one have a page of their own (the owner, 2026-12-30)
  const [rule, setRule] = useState<{ kind: PlayKind; size: 0 | 1 | 2; win: string }>({ kind: "tug", size: 0, win: String(WIN.usual) });
  const [idea, setIdea] = useState(() => { const g = like ? findGame(like) : undefined; return g ? `A new game with this idea: ${g.line} ` : ""; }), [name, setName] = useState(""), [look, setLook] = useState(LOOKS[0]!), [extras, setExtras] = useState(() => extrasFor(undefined, earn, hook));
  const orders = usePay(), { pay, free, resume, step, error, setError } = orders;
  useResume(resume);
  const mine = savedOrders(), state = useArcade(), grows = useGames().find((g) => g.job === of);
  if (level && of && state && !grows?.levels) return <header className="intro"><h1>No new levels here</h1><p>The levels of this game are not files that the swarm can add to. You can remix the game instead. <Link to="/remix/$game" params={{ game: of }}>Remix it</Link></p></header>;
  const start = ([n, i]: [string, string]) => { setIdea(i); setName(n); setError(""); };
  function any() { const others = IDEAS.filter(([n]) => n !== name); start(others[Math.floor(Math.random() * others.length)]!); }
  const turn = (to: "pure" | "own") => { setError(""); setIdea(""); setName(""); setExtras(extrasFor(undefined, true, true)); void go({ to: "/make", search: to === "pure" ? { kind: "hook" } : { hook: true }, replace: true, resetScroll: false }); };
  function order(how: typeof pay) {
    if (pure) {
      const own = !!PLAYS[rule.kind].own, fun = !pays(rule.kind), win = fun ? 0 : Number(rule.win || NaN);
      if (idea.trim().length < (own ? 20 : 10)) return setError(own ? "Tell us a bit more about your game: what happens with each move, and what people see." : "Tell us where the game plays and who is in it.");
      if (!fun && !(Number.isInteger(win) && win >= 1 && win <= WIN.most)) return setError(`A win pays a whole number from 1 to ${WIN.most}.`);
      return void how("game", name.trim() || (own ? "My fidget game" : PLAYS[rule.kind].name), { idea, name, look, play: { ...rule, ...(fun ? { size: 0 } : {}), win } });
    }
    if (idea.trim().length < 20) return setError("Tell us a bit more about the game: what the player does, and how a round ends.");
    const { problem, ...ticked } = extrasOrder(extras);
    if (problem) return setError(problem);
    void how("game", name.trim() || "My game", { idea, name, look, ...ticked });
  }
  return (
    <>
      <header className="intro">
        <h1>{level ? `Make a level for ${of ? grows?.name ?? "this game" : "Feed Squeek"}` : pure ? "Commission a fidget game" : v4 ? "Commission a game with a v4 hook" : "Commission a game"}</h1>
        <p>{level ? of ? "Say what the level is like. The IMD swarm builds it, and everybody can play it in the game." : "Describe a room and choose the weapon. The IMD swarm builds the level." : pure ? "A small game for the fidget park, where the presses make real v4 hook swaps. The IMD swarm builds it, and it gets its own stand." : v4 ? "A full game for the wall of games, where real swaps do something. The IMD swarm builds it, and we open its pool." : "Say what you want to play. The IMD swarm builds it, and it hangs on the wall of games."}</p>
      </header>
      <form onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="order">
          <div className="sheet">
            {level ? of ? <GameLevel key={of} of={of} game={grows?.name ?? "this game"} orders={orders} /> : <LevelOrder orders={orders} /> : <>
            {v4 && <fieldset className="switch"><legend>Where should your game be?</legend>
              <label><input type="radio" name="what" checked={pure} onChange={() => turn("pure")} /><Place park /><b>For the fidget park</b><span>A small game with one or two buttons that everybody plays together. The presses make real swaps. It stands in the park.</span></label>
              <label><input type="radio" name="what" checked={!pure} onChange={() => turn("own")} /><Place park={false} /><b>For the wall of games</b><span>A full game that people open and play, with a spot where they swap. It hangs on the wall.</span></label>
            </fieldset>}
            {!v4 && <div className="goes"><Place park={false} /><p><b>This game hangs on the wall of games.</b> Do you want a small game for the fidget park, where the presses make real swaps? <Link to="/make" search={{ kind: "hook" }}>Commission a fidget game</Link></p></div>}
            {pure ? <HookForm rule={rule} set={(x) => { setRule(x); setError(""); }} idea={idea} name={name} start={start} setIdea={(x) => { setIdea(x); setError(""); }} /> : <>
            <label>Your idea
              <textarea value={idea} onChange={(e) => { setIdea(e.target.value); setError(""); }} maxLength={1500} rows={6} placeholder="What does the player do? How does a round end? What is different in each level?" />
            </label>
            <div className="chips starts"><p>No idea yet? Take one of these and change it.</p><button type="button" className="any" onClick={any}>Pick one for me</button>{IDEAS.map((i) => <button key={i[0]} type="button" aria-pressed={i[1] === idea} onClick={() => start(i)}>{i[0]}</button>)}</div>
            </>}
            <label><span>Name <small>(optional)</small></span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
            <fieldset><legend>Look</legend><div className="chips">{LOOKS.map((l) => <button key={l} type="button" aria-pressed={l === look} onClick={() => setLook(l)}>{l}</button>)}</div></fieldset>
            {!pure && <Extras value={extras} only={v4 ? "hook" : "earn"} set={(e) => { setExtras(e); setError(""); }} />}
            <PayButtons step={step} error={error} label="Make it" onFree={() => order(free)} onPay={() => order(pay)} />
            </>}
          </div>
          <ol className="steps">
            {level ? <LevelSteps game={of ? grows?.name ?? "the game" : undefined} /> : <>
              {pure && <li className="try"><h3>Try it</h3><Preview kind={rule.kind} size={rule.size} /><p>{PLAYS[rule.kind].own ? "This shows only the plain rules, with computer players. The swarm builds the game that you describe." : "This is the plain version with computer players. The swarm gives it your world."}</p></li>}
              <li><h3>One agent builds it</h3><p>A second agent plays and reviews it. You get a page to watch the progress. Usually it takes 45 minutes to 2 hours.</p></li>
              {pure ? <li><h3>It stands in the fidget park</h3><p>Your game gets its own stand in the park by itself, and its own link. It is not on the wall of games.</p></li> : <li><h3>It hangs on the wall of games</h3><p>Your game goes up on the wall by itself, first in the row of new games, and gets its own link.</p></li>}
              {pure ? <li><h3>Free for players</h3><p>Every move is free. The donations make one real swap for all free moves together, in the pool of your game.{pays(rule.kind) && " Winners who play for free get $DOITFORIMD."}</p></li>
                : extras.hook ? <li><h3>We open its pool</h3><p>Your game gets its own pool in our audited contract on Ethereum. You need no coins and no wallet for that.</p></li>
                : <li><h3>Others keep it growing</h3><p>Its levels are files, so anybody can order a new level for your game.</p></li>}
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
const KIND: Record<Kind, string> = { game: "Game", remix: "Remix", level: "Level" };

const CHANGES: [string, string][] = [
  ["One more level", "Add one more level: a new place with its own look and one new danger. The player can choose it on the first screen."],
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
  const was = extrasFor(game), extras = chosen ?? (ticked ? { ...was, earn: true } : was), adds = !game?.play && ((extras.earn && !was.earn) || (extras.hook && !was.hook)); // adding one of them is a change too
  const { pay, free, resume, step, error, setError } = usePay();
  useResume(resume);
  if (game ? !remixable(game) : !made) return <NotFound />;
  const title = game?.name ?? saved?.title ?? "this game";
  function order(how: typeof pay) {
    if (idea.trim().length < 15 && (idea.trim() || !adds)) return setError("Tell us what should change in the game.");
    const { problem, ...on } = game?.play ? { problem: undefined } : extrasOrder(extras); // the arcade keeps the rules of a pure hook game
    if (problem) return setError(problem);
    void how("remix", name.trim() || `${title} remix`, { of, idea: idea.trim(), name, ...on });
  }
  const box = !game?.play && <Extras value={extras} set={(e) => { setExtras(e); setError(""); }} />;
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

interface Job { kind: Kind; state: string; minutes: number; playable: boolean; earn?: Rule | null; hook?: HookRule | null; play?: PlayRule | null; remix: boolean; of?: string; level?: "in" | "waiting" | "refused"; steps: { step: string; state: string; seat: string | null }[]; problem?: string }
const STEP: Record<string, string> = {
  "build website": "Building the game", "design critic": "Playing and reviewing it", "refine project": "Building the level", "adversarial review": "Checking it",
  "site content check": "Checking what it serves", host: "Publishing the game",
};
const over = (s: string) => ["completed", "blocked", "cancelled"].includes(s);

export function Made() {
  const { job } = useParams({ strict: false }) as { job: string };
  const games = useGames(), listed = games.find((g) => g.job === job);
  const { data, error } = useQuery({
    queryKey: ["job", job], queryFn: async () => {
      const r = await fetch(`/api/job/${encodeURIComponent(job)}`), out = (await r.json()) as Job;
      if (r.status >= 500) throw new Error(out.problem); // IMD does not answer right now: keep the last view and ask again
      return out;
    },
    refetchInterval: (q) => (q.state.data && ((over(q.state.data.state) && q.state.data.level !== "waiting") || q.state.data.problem) ? false : 20_000),
  });
  const title = savedOrders().find((o) => o.job === job)?.title ?? listed?.name ?? "A new game";
  // The arcade lists a finished game a minute or two later. Until then this page knows enough to show it in the full player.
  const fresh = useMemo(() => (data?.playable ? withMade([{ job, kind: data.kind === "remix" ? "remix" : "game", name: title, added: "", source: null, cover: false, ...(data.earn ? { earn: data.earn } : {}), ...(data.hook ? { hook: data.hook } : {}), ...(data.play ? { play: data.play } : {}) }]).find((g) => g.job === job) : undefined), [data, job, title]);
  if (!data) return <header className="intro"><h1>{error ? "One moment" : "Loading"}</h1>{error && <p>IMD does not answer right now. This page keeps trying.</p>}</header>;
  if (data.problem) return <header className="intro"><h1>Nothing here</h1><p>{data.problem} <Link to="/make">Make a game</Link></p></header>;
  if (data.playable) return <Player id={job} fresh={fresh} />;
  const to = data.of ? games.find((g) => g.job === data.of) : undefined, into = to?.name ?? "the game";
  const failed = data.state === "blocked" || data.state === "cancelled" || data.level === "refused";
  return (
    <>
      <header className="intro">
        <h1>{failed ? "This one did not work" : data.level === "in" ? "Your level is in the game" : data.state === "completed" ? "Your level is built" : `${title} is being built`}</h1>
        <p>{failed ? "The swarm could not finish this order. IMD does not refund it. You can try again with a simpler idea."
          : data.level === "in" ? `Everybody can play it in ${into} now. If you had the game open, restart it.`
          : data.of && data.state === "completed" ? `It goes into ${into} by itself in a few minutes.`
          : data.state === "completed" ? "A person looks at it first. Then it goes into Feed Squeek for everyone."
          : `${count(data.minutes, "minute")} so far. You can close this page and come back with the same link.`}</p>
      </header>
      {data.level === "in" && data.of && <p className="chips"><Link to="/play/$game" params={{ game: data.of }} className="button">Play {into}</Link><Link to="/make" search={{ kind: "level", of: data.of }} className="button plain">Make another level</Link></p>}
      <ol className="progress">
        {data.steps.map((s) => <li key={s.step} data-state={s.state === "accepted" ? "done" : failed ? "failed" : "open"}><b>{STEP[s.step] ?? s.step}</b><span>{s.state === "accepted" ? `Done${s.seat ? ` by agent #${s.seat}` : ""}` : failed ? "Stopped" : s.seat ? `Agent #${s.seat} is on it` : "Waiting"}</span></li>)}
      </ol>
      <p className="links after"><a href={`https://explorer.imd.fun/jobs/${job}`} target="_blank" rel="noopener">Follow it on IMD</a><Link to="/">Play something meanwhile</Link></p>
    </>
  );
}
