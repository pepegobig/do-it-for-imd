// The player. It fills the window and stays open while the visitor moves from game to game, so only the game changes.
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Add, addTo, type FreeKind, frameUrl, type Game, hooked, nextGame, remixable } from "../shared/catalog.ts";
import { pressEnded, pressId, useArcade, useGames, usePlaying } from "./arcade.tsx";
import { Art } from "./art.tsx";
import * as Icon from "./icons.tsx";
import { Earn, leftOf } from "./earn.tsx";
import { GameSwap } from "./gameswap.tsx";
import { HookPlay } from "./hookplay.tsx";
import { lendWallet } from "./bridge.ts";
import { needMore } from "./more.tsx";
import { RecordPanel, useRecording } from "./record.tsx";
import { canRecord, clock, MAX_MS } from "./recorder.ts";
import { NotFound } from "./main.tsx";

/** No game runs on this site's origin. Other builders' games are also in a sandbox, so they cannot move the visitor away, and
 *  the games of visitors, which nobody has reviewed, cannot open a window either. */
const GUEST = "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-pointer-lock allow-popups allow-popups-to-escape-sandbox";
const SANDBOX: Record<Game["kind"], string | undefined> = {
  ours: undefined, guest: GUEST, live: GUEST, official: GUEST, made: "allow-scripts allow-same-origin allow-forms allow-modals allow-pointer-lock",
};

/** A game under its poster. The poster stays until the game has loaded, so a change of game never shows an empty page. */
function Frame({ url, title, poster, kind, game }: { url: string; title: string; poster?: ReactNode; kind: Game["kind"]; game?: Game }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => (game && ref.current ? lendWallet(ref.current, game) : undefined), [game]);
  const [ready, setReady] = useState(false);
  return (
    <div className="frame">
      <iframe
        ref={ref} src={url} title={title} allow={kind === "ours" ? "fullscreen; autoplay; gamepad; clipboard-write" : "fullscreen; autoplay; gamepad"} allowFullScreen
        sandbox={SANDBOX[kind]}
        onLoad={() => { setReady(true); if (document.activeElement?.tagName !== "INPUT") ref.current?.contentWindow?.focus(); }} // a player may be typing an address
      />
      <div className="cover" data-gone={ready || undefined} aria-hidden={ready}>{poster}<p role="status">{ready ? "" : title}</p></div>
    </div>
  );
}

/** A game that its builder shows only on their own page. */
function Away({ game }: { game: Game }) {
  return (
    <div className="frame">
      <div className="cover"><Art game={game} /><div className="away"><h2>{game.name}</h2><p>{game.line}</p><a className="button" href={game.source} target="_blank" rel="noopener">Play {game.name}</a><p>It opens on the builder's page, because the builder does not let other sites show it yet.</p></div></div>
    </div>
  );
}

function Panel({ game, close }: { game: Game; close: () => void }) {
  const playing = useArcade()?.playing, games = useGames();
  return (
    <aside className="panel" aria-label="All games">
      <div className="panel-head"><h2>What's next</h2><button type="button" className="ghost" onClick={close}>Close</button></div>
      <Link to="/make" className="panel-make"><b>Make your own game</b><span>Describe it, and the swarm builds it.</span></Link>
      <ul>
        {games.map((g) => (
          <li key={g.id}>
            <Link to="/play/$game" params={{ game: g.id }} onClick={close} aria-current={g.id === game.id ? "true" : undefined}>
              <Art game={g} lazy /><b>{g.name}</b>
              {playing?.[g.id] ? <small>{playing[g.id]} playing</small> : null}
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Types a wish into another builder's project, paid with donations. Nobody needs a wallet for it. */
function FreeText({ kind, add, close, restart }: { kind: FreeKind; add: Add; close: () => void; restart: () => void }) {
  const client = useQueryClient();
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState<{ hash: string; paid: string; sure: boolean } | null>(null);
  async function send() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const id = pressId(`${kind} ${text}`);
      const r = await fetch("/api/add/free", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, text, id }) });
      const out = (await r.json()) as { problem?: string; coin?: string; hash?: string; paid?: string; sure?: boolean };
      pressEnded(id, r.status, out.sure);
      if (r.status === 402) needMore(out.coin ?? "ETH");
      if (!r.ok || !out.hash) return setError(out.problem ?? "That did not work. Please try again.");
      setDone({ hash: out.hash, paid: out.paid ?? "it", sure: !!out.sure }); void client.invalidateQueries({ queryKey: ["state"] });
    } catch { setError("The connection broke. Press again: a wish that went through is found first."); } finally { setBusy(false); }
  }
  if (done) return <><p role="status">{done.sure ? `Done. The donations paid ${done.paid}.` : "It is on its way. Ethereum is slow right now."} <a href={`https://etherscan.io/tx/${done.hash}`} target="_blank" rel="noopener">See it on Etherscan</a></p><button type="button" className="button" onClick={() => { close(); restart(); }}>Show it in the page</button></>;
  return (
    <form className="freetext" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <input value={text} onChange={(e) => { setText(e.target.value); setError(""); }} maxLength={140} placeholder={add.ask} aria-label={add.title} disabled={busy} autoComplete="off" />
      <button type="submit" className="button" disabled={busy || !text.trim()}>{busy ? "Asking Ethereum" : `${add.action} for free`}</button>
      <p className="soft" role="status">{busy ? "This needs up to a minute." : "No wallet needed: the donations pay. Your text stays public for ever."}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="linkish" onClick={close}>Use my own wallet in the page</button>
    </form>
  );
}

