// Play to earn, for both sides: the box in the order form, and the bar over a game that pays. The game only says "start", "coin",
// "task" and "end" (PLAY_TO_EARN in ../../play/shared.js). The Worker counts again, within shared/earn.ts, and pays.
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { BUDGET, DAY_MOST, isRule, LEAST_SENT, LIMIT, ROUND_MOST, type Rule, ruleText, shortAddress as short } from "../shared/earn.ts";
import type { Earned } from "../shared/types.ts";
import { count, useArcade } from "./arcade.tsx";
import { ask } from "./wallet.ts";

const n = (v: number) => v.toLocaleString("en-US");

// ── the order form ──
export interface EarnForm { on: boolean; coin: boolean; task: boolean; coinPays: string; taskPays: string; how: string }
export const NO_EARN: EarnForm = { on: false, coin: true, task: false, coinPays: String(LIMIT.coin.usual), taskPays: String(LIMIT.task.usual), how: "" };
const ruleOf = (e: EarnForm) => ({ coin: e.coin ? Number(e.coinPays || NaN) : 0, task: e.task ? Number(e.taskPays || NaN) : 0 });
/** What goes into the order, or what the visitor still has to do. */
export function earnOrder(e: EarnForm): { earn?: Rule & { how: string }; problem?: string } {
  if (!e.on) return {};
  const rule = ruleOf(e);
  if (!e.coin && !e.task) return { problem: "Choose how players earn: coins, tasks or both." };
  if (!isRule(rule) || (e.coin && !rule.coin) || (e.task && !rule.task)) return { problem: `Use whole numbers: 1 to ${LIMIT.coin.most} for a coin, and 1 to ${LIMIT.task.most} for a task.` };
  return e.how.trim().length < 10 ? { problem: "Tell us how players earn in your game." } : { earn: { ...rule, how: e.how } };
}
const STYLES = [
  { key: "coin", pays: "coinPays", name: "Collect coins", what: "Coins lie around in the game, and players grab them on the way.", each: "1 coin =" },
  { key: "task", pays: "taskPays", name: "Complete tasks", what: "Players finish a level, a delivery or another goal.", each: "1 task =" },
] as const;

export function EarnBox({ value: e, set, example }: { value: EarnForm; set: (e: EarnForm) => void; example: string }) {
  const rule = ruleOf(e), lasts = [e.coin && rule.coin > 0 && count(Math.floor(BUDGET / rule.coin), "coin"), e.task && rule.task > 0 && count(Math.floor(BUDGET / rule.task), "task")].filter(Boolean).join(" or ");
  return (
    <fieldset className="earn" data-on={e.on || undefined}>
      <legend className="sr">Play to earn</legend>
      <label className="earn-on"><input type="checkbox" checked={e.on} onChange={() => set({ ...e, on: !e.on })} /><b>Make your game PLAY TO EARN</b><span>Players earn $DOITFORIMD while they play. The pot pays, with up to {n(BUDGET)} for your game.</span></label>
      {e.on && <>
        <div className="earn-styles">
          {STYLES.map((s) => (
            <div key={s.key} data-on={e[s.key] || undefined}>
              <label className="earn-on"><input type="checkbox" checked={e[s.key]} onChange={() => set({ ...e, [s.key]: !e[s.key] })} /><b>{s.name}</b><span>{s.what}</span></label>
              <label className="earn-pays">{s.each}<input type="number" inputMode="numeric" min={1} max={LIMIT[s.key].most} value={e[s.pays]} disabled={!e[s.key]} onChange={(x) => set({ ...e, [s.pays]: x.target.value })} />$DOITFORIMD</label>
            </div>
          ))}
        </div>
        <label>How do players earn in your game?<textarea value={e.how} onChange={(x) => set({ ...e, how: x.target.value })} maxLength={600} rows={3} placeholder={example} /></label>
        <p className="hint">{lasts && `Your ${n(BUDGET)} $DOITFORIMD pay for ${lasts}. `}One round pays up to {n(ROUND_MOST)}, so plan the game for that.</p>
      </>}
    </fieldset>
  );
}

