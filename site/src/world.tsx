// The front page: a dark room, pepe with his back to you, and the v4hook door. Behind it is a hall with the wall of games and the fidget park.
// The space itself is in world/ and comes in a file of its own. This page tells it what is new, and makes the swaps. Without WebGL there is the plain list.
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Game, hooked, FEATURED, remixable } from "../shared/catalog.ts";
import { ago, called } from "../shared/kings.ts";
import { age, rowsOf } from "../shared/rows.ts";
import type { State } from "../shared/types.ts";
import type { Standing } from "../shared/fidget.ts";
import { isToy, type Toy } from "../shared/toys.ts";
import { count, useArcade, useGames } from "./arcade.tsx";
import { useRally } from "./court.tsx";
import { golden, onGolden } from "./golden.ts";
import { brief, Donate, Home } from "./home.tsx";
import { Crown } from "./icons.tsx";
import { freePress, nice, useOwnSwap } from "./presses.ts";
import type { Space, Spot } from "./world/space.ts";
import type { Tile } from "./world/wall.ts";

/** A browser that draws 3D without a graphics card would stand still for half a minute, so it gets the plain list. #room and #test ask for the room anyway. */
const drawable = () => { try { const c = document.createElement("canvas"), g = c.getContext("webgl2", { failIfMajorPerformanceCaveat: !/^#(room$|test$|see-)/.test(location.hash) }) as WebGL2RenderingContext | null, soft = !location.hash && /swiftshader|llvmpipe|software|basic render/i.test(String(g?.getParameter(g.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? 7937))); g?.getExtension("WEBGL_lose_context")?.loseContext(); return !!g && !soft; } catch { return false; } };
const asks = () => /^#see-([0-9a-f-]{36})$/.exec(location.hash)?.[1]; // the progress page of a fidget leads straight to it
let been = false; // somebody who comes back from a game is still in the hall. A fresh page starts at the door
const tileOf = (g: Game, state: State | undefined, note: string): Tile => ({ id: g.id, name: g.name, art: g.art ?? null, note, king: g.earn?.king ? called(g.earn.king) : null, tokens: g.earn?.king?.tokens.toLocaleString("en-US") ?? "", earn: !!g.earn, hook: hooked(g), star: g.id === FEATURED });
const NEAR: Partial<Record<Spot, string>> = { table: "Hit the ball", sign: "Spin the sign", gong: "Hit the gong", wave: "Send Adam surfing", slot: "Pull the lever", van: "Climb into the van", pot: "Donate", game: "Commission a game", hook: "Commission fidget game", kings: "See the leaderboard" };
const WALKS: [Spot, string][] = [["games", "Games"], ["table", "Ping-pong"], ["sign", "Spin"], ["gong", "Gong"], ["wave", "Surf"], ["slot", "Slots"], ["van", "Cinema"], ["pot", "Pot"]]; // the two commissions have their signs in the room, and need no button here (the owner, 2026-12-31)
const STARTS: Record<"hit" | Toy, string> = { hit: "Nice hit! The ball flies until Ethereum confirms the swap.", door: "You turned the knob. That is a real swap, and Ethereum confirms it now.", sign: "Wheee! It spins until Ethereum confirms your swap.", gong: "Goooong! It rings until Ethereum confirms your swap.", wave: "Cowabunga! Adam rides until Ethereum confirms your swap.", slot: "Here we go! The last wheel spins until Ethereum confirms your swap." };
interface News { id: number; text: string; link: string; busy: boolean }

export function World() {
  const [plain, setPlain] = useState(() => !drawable());
  return plain ? <Home /> : <Room fail={() => setPlain(true)} />;
}

function Room({ fail }: { fail: () => void }) {
  const state = useArcade(), games = useGames(), rally = useRally(), client = useQueryClient(), go = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null), bubble = useRef<HTMLParagraphElement>(null), space = useRef<Space | null>(null), pot = useRef<HTMLDialogElement>(null), swap = useRef<HTMLDialogElement>(null), label = useRef<HTMLSpanElement>(null), lines = useRef<Promise<void>>(Promise.resolve()), waiting = useRef(new Set<string>()), filled = useRef(false), standing = useRef<Promise<Standing[]>>(Promise.resolve([]));
  const [phase, setPhase] = useState<"load" | "door" | "walk" | "in">("load"), [picked, setPicked] = useState<Tile | null>(null), [near, setNear] = useState<Spot | null>(null), [news, setNews] = useState<News[]>([]), [gold, setGold] = useState(golden), [quiet, setQuiet] = useState(false), [slow, setSlow] = useState(false), [note, setNote] = useState(""), [hint, setHint] = useState(false), [seated, setSeated] = useState(false), [made, setMade] = useState(false); // made: the space is there and can be furnished
  const own = useOwnSwap(setNote, () => space.current?.cheer());

  const tell = useCallback((text: string, link = "", busy = false) => { const id = Date.now() + Math.random(); setNews((n) => [...n.filter((x) => x.busy).slice(-1), { id, text, link, busy }]); if (!busy) setTimeout(() => setNews((n) => n.filter((x) => x.id !== id)), 11_000); return id; }, []);
  /** Ethereum takes one swap after the other from the same visitor, so the next one waits here until the one before is over. */
  const press = useCallback((what: "hit" | Toy | (string & {}), starts = STARTS[what as Toy] ?? "") => {
    if (waiting.current.has(what)) return;
    waiting.current.add(what); const behind = waiting.current.size > 1, id = tell(behind ? `${starts.split(/[!.]/)[0]}! Your last swap is still on its way, and this one goes next.` : starts, "", true);
    lines.current = lines.current.then(async () => {
      let out = await freePress(what); for (let i = 0; i < 4 && out.wait; i++) { await new Promise((ok) => setTimeout(ok, 5000)); out = await freePress(what); }
      waiting.current.delete(what); setNews((n) => n.filter((x) => x.id !== id)); const text = out.note.replace(/^\w/, (c) => c.toUpperCase()); tell(what === "door" && !out.ok ? `The door is open. No swap this time: ${out.note}` : text, out.link); if (out.ok) { space.current?.sound.good(); void client.invalidateQueries({ queryKey: ["state"] }); }
    });
  }, [client, tell]);

  const act = useRef<(what: Spot) => void>(() => {});
  act.current = (what) => {
    const s = space.current; if (!s) return;
    if (what === "door") { if (phase !== "door") return; if (!golden()) press("door"); return void s.enter(); }
    if (what === "table") { if (!s.canHit || waiting.current.has("hit")) return void tell(rally?.r.ball ? `${rally.r.ball.who} hit it. Wait until the ball lands.` : "The ball is on its way."); s.play("table"); return press("hit"); }
    if (isToy(what)) { s.play(what); if (rally?.r.toys?.[what].on && !waiting.current.has(what)) return void tell(`${rally.r.toys[what].on!.who} did it a moment ago. The next swap can go when Ethereum has confirmed that one.`); return press(what); }
    if (what.startsWith("f:")) { const job = what.slice(2), about = s.about(what); s.play(what as `f:${string}`); const on = rally?.r.fidgets?.[job]?.on; if (on && !waiting.current.has(job)) return void tell(`${on.who} did it a moment ago. The next swap can go when Ethereum has confirmed that one.`); return press(job, `${about?.name ?? "Here it goes"}! It goes on until Ethereum confirms your swap.`); }
    if (what === "van") return void s.climb(true);
    if (what === "pot") return void pot.current?.showModal(); if (what === "game") return void go({ to: "/make" }); if (what === "hook") return void go({ to: "/make", search: { kind: "hook" } }); if (what === "kings") return void go({ to: "/leaderboard" });
  };

  useEffect(() => {
    let dead = false; const el = canvas.current!; document.body.dataset.page = "space";
    standing.current = Promise.race([fetch("/api/fidgets").then((r) => r.json() as Promise<{ fidgets?: Standing[] }>).then((r) => r.fidgets ?? []), new Promise<Standing[]>((ok) => setTimeout(() => ok([]), 6000))]).catch(() => []); // without them the park opens as well
    void import("./world/space.ts").then(async ({ Space: Made }) => {
      if (dead) return; const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, tag = () => label.current;
      const s = new Made(el, { act: (w) => act.current(w), pick: setPicked, near: setNear, seated: setSeated, slow: () => setSlow(true), hover: (text, x, y) => { const l = tag(); if (!l) return; l.hidden = !text; if (text) { l.textContent = text; l.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; } }, phase: (p) => { if (p === "in") { been = true; try { if (!localStorage.getItem("imd-hall")) { localStorage.setItem("imd-hall", "1"); setHint(true); setTimeout(() => setHint(false), 12_000); } } catch { /* private window */ } } setPhase(p); } }, calm);
      space.current = s; setMade(true); setQuiet(s.sound.quiet); if (asks()) been = true; await s.start(been, golden()); if (dead) return; if (!been) setPhase("door"); if (location.hash === "#test") Object.assign(window, { space: s });
    }).catch((e) => { console.error(e); if (!dead) fail(); });
    const stop = onGolden(() => { setGold(true); space.current?.golden(true); });
    return () => { dead = true; stop(); setMade(false); delete document.body.dataset.page; space.current?.stop(); space.current = null; };
  }, [fail]);

  // the wall is hung once, when the numbers are here, so that no game moves away under a finger
  useEffect(() => {
    if (filled.current) return; const hang = (s: State | undefined) => { if (!space.current || filled.current) return; filled.current = true; const rows = rowsOf(games, s?.plays ?? {}), now = Date.now(), plays = (g: Game) => count(s?.plays[g.id] ?? 0, "play"); void space.current.furnish({ top: rows.top.map((g) => tileOf(g, s, plays(g))), fresh: rows.fresh.map((g) => tileOf(g, s, age(g.added!, now))), all: rows.all.map((g) => tileOf(g, s, plays(g))) }, standing.current).then(() => { const job = asks(); if (job) space.current?.visit(`f:${job}`); }).catch((e) => { console.error(e); fail(); }); };
    if (!made) return; if (state) return hang(state); const late = setTimeout(() => hang(undefined), 7000); return () => clearTimeout(late); // without the numbers there is no row of the most played games
  }, [state, games, made, fail]);
  useEffect(() => { if (space.current && state) space.current.count({ pool: ([["IMD", state.pool?.total], ["$imdUSD", state.pool?.imdusd], ["ETH", state.pool?.eth], ["$DOITFORIMD", state.pool?.token]] as const).map(([name, have]) => ({ name, have: brief(have) })), kings: (state.kings?.top ?? []).map((k, i) => ({ place: i + 1, who: called(k), tokens: k.tokens.toLocaleString("en-US") })), news: state.kings?.news ? `${called(state.kings.news)} took ${games.find((g) => g.id === state.kings?.news?.game)?.name.split(":")[0] ?? "a crown"} ${ago(state.kings.news.at, Date.now())}` : null }); }, [state, games, phase]);
  useEffect(() => { if (space.current) { space.current.rally = rally; space.current.toys = rally?.r.toys ?? null; space.current.fidgets = rally?.r.fidgets ?? {}; } }, [rally, phase]);
  useEffect(() => { // the bubble stays at his mouth
    if (phase !== "door") return; let raf = 0; const follow = () => { raf = requestAnimationFrame(follow); const b = bubble.current, s = space.current; if (b && s) { const m = s.mouth(); b.style.transform = `translate(${Math.round(m.x)}px, ${Math.round(m.y)}px)`; } }; follow(); return () => cancelAnimationFrame(raf);
  }, [phase]);

  const game = picked && games.find((g) => g.id === picked.id), mute = () => { const s = space.current; if (s) { s.sound.start(); s.sound.mute(!s.sound.quiet); setQuiet(s.sound.quiet); } };
  return (
    <div className="space in-world" data-phase={phase}>
      <h1 className="sr">Do It For IMD, an arcade behind the v4hook door</h1>
      <canvas ref={canvas} tabIndex={0} aria-label="A room in 3D. The buttons on this page do the same things." />
      <div className="veil" aria-hidden={phase !== "load"}><p role="status">{phase === "load" ? "Lights on…" : ""}</p></div>
      <span ref={label} className="tip" hidden aria-hidden="true" />
      {phase === "door" && <>
        <p ref={bubble} className="bubble"><b>{gold ? "golden door! walk right in" : "turn the door knob"}</b></p>
        <div className="doorstep">
          <button type="button" className="button knob" onClick={() => act.current("door")}>{gold ? "Walk in" : "Turn the door knob"}</button>{/* for the keyboard and screen readers: everybody else taps the door */}
          <p>{gold ? "Tap the knob. You made a real swap, so this door is golden for you." : <>Tap the knob. It makes one free, real swap with the donation pot, and you need no wallet. <button type="button" className="linkish" onClick={() => { setNote(""); own.start(rally?.r.side ?? "right"); swap.current?.showModal(); }}>Swap my own coins for a golden door</button></>}</p>
        </div>
      </>}
      {phase === "in" && <>
        {hint && !seated && <p className="hint-in" role="status">Drag to look around. Tap the floor, a toy or a game to go there. W, A, S and D work too.</p>}
        {seated && <button type="button" className="button here out" onClick={() => space.current?.climb(false)}>Climb out<kbd>E</kbd></button>}
        {near && !picked && !seated && <button type="button" className="button here" onClick={() => act.current(near)}>{NEAR[near] ?? space.current?.about(near)?.button}<kbd>E</kbd></button>}
        {picked && game && <section className="picked" aria-label={game.name}>
          <h2>{game.name}</h2><p>{game.line}</p>
          <p className="facts">{game.earn && <span className="pay">Play to earn</span>}{hooked(game) && <span className="hook">v4 hook</span>}{picked.king && <span className="king"><Crown />{picked.king} {picked.tokens}</span>}<span>{count(state?.plays[game.id] ?? 0, "play")}</span></p>
          <p className="acts"><Link to="/play/$game" params={{ game: game.id }} className="button">Play</Link>{remixable(game) && <Link to="/remix/$game" params={{ game: game.job ?? game.id }} className="button plain">Remix</Link>}<button type="button" className="linkish" onClick={() => { space.current?.leave(); setPicked(null); }}>Back to the room</button></p>
        </section>}
        {!seated && <nav className="walks" aria-label="Walk to">{WALKS.map(([id, name]) => <button key={id} type="button" onClick={() => space.current?.visit(id)}>{name}</button>)}</nav>}
      </>}
      <div className="corner"><button type="button" onClick={mute} aria-pressed={!quiet} aria-label="Sound">{quiet ? "Sound off" : "Sound on"}</button><Link to="/games">Plain list</Link></div>
      <div className="news" role="status">{slow && <p>This room is slow on this device. <Link to="/games">Open the plain list</Link></p>}{news.map((n) => <p key={n.id} data-busy={n.busy || undefined}>{n.text} {n.link && <a href={n.link} target="_blank" rel="noopener">See it</a>}</p>)}</div>
      <dialog ref={pot} className="more potbox" aria-labelledby="donate" onClick={(e) => { if (e.target === pot.current) pot.current?.close(); }}><div><Donate state={state} /><button type="button" className="ghost" onClick={() => pot.current?.close()}>Close</button></div></dialog>
      <dialog ref={swap} className="more" aria-labelledby="own" onClick={(e) => { if (e.target === swap.current) swap.current?.close(); }}><div>
        <h2 id="own">A golden door</h2>
        {gold ? <p>Done. From now on this door is golden for you, and you just walk in.</p> : <p>Make one swap with your own coins in the $DOITFORIMD pool on Ethereum. You keep what you get, and 1% goes into the pot, which lets people play for free. Prices can fall as well as rise.</p>}
        {!gold && <form className="ownswap" onSubmit={(e) => { e.preventDefault(); void own.press(); }}><label>Amount of {own.from}<input value={own.amount} onChange={(e) => own.type(e.target.value)} inputMode="decimal" maxLength={16} disabled={own.busy} /></label><button type="button" className="ghost" onClick={() => own.turn()} disabled={own.busy}>Swap {own.to} instead</button><p>{own.about !== null ? <>You get about {nice(own.about)} {own.to}.</> : ""}</p><button type="submit" className="button" disabled={own.busy}>Swap {own.from} for {own.to}</button></form>}
        <p role="status">{note}</p><button type="button" className="ghost" onClick={() => { swap.current?.close(); if (gold) act.current("door"); }}>{gold ? "Walk in" : "Close"}</button>
      </div></dialog>
    </div>
  );
}
