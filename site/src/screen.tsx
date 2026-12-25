import { Link } from "@tanstack/react-router";
import type { Game } from "../shared/catalog.ts";
import type { State } from "../shared/types.ts";
import { count, timeLeft, useGames } from "./arcade.tsx";
import { Art } from "./art.tsx";

/** The one live fact of a game that makes somebody open it now, or how many people play it. */
function fact(g: Game, state: State | undefined, now: number): string {
  const playing = state?.playing[g.id] ?? 0, door = state?.season?.door, tree = state?.season?.tree;
  if (playing > 0) return `${playing} playing now`;
  if (g.id === "swarm-derby" && state?.derby) return `${state.derby.pot} IMD in today's pot`;
  if (g.id === "swarmvent" && door && door.closesAt > now) return door.collecting ? `Door ${door.number}: ${door.raised} of ${door.goal} IMD, ${timeLeft(door.closesAt - now)} left` : `Door ${door.number} is ${door.ready ? "open" : "being built"}`;
  if (g.id === "christmas-tree" && tree?.open && tree.closesAt > now) return `${count(tree.wishes, "wish", "wishes")}, ${tree.pool} ETH in the pool`;
  const plays = state?.plays[g.id] ?? 0;
  return plays > 0 ? count(plays, "play") : g.kind === "made" ? "New" : "";
}

/** All games. They all have the same size. */
export function Games({ state, now }: { state: State | undefined; now: number }) {
  const games = useGames();
  return (
    <ul className="tiles">
      {games.map((g, i) => {
        const live = fact(g, state, now);
        return (
          <li key={g.id}>
            <Link to="/play/$game" params={{ game: g.id }} className={g.featured ? "tile featured" : "tile"}>
              <Art game={g} lazy={i >= 8} />{g.featured ? <em>Featured</em> : g.earn && <em className="earns">Play to earn</em>}
              <b>{g.name}</b><span>{g.line}</span>{live && <small>{live}</small>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