// ── the player ──
const KEY = "imd-earn-address";
export const known = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
/** The answer, or the reason why the site said no. Throws when no answer came. */
async function post<T>(path: string, body: unknown): Promise<T | { problem: string }> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status >= 500) throw new Error(String(r.status));
  return r.json();
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
interface Round { id: Promise<string | null>; name: string | null; coins: number; tasks: number }

export const gameFrame = () => document.querySelector<HTMLIFrameElement>(".stage iframe")?.contentWindow ?? null;

/** Asks for an address, counts what the game reports, and has the tokens sent when a round ends. `restarts` changes when the
 *  visitor restarts the game. `host` is the game's own address: only messages from there count, and only that page hears the pot. */
export function Earn({ job, rule, host, restarts = 0, swaps = false }: { job: string; rule: Rule & { given?: number; budget?: number }; host: string; restarts?: number; swaps?: boolean }) {
  const client = useQueryClient(), per = useArcade()?.tokensPerImdusd ?? null, pot = Math.max(0, (rule.budget ?? BUDGET) - (rule.given ?? 0));
  const [mode, setMode] = useState<"ask" | "on" | "off">("ask"), [address, setAddress] = useState(known), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [got, setGot] = useState({ coins: 0, tasks: 0 }), [end, setEnd] = useState<{ text: string; hash?: string } | null>(null);
  const round = useRef<Round | null>(null), turn = useRef(0);

  function begin(to: string): Round {
    const r: Round = { coins: 0, tasks: 0, name: null, id: post<{ round: string }>("/api/earn/start", { job, address: to }).then((out) => {
      if ("problem" in out) { setMode("off"); setEnd({ text: out.problem }); return null; }
      return (r.name = out.round);
    }, () => { setEnd({ text: "The connection broke, so this round does not count." }); return null; }) };
    round.current = r; setGot({ coins: 0, tasks: 0 });
    return r;
  }
  async function finish() {
    const r = round.current;
    if (!r || !(r.coins || r.tasks)) return; // nothing yet, so this round goes on
    round.current = null;
    const mine = ++turn.current, say = (text: string, hash?: string) => { if (turn.current === mine) setEnd({ text, hash }); };
    setGot({ coins: 0, tasks: 0 }); say(`Round over. Sending your $DOITFORIMD to ${short(address)}. This takes up to a minute.`);
    const id = await r.id;
    if (!id) return;
    for (let i = 0; i < 4; i++) {
      try {
        const out = await post<Earned>("/api/earn/end", { round: id, coins: r.coins, tasks: r.tasks });
        if ("problem" in out) return say(out.problem);
        tell({ arcade: "paid", earned: out.earned });
        void client.invalidateQueries({ queryKey: ["state"] });
        const most = out.limit === "day" ? ` You reached the ${n(DAY_MOST)} of today in this game.` : out.limit === "game" ? " This game has now given away all it had." : "";
        if (out.sent) return say(`${out.sent.sure ? "Sent" : "On its way:"} ${n(out.sent.paid ?? out.earned)} $DOITFORIMD to ${short(address)}.${most}`, out.sent.hash);
        if (!out.earned && !out.due) return say(`This round paid nothing.${most}`);
        return say(out.due < LEAST_SENT ? `You have ${n(out.due)} $DOITFORIMD. They are sent from ${LEAST_SENT} on, so play another round.${most}` : `You earned ${n(out.earned)} $DOITFORIMD. ${n(out.due)} wait for you and are sent by themselves a little later.${most}`);
      } catch { await wait(3000 * (i + 1)); } // the same round again gets the same answer
    }
    say("The connection broke before we heard the end. If the round arrived, your tokens come by themselves.");
  }

  const origin = new URL(host).origin;
  /** A game that asks hears how much its pot holds and if this player earns (games/pepes-armed shows it on its signs). */
  const tell = (m: object) => gameFrame()?.postMessage(m, origin);
  const tellState = () => tell({ arcade: "state", pot, per: Number(per ?? 0), earning: mode === "on", swaps });
  useEffect(tellState, [pot, per, mode, swaps]);
  const now = useRef({ begin, finish, address, mode, tellState });
  now.current = { begin, finish, address, mode, tellState };
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== gameFrame()) return;
      const said = (e.data as { playToEarn?: string; n?: number } | null)?.playToEarn, here = now.current;
      if ((e.data as { arcade?: string } | null)?.arcade === "hello") return here.tellState();
      if (!said || here.mode !== "on") return;
      if (said === "end") return void here.finish();
      if (said === "start") { void here.finish(); if (!round.current) here.begin(here.address); return; }
      if (said !== "coin" && said !== "task") return;
      const r = round.current ?? here.begin(here.address), more = Math.min(100, Math.max(1, Math.floor(Number(e.data.n)) || 1));
      if (said === "coin") r.coins += more; else r.tasks += more;
      setGot({ coins: r.coins, tasks: r.tasks });
    };
    // A player who leaves in the middle still gets what the round earned until then.
    const leave = () => {
      const r = round.current;
      if (!r?.name || !(r.coins || r.tasks)) return;
      round.current = null;
      void fetch("/api/earn/end", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ round: r.name, coins: r.coins, tasks: r.tasks }) }).catch(() => {});
    };
    window.addEventListener("message", hear); window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("message", hear); window.removeEventListener("pagehide", leave); leave(); };
  }, []);
  useEffect(() => { void now.current.finish(); }, [restarts]);

  const back = () => gameFrame()?.focus();
  async function join(e: FormEvent) {
    e.preventDefault();
    const to = address.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(to)) return setError("An Ethereum address starts with 0x and has 40 more characters.");
    setBusy(true); setError(""); setEnd(null);
    try {
      const out = await post<{ round: string }>("/api/earn/start", { job, address: to });
      if ("problem" in out) return setError(out.problem);
      try { localStorage.setItem(KEY, to); } catch { /* private window */ }
      setAddress(to); setGot({ coins: 0, tasks: 0 }); setMode("on"); back();
      round.current = { id: Promise.resolve(out.round), name: out.round, coins: 0, tasks: 0 };
    } catch { setError("The site did not answer. Please try again."); } finally { setBusy(false); }
  }
  async function fromWallet() {
    try { const [a] = await ask<string[]>("eth_requestAccounts"); if (a) { setAddress(a); setError(""); } } catch (e) { setError(e instanceof Error ? e.message : "Your wallet did not answer."); }
  }
  const worth = Math.min(ROUND_MOST, got.coins * rule.coin + got.tasks * rule.task), playing = got.coins + got.tasks > 0;
  const counted = [got.coins && count(got.coins, "coin"), got.tasks && count(got.tasks, "task")].filter(Boolean).join(", ");
  return (
    <>
      <div className="earn-bar">
        <p role="status">{mode === "on" && playing ? <><b>{n(worth)} $DOITFORIMD</b> <span>{counted}{worth === ROUND_MOST ? ", the most for one round" : ""}</span></>
          : end ? <>{end.text} {end.hash && <a href={`https://etherscan.io/tx/${end.hash}`} target="_blank" rel="noopener">See it on Etherscan</a>}</>
          : mode === "off" ? "You play just for fun." : `Play to earn: ${ruleText(rule)}.`}</p>
        {mode === "on" && playing ? <button type="button" onClick={() => { void finish(); back(); }}>Send them now</button> : mode !== "ask" && <button type="button" onClick={() => setMode("ask")}>{mode === "on" ? `To ${short(address)}` : "Earn $DOITFORIMD"}</button>}
      </div>
      {mode === "ask" && (
        <div className="earn-ask">
          <form role="dialog" aria-labelledby="earn-title" onSubmit={(e) => void join(e)} noValidate>
            <h2 id="earn-title">Play to earn</h2>
            <p>You get {ruleText(rule)}. When your round ends, they go to your Ethereum address.</p>
            <label>Your Ethereum address<input value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={60} autoFocus /></label>
            {"ethereum" in window && <button type="button" className="linkish" onClick={() => void fromWallet()}>Load my wallet address</button>}
            {error && <p className="error" role="alert">{error}</p>}
            <div><button type="submit" className="button" disabled={busy}>{busy ? "One moment" : "Play and earn"}</button><button type="button" className="button plain" onClick={() => { setMode("off"); round.current = null; back(); }}>Just play</button></div>
            <p className="soft">Only your public address, so you sign nothing and pay nothing. One round pays up to {n(ROUND_MOST)}, one day up to {n(DAY_MOST)}. This game has {n(pot)} left to give.</p>
          </form>
        </div>
      )}
    </>
  );
}
