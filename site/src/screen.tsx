import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { canEarn, hooked, type Game, remixable } from "../shared/catalog.ts";
import { BUDGET, ruleShort } from "../shared/earn.ts";
import { age, playedFor, type Rows, rowsOf } from "../shared/rows.ts";
import type { State } from "../shared/types.ts";
import { count, timeLeft, useGames } from "./arcade.tsx";
import { Art } from "./art.tsx";
import { Row } from "./row.tsx";

/** The one live fact of a game that makes somebody open it now, or how many people play it. */
function fact(g: Game, state: State | undefined, now: number): string {
  const door = state?.season?.door, tree = state?.season?.tree;
  if (g.id === "swarm-derby" && state?.derby) return `${state.derby.pot} IMD in today's pot`;
  if (g.id === "swarmvent" && door && door.closesAt > now) return door.collecting ? `Door ${door.number}: ${door.raised} of ${door.goal} IMD, ${timeLeft(door.closesAt - now)} left` : `Door ${door.number} is ${door.ready ? "open" : "being built"}`;
  if (g.id === "christmas-tree" && tree?.open && tree.closesAt > now) return `${count(tree.wishes, "wish", "wishes")}, ${tree.pool} ETH in the pool`;
  const time = state?.time?.[g.id] ?? 0;
  return time > 0 ? playedFor(time) : g.kind === "made" ? "New" : "";
}

/** One game. `say` is why it is in its row. `short` leaves out what you do in the game, so that three rows fit on a screen. */
function Tile({ game: g, say, playing = 0, short, lazy }: { game: Game; say: string; playing?: number; short?: boolean; lazy?: boolean }) {
  const now = playing > 0 ? `${playing} playing now` : say;
  return (
    <div className="tile-box">
      <Link to="/play/$game" params={{ game: g.id }} className="tile">
        <Art game={g} lazy={lazy} />{(g.earn || hooked(g)) && <span className="tags">{hooked(g) && <em className="v4">v4 hook</em>}{g.earn && <em>Play to earn</em>}</span>}
        <b>{g.name}</b>{!short && <span>{g.line}</span>}{now && <small>{now}</small>}
      </Link>
      {canEarn(g) && <Link to="/remix/$game" params={{ game: g.job ?? g.id }} search={{ earn: true }} className="to-earn" aria-label={`Remix ${g.name} and make it play to earn`}>Remix, make play to earn</Link>}
      {g.earn && remixable(g) && <Link to="/remix/$game" params={{ game: g.job ?? g.id }} className="to-earn" aria-label={`Remix ${g.name}`}>Remix</Link>}
    </div>
  );
}

const WAIT = Array.from({ length: 4 }, (_, i) => ({ id: String(i) }));
const Waiting = ({ title }: { title: string }) => <Row title={title} items={WAIT} draw={() => <span className="tile wait" aria-hidden="true"><span className="letters" /><b>&nbsp;</b><small>&nbsp;</small></span>} />;

/** The three rows and all other games. The order stays as it was when the page opened, so that no game moves away under a finger. */
export function Games({ state, now }: { state: State | undefined; now: number }) {
  const games = useGames(), first = useRef<Rows | null>(null);
  if (state && !first.current) first.current = rowsOf(games, state.time ?? {});
  const rows = first.current, live = (g: Game) => state?.playing[g.id] ?? 0;
  return (
    <>
      {rows ? <>
        <Row title="New games" items={rows.fresh} draw={(g) => <Tile game={g} short playing={live(g)} say={age(g.added!, now)} />} />
        {rows.top.length > 0 && <Row title="Most played" items={rows.top} later={2000} draw={(g) => <Tile game={g} short playing={live(g)} say={playedFor(state?.time?.[g.id] ?? 0)} />} />}
      </> : <><Waiting title="New games" /><Waiting title="Most played" /></>}
      {!!rows?.earn.length && <Row title="Play to earn" items={rows.earn} later={1000} draw={(g) => <Tile game={g} short lazy playing={live(g)} say={ruleShort(g.earn!)} />} />}
      <section className={rows?.earn.length ? "invite small" : "invite"} aria-label="Make a play to earn game">
        {!rows?.earn.length && <h2>Play to earn</h2>}
        <p><b>{rows?.earn.length ? "Yours could be next." : "Be the first to make one."}</b> Describe a game and tick one box. Players then earn $DOITFORIMD from the pot, up to {BUDGET.toLocaleString("en-US")} in your game.</p>
        <Link to="/make" search={{ earn: true }} className="button dark">Make a play to earn game</Link>
      </section>
      <section aria-labelledby="rest">
        <div className="shelf-head"><h2 id="rest">More games</h2></div>
        <ul className="tiles">{(rows?.rest ?? games).map((g) => <li key={g.id}><Tile game={g} lazy playing={live(g)} say={fact(g, state, now)} /></li>)}</ul>
      </section>
    </>
  );
}