/** Everything a player can do to this game: add to it, remix it, or make another one. The game stays open behind it. */
function Yours({ game, add, close, restart }: { game: Game; add: Add | undefined; close: () => void; restart: () => void }) {
  return (
    <aside className="details yours" aria-label={`Make ${game.name} yours`}>
      <div className="panel-head"><h2>Make it yours</h2><button type="button" className="ghost" onClick={close}>Close</button></div>
      {add && (
        <section><h3>{add.title}</h3><p>{add.what}</p><p className="soft">{add.price}</p>
          {add.to === "levels" ? <Link to="/make" search={{ kind: "level", ...(game.job ? { of: game.job } : {}) }} className="button">{add.action}</Link> : add.free ? <FreeText key={game.id} kind={add.free} add={add} close={close} restart={restart} /> : <button type="button" className="button" onClick={close}>{add.action}</button>}
        </section>
      )}
      {remixable(game) && (
        <section><h3>Remix the game</h3><p>Change its look, its rules or its speed. The swarm builds your own version from its public code.</p><p className="soft">Free while the donations last, or 0.5 IMD from your wallet</p>
          <Link to="/remix/$game" params={{ game: game.job ?? game.id }} className={add ? "button dark" : "button"}>Remix it</Link>
        </section>
      )}
      {remixable(game) ? <section><h3>Make a new game</h3><p>Start from your own idea.</p><Link to="/make" className="button dark">Make a game</Link></section>
        : <section><h3>Make one like it</h3><p>This game can't be remixed, because we have no code that the swarm can change. The swarm can build you a new game from the same idea, with its own name and look.</p><p className="soft">Free while the donations last, or 0.5 IMD from your wallet</p>
          <Link to="/make" search={{ like: game.id }} className={add ? "button dark" : "button"}>Start from this idea</Link></section>}
    </aside>
  );
}

function Details({ game, children }: { game: Game; children: ReactNode }) {
  const derby = useArcade()?.derby;
  return (
    <aside className="details" aria-label={`About ${game.name}`}>
      <h2>{game.name}</h2><p className="narrow">{children}</p><p>{game.line}</p><p>{game.controls}</p><p>{game.money}</p>
      {game.id === "swarm-derby" && derby && <p>So far, players bought {derby.turns} turns for {derby.spent} IMD. The game burned {derby.burned} IMD of that.</p>}
      <p>{game.by ? game.by : game.kind === "ours" ? "Built with the IMD swarm. Open source." : game.kind === "made" ? "Ordered on this site and built by the IMD swarm. Its code is public. Nobody has reviewed it, so tell us if something is wrong with it." : game.kind === "guest" ? "Made by another builder with the IMD swarm. Open source under the MIT license."
        : "Made by another builder with the IMD swarm. You see their live page. Is it yours, and you want it changed, removed or closed for remixes? Tell us and we do it."}</p>
      <p className="links"><a href={game.source} target="_blank" rel="noopener">{game.kind === "live" || game.kind === "official" ? "The builder's page" : "Source code"}</a>{game.code && <a href={game.code} target="_blank" rel="noopener">Source code</a>}{(game.kind === "live" || game.kind === "made") && <a href="https://github.com/pepegobig" target="_blank" rel="noopener">Tell us</a>}</p>
    </aside>
  );
}

export function Play() {
  const { game } = useParams({ strict: false }) as { game: string };
  return <Player id={game} />;
}

