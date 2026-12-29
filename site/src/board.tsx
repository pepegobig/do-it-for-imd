import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { Board, BoardRow } from "../shared/types.ts";
import { shortAddress } from "../shared/earn.ts";
import { count, player, useGames } from "./arcade.tsx";
import { known } from "./earn.tsx";
import { NAME_MOST } from "../shared/names.ts";
import { chooseName, nameNow } from "./names.ts";

async function ask(name?: string): Promise<Board> {
  const r = await fetch("/api/board", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ player, name }) });
  const out = (await r.json()) as Board & { problem?: string };
  if (!r.ok) throw new Error(out.problem ?? "The leaderboard does not answer. Please try again.");
  return out;
}
const Row = ({ r }: { r: BoardRow }) => (
  <tr aria-current={r.me ? "true" : undefined}><td>{r.rank}</td><th scope="row">{r.name}{r.me && <small> you</small>}</th><td>{r.plays}</td><td>{r.games}</td><td>{r.minutes} min</td></tr>
);

/** The username of the wallet that this browser plays with. */
function WalletName({ address }: { address: string }) {
  const client = useQueryClient(), [typed, setTyped] = useState<string | null>(null), [busy, setBusy] = useState(""), [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const { data } = useQuery({ queryKey: ["wallet name", address], queryFn: () => nameNow(address) }), name = typed ?? data?.name ?? "";
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || typed === null) return;
    setBusy("One moment"); setSaid(null);
    const wrong = await chooseName(address, name.trim(), () => setBusy("Sign in your wallet")).catch(() => "The site did not answer. Please try again.");
    setBusy(""); setSaid(wrong ? { text: wrong, bad: true } : { text: name.trim() ? "Saved. Everybody sees it now." : "Your address is shown again.", bad: false });
    if (!wrong) { setTyped(null); for (const queryKey of [["wallet name", address], ["board"], ["state"]]) void client.invalidateQueries({ queryKey }); }
  }
  return (
    <form onSubmit={(e) => void save(e)}>
      <label>Username of {shortAddress(address)}<input value={name} onChange={(e) => { setTyped(e.target.value); setSaid(null); }} maxLength={NAME_MOST} placeholder="Choose one" autoComplete="off" spellCheck={false} /></label>
      <button className="button dark" type="submit" disabled={typed === null || !!busy}>{busy || "Save"}</button>
      {said && <p className={said.bad ? "error" : "soft"} role={said.bad ? "alert" : "status"}>{said.text}</p>}
    </form>
  );
}

export function Leaderboard() {
  const client = useQueryClient(), games = useGames(), [name, setName] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ["board"], queryFn: () => ask(), refetchInterval: 60_000 });
  const save = useMutation({ mutationFn: ask, onSuccess: (b) => { client.setQueryData(["board"], b); setName(null); } });
  const days = data ? Math.max(1, Math.ceil((data.endsAt - Date.now()) / 86_400_000)) : 0;
  function submit(e: FormEvent) { e.preventDefault(); if (name !== null) save.mutate(name); }
  const mine = known() && shortAddress(known());
  return (
    <>
      <header className="intro">
        <h1>Leaderboard</h1>
        <p>Players count from Monday, and a play counts after 40 seconds in a game.{data ? ` They start again in ${count(days, "day")}.` : ""} Earners count from the first day.</p>
      </header>
      <div className="board">
        <section aria-labelledby="players">
          <h2 id="players">Players <small>this week</small></h2>
          <form onSubmit={submit}>
            <label>Your name<input value={name ?? data?.name ?? ""} onChange={(e) => { setName(e.target.value); save.reset(); }} maxLength={20} autoComplete="off" /></label>
            <button className="button dark" type="submit" disabled={name === null || save.isPending}>Save</button>
            {save.error && <p className="error" role="alert">{save.error.message}</p>}
          </form>
          {data && data.players.length === 0 ? <p className="empty">Nobody is on the board yet. <Link to="/">Play a game</Link> for 40 seconds and you are first.</p> : (
            <table>
              <thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">Plays</th><th scope="col">Games</th><th scope="col">Time</th></tr></thead>
              <tbody>
                {data?.players.map((r) => <Row key={r.rank} r={r} />)}
                {data?.me && data.me.rank > data.players.length && <Row r={data.me} />}
              </tbody>
            </table>
          )}
        </section>
        <section aria-labelledby="earners">
          <h2 id="earners">Earners <small>all time</small></h2>
          {known() ? <WalletName address={known()} /> : <p className="soft">Play a game with the label "Play to earn", and you can choose a username there.</p>}
          {data && data.earners.length === 0 ? <p className="empty">Nobody has earned $DOITFORIMD yet.</p> : (
            <table>
              <thead><tr><th scope="col">Place</th><th scope="col">Earner</th><th scope="col">Rounds</th><th scope="col">$DOITFORIMD</th></tr></thead>
              <tbody>{data?.earners.map((r, i) => <tr key={i} aria-current={r.wallet === mine ? "true" : undefined}><td>{i + 1}</td><th scope="row">{r.name ?? r.wallet}{r.name && <small> {r.wallet}</small>}{r.wallet === mine && <small> you</small>}</th><td>{r.rounds}</td><td><b>{r.tokens.toLocaleString("en-US")}</b></td></tr>)}</tbody>
            </table>
          )}
          <p className="soft">Earn some yourself: play a game with the label "Play to earn", or <Link to="/make" search={{ earn: true }}>make one</Link>.</p>
          <h2>Most played <small>this week</small></h2>
          <ol className="most">
            {data?.games.map((g) => { const game = games.find((x) => x.id === g.game); return game && <li key={g.game}><Link to="/play/$game" params={{ game: g.game }}>{game.name}</Link><span>{count(g.plays, "play")}</span></li>; })}
            {data?.games.length === 0 && <li>No plays yet this week.</li>}
          </ol>
        </section>
      </div>
    </>
  );
}
