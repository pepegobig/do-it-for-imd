import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { Board, BoardRow } from "../shared/types.ts";
import { count, player, useGames } from "./arcade.tsx";

async function ask(name?: string): Promise<Board> {
  const r = await fetch("/api/board", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ player, name }) });
  const out = (await r.json()) as Board & { problem?: string };
  if (!r.ok) throw new Error(out.problem ?? "The leaderboard does not answer. Please try again.");
  return out;
}
const Row = ({ r }: { r: BoardRow }) => (
  <tr aria-current={r.me ? "true" : undefined}><td>{r.rank}</td><th scope="row">{r.name}{r.me && <small> you</small>}</th><td>{r.plays}</td><td>{r.games}</td><td>{r.minutes} min</td></tr>
);

export function Leaderboard() {
  const client = useQueryClient(), games = useGames(), [name, setName] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ["board"], queryFn: () => ask(), refetchInterval: 60_000 });
  const save = useMutation({ mutationFn: ask, onSuccess: (b) => { client.setQueryData(["board"], b); setName(null); } });
  const days = data ? Math.max(1, Math.ceil((data.endsAt - Date.now()) / 86_400_000)) : 0;
  function submit(e: FormEvent) { e.preventDefault(); if (name !== null) save.mutate(name); }
  return (
    <>
      <header className="intro">
        <h1>This week</h1>
        <p>Who played the most games since Monday. A play counts after 40 seconds in a game.{data ? ` The board starts again in ${count(days, "day")}.` : ""}</p>
      </header>
      <div className="board">
        <div>
          {data && data.players.length === 0 ? <p className="empty">Nobody is on the board yet. <Link to="/">Play a game</Link> for 40 seconds and you are first.</p> : (
            <table>
              <thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">Plays</th><th scope="col">Games</th><th scope="col">Time</th></tr></thead>
              <tbody>
                {data?.players.map((r) => <Row key={r.rank} r={r} />)}
                {data?.me && data.me.rank > data.players.length && <Row r={data.me} />}
              </tbody>
            </table>
          )}
        </div>
        <aside>
          <form onSubmit={submit}>
            <label>Your name on the board<input value={name ?? data?.name ?? ""} onChange={(e) => { setName(e.target.value); save.reset(); }} maxLength={20} autoComplete="off" /></label>
            <button className="button dark" type="submit" disabled={name === null || save.isPending}>Save name</button>
            {save.error && <p className="error" role="alert">{save.error.message}</p>}
          </form>
          <h2>Most played</h2>
          <ol className="most">
            {data?.games.map((g) => { const game = games.find((x) => x.id === g.game); return game && <li key={g.game}><Link to="/play/$game" params={{ game: g.game }}>{game.name}</Link><span>{count(g.plays, "play")}</span></li>; })}
            {data?.games.length === 0 && <li>No plays yet this week.</li>}
          </ol>
        </aside>
      </div>
    </>
  );
}