/** `fresh`: a game that was finished a moment ago, so it is not in the list yet. */
export function Player({ id, fresh }: { id: string; fresh?: Game }) {
  const games = useGames(), game = games.find((g) => g.id === id || g.job === id) ?? fresh, go = useNavigate();
  const [round, setRound] = useState(0), [open, setOpen] = useState<"games" | "details" | "yours" | "record" | null>(null), [copied, setCopied] = useState(false);
  const state = useArcade(), people = state?.playing[game?.id ?? id] ?? 0, add = game && addTo(game, state?.season, Date.now());
  const next = game && nextGame(games, game.id), nextUrl = next && !next.away ? frameUrl(next) : undefined, nextArt = next?.art;
  usePlaying(game?.id ?? null);
  const rec = useRecording(() => setOpen(null), () => setOpen("record")), { stop } = rec, kept = rec.clip && rec.handoff?.state !== "posted";
  useLayoutEffect(() => stop, [id, round, stop]); // the next game and a restart make a new box, and the crop is lost
  useEffect(() => {
    setOpen(null); setCopied(false);
    if (!nextUrl) return;
    // Fetch the next game's page and poster early, so that Next feels instant.
    const timer = setTimeout(() => {
      for (const [href, as] of [[nextUrl, "document"], [nextArt, "image"]] as const) if (href) document.head.appendChild(Object.assign(document.createElement("link"), { rel: "prefetch", href, as }));
    }, 2500);
    return () => clearTimeout(timer);
  }, [game?.id, nextUrl, nextArt]);
  if (!game || !next) return state ? <NotFound /> : <header className="intro"><h1>Loading</h1></header>;
  function restart() { setOpen(null); setRound(round + 1); }
  function record() {
    if (rec.ms !== null) return stop();
    if (open === "record" || kept || !canRecord()) return setOpen(open === "record" ? null : "record"); // the last video, or why this browser cannot record
    rec.start(game!);
  }
  async function share() {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the address bar has the same link */ }
  }
  return (
    <div className="player">
      <h1 className="sr">{game.name}</h1>
      <div className="stage">
        {game.away ? <Away game={game} /> : <Frame key={`${id} ${round}`} url={frameUrl(game)} title={game.name} poster={<Art game={game} />} kind={game.kind} game={game} />}
        {game.play ? <HookPlay key={game.id} job={game.job!} rule={game.play} host={frameUrl(game)} pot={game.earn ? leftOf(game.earn) : 0} king={game.earn?.king} /> : game.earn && <Earn key={game.id} job={game.job ?? game.id} rule={game.earn} host={frameUrl(game)} restarts={round} swaps={!!game.pool} />}
        {(game.earn || game.play) && hooked(game) && <GameSwap key={`swap ${game.id}`} id={game.id} host={frameUrl(game)} pool={game.pool} hook={game.hook} swaps={game.swaps} pot={game.earn ? leftOf(game.earn) : 0} moves={!!game.play} />}
        {open === "games" && <Panel game={game} close={() => setOpen(null)} />}
        {open === "record" && <RecordPanel rec={rec} game={game} close={() => setOpen(null)} />}
        {open === "yours" && <Yours game={game} add={add} close={() => setOpen(null)} restart={restart} />}
        {open === "details" && <Details game={game}><button type="button" className="button dark" onClick={restart}>Restart</button><button type="button" className="button dark" onClick={() => void share()}>{copied ? "Link copied" : "Share"}</button></Details>}
      </div>
      <nav className="rail" aria-label="Player">
        <Link to="/" className="rail-home"><Icon.Home /><span>Home</span></Link>
        <button type="button" className="rail-next" title={`Next: ${next.name}`} onClick={() => void go({ to: "/play/$game", params: { game: next.id } })}><Icon.Next /><span>Next game</span></button>
        <button type="button" aria-expanded={open === "games"} onClick={() => setOpen(open === "games" ? null : "games")}><Icon.Grid /><span>All games</span></button>
        <button type="button" className="wide" onClick={restart}><Icon.Restart /><span>Restart</span></button>
        <button type="button" className="rail-yours" aria-expanded={open === "yours"} onClick={() => setOpen(open === "yours" ? null : "yours")}>{!add && remixable(game) ? <Icon.Remix /> : <Icon.Plus />}<span>{add?.button ?? (remixable(game) ? "Remix" : "Make it yours")}</span></button>
        {!game.away && <button type="button" className="rail-record" data-on={rec.ms !== null || undefined} aria-expanded={open === "record"} onClick={record}><Icon.Record />{rec.ms !== null ? <><span>Stop</span><i>{clock(rec.ms)} / {clock(MAX_MS)}</i></> : <span>{kept ? "Your video" : "Record"}</span>}</button>}
        <button type="button" className="wide" onClick={() => void share()}><Icon.Share /><span>{copied ? "Link copied" : "Share"}</span></button>
        <button type="button" aria-expanded={open === "details"} onClick={() => setOpen(open === "details" ? null : "details")}><Icon.Info /><span>Details</span></button>
        <p>{people > 0 ? `${people} playing` : ""}</p>
      </nav>
    </div>
  );
}
