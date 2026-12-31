// The arcade's part of a game that is only a v4 hook (../shared/hookplay.ts). The Worker counts the moves of everybody and sends the round over a socket.
// This page keeps the clock between two messages, tells the game how the round stands, and passes on the player's moves.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { shortAddress as short } from "../shared/earn.ts";
import { COOLDOWN_MS, type Live, pays, type PlayRule, PLAYS, playState, type Side, type You } from "../shared/hookplay.ts";
import { listen as hearGame, player, roundOver } from "./arcade.tsx";
import { type King, race } from "../shared/kings.ts";
import { AddressAsk, gameFrame, post } from "./earn.tsx";
import { Crown } from "./icons.tsx";

const n = (v: number) => v.toLocaleString("en-US");

export function HookPlay({ job, rule, host, pot, king }: { job: string; rule: PlayRule; host: string; pot: number; king?: King }) {
  const client = useQueryClient(), origin = new URL(host).origin, game = PLAYS[rule.kind];
  const prize = pays(rule.kind); // a fidget toy has no winner, so nobody is asked for an address
  const [asking, setAsking] = useState(prize), [address, setAddress] = useState(""), [note, setNote] = useState("");
  const live = useRef<{ live: Live; ahead: number } | null>(null); // ahead: how far the Worker's clock is before this one
  const you = useRef<You | null>(null), name = useRef(""), told = useRef(""), paid = useRef(0);

  const hear = (l: Live) => { live.current = { live: l, ahead: l.now - Date.now() }; };
  /** Tells the game how the round stands, when it asks and when something changed. */
  function tell(again = false) {
    if (!live.current) return;
    const { live: l, ahead } = live.current, me = you.current && { ...you.current, holds: !!name.current && l.holder === name.current }, s = playState(rule, l, me, Date.now() + ahead);
    const state = { ...s, pot, arcade: true }, text = JSON.stringify(state);
    if (!prize && s.yourMoves && paid.current !== s.round) { paid.current = s.round; roundOver(); } // a toy has no end, so the first move is the play
    if (s.phase === "over" && paid.current !== s.round) {
      paid.current = s.round;
      if (s.yourMoves) roundOver();
      if (s.youWon) { setNote(address ? `You won! ${n(rule.win)} $DOITFORIMD come to ${short(address)} in about ten minutes.` : `You won! Add your address, and the next win pays ${n(rule.win)} $DOITFORIMD.`); void client.invalidateQueries({ queryKey: ["state"] }); }
      else if (s.yourMoves) setNote(s.won === "none" ? "Nobody won this round. The next one comes." : "This round is over. The next one comes.");
    }
    if (!again && text === told.current) return;
    told.current = text; gameFrame()?.postMessage({ arcade: "hook", state }, origin);
  }
  async function move(side: Side) {
    const l = live.current, now = Date.now() + (l?.ahead ?? 0);
    if (!l || asking || (you.current && now - you.current.at < COOLDOWN_MS)) return;
    const was = you.current;
    you.current = { no: was?.no ?? 0, left: was?.left ?? 0, right: was?.right ?? 0, at: now, holds: false }; tell(); // the button rests at once
    try {
      const out = await post<{ live: Live; no: number }>("/api/move", { game: job, side, player, ...(address ? { address } : {}) });
      if ("problem" in out) { setNote(out.problem); return; }
      const same = was?.no === out.no;
      you.current = { no: out.no, left: (same ? was.left : 0) + (side === "left" ? 1 : 0), right: (same ? was.right : 0) + (side === "right" ? 1 : 0), at: now, holds: true };
      name.current = out.live.feed[0]?.who ?? ""; setNote(""); hear(out.live); tell();
    } catch { setNote("The connection broke. Please try again."); }
  }

  const now = useRef({ tell, move });
  now.current = { tell, move };
  useEffect(() => {
    const stop = hearGame(job, (text) => { hear(JSON.parse(text) as Live); now.current.tell(); });
    const clock = setInterval(() => now.current.tell(), 250);
    const listen = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== gameFrame()) return;
      const d = e.data as { arcade?: string; side?: string } | null;
      if (d?.arcade === "hello") now.current.tell(true);
      if (d?.arcade === "move" && (d.side === "left" || d.side === "right")) void now.current.move(d.side);
    };
    window.addEventListener("message", listen);
    return () => { stop(); clearInterval(clock); window.removeEventListener("message", listen); };
  }, [job, origin]);

  return (
    <>
      <div className="earn-bar">
        <p role="status">{note || `${game.name}: ${game.what} ${prize ? `A win pays ${n(rule.win)} $DOITFORIMD.` : "Every move is free, and the donations make the real swaps for it."}`}</p>
        {prize && <p className="race"><Crown />{race(king, address ? short(address) : null, null, false)}</p>}
        {prize && !asking && <button type="button" onClick={() => setAsking(true)}>{address ? `To ${short(address)}` : "Earn $DOITFORIMD"}</button>}
      </div>
      {asking && <AddressAsk title={game.name} yes="Play and earn" text={<>{game.what} Everybody here plays the same round, and every move is free. A win pays {n(rule.win)} $DOITFORIMD to your Ethereum address.</>}
        small={<>Only your public address, so you pay nothing, and you sign nothing to earn. The donations make the real swaps for all free moves. A swap with your own coins is one move too, but it never earns. This game has {n(pot)} left to give.</>}
        go={(to) => { setAddress(to); setNote(""); setAsking(false); return Promise.resolve(null); }} skip={() => { setAddress(""); setAsking(false); }} />}
    </>
  );
}
