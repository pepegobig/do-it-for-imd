// The player. It fills the window and stays open while the visitor moves from game to game, so only the game changes.
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Add, frameUrl, type Game, nextGame, openAdds, remixable } from "../shared/catalog.ts";
import { useArcade, useGames, usePlaying } from "./arcade.tsx";
import { Art } from "./art.tsx";
import * as Icon from "./icons.tsx";
import { NotFound } from "./main.tsx";

/** No game runs on this site's origin. Other builders' games are also in a sandbox, so they cannot move the visitor away, and
 *  the games of visitors, which nobody has reviewed, cannot open a window either. */
const GUEST = "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-pointer-lock allow-popups allow-popups-to-escape-sandbox";
const SANDBOX: Record<Game["kind"], string | undefined> = {
  ours: undefined, guest: GUEST, live: GUEST, official: GUEST, made: "allow-scripts allow-same-origin allow-forms allow-modals allow-pointer-lock",
};

/** A game under its poster. The poster stays until the game has loaded, so a change of game never shows an empty page. */
export function Frame({ url, title, poster, kind }: { url: string; title: string; poster?: ReactNode; kind: Game["kind"] }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  return (
    <div className="frame">
      <iframe
        ref={ref} src={url} title={title} allow={kind === "ours" ? "fullscreen; autoplay; gamepad; clipboard-write" : "fullscreen; autoplay; gamepad"} allowFullScreen
        sandbox={SANDBOX[kind]}
        onLoad={() => { setReady(true); ref.current?.contentWindow?.focus(); }}
      />
      <div className="cover" data-gone={ready || undefined} aria-hidden={ready}>{poster}<p role="status">{ready ? "" : title}</p></div>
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

/** Everything a player can do to this game: add to it, remix it, or make another one. The game stays open behind it. */
function Yours({ game, add, close }: { game: Game; add: Add | undefined; close: () => void }) {
  return (
    <aside className="details yours" aria-label={`Make ${game.name} yours`}>
      <div className="panel-head"><h2>Make it yours</h2><button type="button" className="ghost" onClick={close}>Close</button></div>
      {add && (
        <section><h3>{add.title}</h3><p>{add.what}</p><p className="soft">{add.price}</p>
          {add.to === "levels" ? <Link to="/make" search={{ kind: "level" }} className="button">{add.action}</Link> : add.to === "game" ? <button type="button" className="button" onClick={close}>{add.action}</button> : <a href={game.pay} target="_blank" rel="noopener" className="button">{add.action}</a>}
        </section>
      )}
      {remixable(game) && (
        <section><h3>Remix the game</h3><p>Change its look, its rules or its speed. The swarm builds your own version from the open-source code.</p><p className="soft">0.5 IMD, or your free order of the day</p>
          <Link to="/remix/$game" params={{ game: game.job ?? game.id }} className={add ? "button dark" : "button"}>Remix it</Link>
        </section>
      )}
      <section><h3>Make a new game</h3><p>Start from your own idea.</p><Link to="/make" className="button dark">Make a game</Link></section>
    </aside>
  );
}

function Details({ game, children }: { game: Game; children: ReactNode }) {
  return (
    <aside className="details" aria-label={`About ${game.name}`}>
      <h2>{game.name}</h2><p className="narrow">{children}</p><p>{game.line}</p><p>{game.controls}</p><p>{game.money}</p>
      <p>{game.kind === "ours" ? "Built with the IMD swarm. Open source." : game.kind === "made" ? "Ordered on this site and built by the IMD swarm. Open source under the MIT license. Nobody has reviewed it, so tell us if something is wrong with it." : game.kind === "guest" ? "Made by another builder with the IMD swarm. Open source under the MIT license."
        : "Made by another builder with the IMD swarm. You see their live page. Is it yours, and you want it changed or removed? Tell us and we do it."}</p>
      <p className="links"><a href={game.source} target="_blank" rel="noopener">{game.kind === "live" || game.kind === "official" ? "The builder's page" : "Source code"}</a>{game.site && <a href={game.site} target="_blank" rel="noopener">Play with a test wallet</a>}{(game.kind === "live" || game.kind === "made") && <a href="https://github.com/pepegobig" target="_blank" rel="noopener">Tell us</a>}</p>
    </aside>
  );
}

export function Play() {
  const { game: id } = useParams({ strict: false }) as { game: string };
  const games = useGames(), game = games.find((g) => g.id === id || g.job === id), go = useNavigate();
  const [round, setRound] = useState(0), [open, setOpen] = useState<"games" | "details" | "yours" | "record" | null>(null), [copied, setCopied] = useState(false);
  const state = useArcade(), people = state?.playing[id] ?? 0, add = openAdds(state?.season, Date.now()).find((a) => a.id === id);
  const next = game && nextGame(games, game.id), nextUrl = next && frameUrl(next), nextArt = next?.art;
  usePlaying(game?.id ?? null);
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
  async function share() {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the address bar has the same link */ }
  }
  return (
    <div className="player">
      <h1 className="sr">{game.name}</h1>
      <div className={game.pay ? "stage pays" : "stage"}>
        <Frame key={`${id} ${round}`} url={frameUrl(game)} title={game.name} poster={<Art game={game} />} kind={game.kind} />
        {game.pay && <p className="paybar"><span>Look around here. {game.money}</span><a href={game.pay} target="_blank" rel="noopener">Pay on the official site</a></p>}
        {open === "games" && <Panel game={game} close={() => setOpen(null)} />}
        {open === "record" && <aside className="details" aria-label="Record"><h2>Record</h2><p>Coming soon: save the last moments of your game as a clip and post it on Neighbors.</p></aside>}
        {open === "yours" && <Yours game={game} add={add} close={() => setOpen(null)} />}
        {open === "details" && <Details game={game}><button type="button" className="button dark" onClick={restart}>Restart</button><button type="button" className="button dark" onClick={() => void share()}>{copied ? "Link copied" : "Share"}</button></Details>}
      </div>
      <nav className="rail" aria-label="Player">
        <Link to="/" className="rail-home"><Icon.Home /><span>Home</span></Link>
        <button type="button" className="rail-next" title={`Next: ${next.name}`} onClick={() => void go({ to: "/play/$game", params: { game: next.id } })}><Icon.Next /><span>Next game</span></button>
        <button type="button" aria-expanded={open === "games"} onClick={() => setOpen(open === "games" ? null : "games")}><Icon.Grid /><span>All games</span></button>
        <button type="button" className="wide" onClick={restart}><Icon.Restart /><span>Restart</span></button>
        {add || remixable(game)
          ? <button type="button" className="rail-yours" aria-expanded={open === "yours"} onClick={() => setOpen(open === "yours" ? null : "yours")}>{add ? <Icon.Plus /> : <Icon.Remix />}<span>{add?.button ?? "Remix"}</span></button>
          : <Link to="/make" className="rail-yours"><Icon.Plus /><span>Make a game</span></Link>}
        <button type="button" aria-expanded={open === "record"} onClick={() => setOpen(open === "record" ? null : "record")}><Icon.Record /><span>Record</span><small>soon</small></button>
        <button type="button" className="wide" onClick={() => void share()}><Icon.Share /><span>{copied ? "Link copied" : "Share"}</span></button>
        <button type="button" aria-expanded={open === "details"} onClick={() => setOpen(open === "details" ? null : "details")}><Icon.Info /><span>Details</span></button>
        <p>{people > 0 ? `${people} playing` : ""}</p>
      </nav>
    </div>
  );
}
