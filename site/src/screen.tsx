import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { canEarn, FEATURED, hooked, type Game, remixable } from "../shared/catalog.ts";
import { BUDGET } from "../shared/earn.ts";
import { called } from "../shared/kings.ts";
import { age, type Rows, rowsOf } from "../shared/rows.ts";
import type { State } from "../shared/types.ts";
import { count, timeLeft, useGames } from "./arcade.tsx";
import { Art } from "./art.tsx";
import { Crown } from "./icons.tsx";
import { Row } from "./row.tsx";

/** The one live fact of a game that makes somebody open it now, or how many people play it. */
function fact(g: Game, state: State | undefined, now: number): string {
  const door = state?.season?.door, tree = state?.season?.tree;
  if (g.id === "swarm-derby" && state?.derby) return `${state.derby.pot} IMD in today's pot`;
  if (g.id === "swarmvent" && door && door.closesAt > now) return door.collecting ? `Door ${door.number}: ${door.raised} of ${door.goal} IMD, ${timeLeft(door.closesAt - now)} left` : `Door ${door.number} is ${door.ready ? "open" : "being built"}`;
  if (g.id === "christmas-tree" && tree?.open && tree.closesAt > now) return `${count(tree.wishes, "wish", "wishes")}, ${tree.pool} ETH in the pool`;
  const plays = state?.plays[g.id] ?? 0;
  return plays > 0 ? count(plays, "play") : g.kind === "made" ? "New" : "";
}

/** One game. `say` is why it is in its row. `short` leaves out what you do in the game, so that three rows fit on a screen. */
function Tile({ game: g, say, playing = 0, short, lazy, featured }: { game: Game; say: string; playing?: number; short?: boolean; lazy?: boolean; featured?: boolean }) {
  const now = playing > 0 ? `${playing} playing now` : say;
  return (
    <div className="tile-box">
      <Link to="/play/$game" params={{ game: g.id }} className={featured ? "tile featured" : "tile"}>
        <Art game={g} lazy={lazy} />{(featured || g.earn || hooked(g)) && <span className="tags">{featured && <em className="star">Featured</em>}{hooked(g) && <em className="v4">v4 hook</em>}{g.earn && <em>Play to earn</em>}</span>}
        <b>{g.name}</b>{g.earn?.given !== undefined && <i className="crown" data-free={!g.earn.king || undefined} title={g.earn.king ? `${g.earn.king.who} earned the most $DOITFORIMD in this game in the last seven days` : "Nobody earned here in the last seven days"}><Crown />{g.earn.king ? <><i>{called(g.earn.king)}</i><i>{g.earn.king.tokens.toLocaleString("en-US")}</i></> : "crown is free"}</i>}{!short && <span>{g.line}</span>}{now && <small>{now}</small>}
      </Link>
      {canEarn(g) && <Link to="/remix/$game" params={{ game: g.job ?? g.id }} search={{ earn: true }} className="to-earn" aria-label={`Remix ${g.name} and make it play to earn`}>Remix, make play to earn</Link>}
      {g.earn && remixable(g) && <Link to="/remix/$game" params={{ game: g.job ?? g.id }} className="to-earn" aria-label={`Remix ${g.name}`}>Remix</Link>}
    </div>
  );
}

const WAIT = Array.from({ length: 4 }, (_, i) => ({ id: String(i) }));
const Waiting = ({ title }: { title: string }) => <Row title={title} items={WAIT} draw={() => <span className="tile wait" aria-hidden="true"><span className="letters" /><b>&nbsp;</b><small>&nbsp;</small></span>} />;

/** The two rows and all other games. The order stays as it was when the page opened, so that no game moves away under a finger. */
export function Games({ state, now }: { state: State | undefined; now: number }) {
  const games = useGames(), first = useRef<Rows | null>(null);
  if (state && !first.current) first.current = rowsOf(games, state.plays);
  const rows = first.current, live = (g: Game) => state?.playing[g.id] ?? 0;
  return (
    <>
      {rows ? <>
        {rows.top.length > 0 && <Row title="Most played" items={rows.top} draw={(g) => <Tile game={g} short playing={live(g)} say={count(state?.plays[g.id] ?? 0, "play")} />} />}
        <Row title="New games" items={rows.fresh} draw={(g) => <Tile game={g} short playing={live(g)} say={age(g.added!, now)} />} />
      </> : <><Waiting title="Most played" /><Waiting title="New games" /></>}
      <section className="invite" aria-label="Make a play to earn game">
        <p><b>Make your own.</b> Describe a game and tick one box. Players then earn $DOITFORIMD from the pot, up to {BUDGET.toLocaleString("en-US")} in your game.</p>
        <Link to="/make" search={{ earn: true }} className="button dark">Make a play to earn game</Link>
      </section>
      <section aria-labelledby="all">
        <div className="shelf-head"><h2 id="all">All games <small>{(rows?.all ?? games).length}</small></h2></div>
        <ul className="tiles">{(rows?.all ?? games).map((g) => <li key={g.id}><Tile game={g} lazy playing={live(g)} say={fact(g, state, now)} featured={g.id === FEATURED} /></li>)}</ul>
      </section>
    </>
  );
}
