// The bar over a game that pays. The game only says "start", "coin", "task" and "end" (PLAY_TO_EARN in ../../play/shared.js). The Worker
// counts again, within shared/earn.ts, and pays. The box in the order form is in extras.tsx.
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { BUDGET, DAY_MOST, LEAST_SENT, ROUND_MOST, type Rule, ruleText, shortAddress as short } from "../shared/earn.ts";
import { type King, race } from "../shared/kings.ts";
import type { Earned } from "../shared/types.ts";
import { count, roundOver, useArcade } from "./arcade.tsx";
import { Crown } from "./icons.tsx";
import { NAME_MOST, type Named } from "../shared/names.ts";
import { chooseName, nameNow } from "./names.ts";
import { ask } from "./wallet.ts";

const n = (v: number) => v.toLocaleString("en-US");

const KEY = "imd-earn-address";
export const known = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
/** The answer, or the reason why the site said no. Throws when no answer came. */
export async function post<T>(path: string, body: unknown): Promise<T | { problem: string }> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status >= 500) throw new Error(String(r.status));
  return r.json();
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
interface Round { id: Promise<string | null>; name: string | null; coins: number; tasks: number }

/** What the game may still give, in whole DOITFORIMD. */
export const leftOf = (r: { given?: number; budget?: number }) => Math.max(0, (r.budget ?? BUDGET) - (r.given ?? 0));
export const gameFrame = () => document.querySelector<HTMLIFrameElement>(".stage iframe")?.contentWindow ?? null;

/** The question for an address, over a game. `go` starts with it, and gives back what is wrong, if anything. */
export function AddressAsk({ title, text, small, yes, go, skip }: { title: string; text: ReactNode; small: ReactNode; yes: string; go: (address: string) => Promise<string | null>; skip: () => void }) {
  const [address, setAddress] = useState(known), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const [typed, setTyped] = useState<string | null>(null), [has, setHas] = useState<{ of: string; is: Named } | null>(null), to = address.trim(), valid = /^0x[0-9a-fA-F]{40}$/.test(to), now = has?.of === to ? has.is : null;
  const name = typed ?? now?.name ?? "";
  useEffect(() => { // the username that this wallet has now
    if (!valid) return;
    let here = true;
    void nameNow(to).then((is) => { if (here && is) setHas({ of: to, is }); });
    return () => { here = false; };
  }, [to, valid]);
  async function join(e: FormEvent) {
    e.preventDefault();
    if (!valid) return setError("An Ethereum address starts with 0x and has 40 more characters.");
    setBusy("One moment"); setError("");
    // Also without a name, so that a new wallet belongs to this browser from now on.
    if (name.trim() !== (now?.name ?? "") || now?.fresh) {
      const wrong = await chooseName(to, name.trim(), () => setBusy("Sign in your wallet")).catch(() => "The site did not answer. Please try again.");
      if (wrong && name.trim()) { setBusy(""); return setError(`${wrong} You can also play without a username.`); }
    }
    const problem = await go(to).catch(() => "The site did not answer. Please try again.");
    if (problem) { setBusy(""); return setError(problem); }
    try { localStorage.setItem(KEY, to); } catch { /* private window */ }
    gameFrame()?.focus();
  }
  async function fromWallet() {
    try { const [a] = await ask<string[]>("eth_requestAccounts"); if (a) { setAddress(a); setError(""); } } catch (e) { setError(e instanceof Error ? e.message : "Your wallet did not answer."); }
  }
  return (
    <div className="earn-ask">
      <form role="dialog" aria-labelledby="earn-title" onSubmit={(e) => void join(e)} noValidate>
        <h2 id="earn-title">{title}</h2>
        <p>{text}</p>
        <label>Your Ethereum address<input value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={60} autoFocus /></label>
        <label><span>Username <small>(optional, everybody sees it)</small></span><input className="name" value={name} onChange={(e) => { setTyped(e.target.value); setError(""); }} placeholder="Shown in place of your address" autoComplete="off" spellCheck={false} maxLength={NAME_MOST} /></label>
        {"ethereum" in window && <button type="button" className="linkish" onClick={() => void fromWallet()}>Load my wallet address</button>}
        {error && <p className="error" role="alert">{error}</p>}
        <div><button type="submit" className="button" disabled={!!busy}>{busy || yes}</button><button type="button" className="button plain" onClick={() => { skip(); gameFrame()?.focus(); }}>Just play</button></div>
        <p className="soft">{small}</p>
      </form>
    </div>
  );
}

/** Asks for an address, counts what the game reports, and has the tokens sent when a round ends. `restarts` changes when the
 *  visitor restarts the game. `host` is the game's own address: only messages from there count, and only that page hears the pot. */
export function Earn({ job, rule, host, restarts = 0, swaps = false }: { job: string; rule: Rule & { given?: number; budget?: number; king?: King }; host: string; restarts?: number; swaps?: boolean }) {
  const client = useQueryClient(), per = useArcade()?.tokensPerImdusd ?? null, pot = leftOf(rule);
  const [mode, setMode] = useState<"ask" | "on" | "off">("ask"), [address, setAddress] = useState(known);
  const [got, setGot] = useState({ coins: 0, tasks: 0 }), [end, setEnd] = useState<{ text: string; hash?: string } | null>(null), [week, setWeek] = useState<number | null>(null); // week: what this wallet earned here in seven days, before the round that runs
  const round = useRef<Round | null>(null), turn = useRef(0), began = useRef(0); // began: when the game started its round, also without an address

  function begin(to: string): Round {
    const r: Round = { coins: 0, tasks: 0, name: null, id: post<{ round: string; week: number | null }>("/api/earn/start", { job, address: to }).then((out) => {
      if ("problem" in out) { setMode("off"); setEnd({ text: out.problem }); return null; }
      setWeek(out.week); return (r.name = out.round);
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
        tell({ arcade: "paid", earned: out.earned }); setWeek(out.week);
        void client.invalidateQueries({ queryKey: ["state"] });
        const most = out.limit === "day" ? ` You reached the ${n(DAY_MOST)} of today in this game.` : out.limit === "game" ? " This game has now given away all it had." : "", won = out.crown ? "The crown is yours! " : "";
        if (out.sent) return say(`${won}${out.sent.sure ? "Sent" : "On its way:"} ${n(out.sent.paid ?? out.earned)} $DOITFORIMD to ${short(address)}.${most}`, out.sent.hash);
        if (!out.earned && !out.due) return say(`This round paid nothing.${most}`);
        return say(won + (out.due < LEAST_SENT ? `You have ${n(out.due)} $DOITFORIMD. They are sent from ${LEAST_SENT} on, so play another round.${most}` : `You earned ${n(out.earned)} $DOITFORIMD. ${n(out.due)} wait for you and are sent by themselves a little later.${most}`));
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
      if (said === "start") began.current = Date.now();
      if (said === "end") { if (began.current && Date.now() - began.current >= 10_000) roundOver(); began.current = 0; }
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
  async function join(to: string): Promise<string | null> {
    setEnd(null);
    const out = await post<{ round: string; week: number | null }>("/api/earn/start", { job, address: to });
    if ("problem" in out) return out.problem;
    setAddress(to); setWeek(out.week); setGot({ coins: 0, tasks: 0 }); setMode("on");
    round.current = { id: Promise.resolve(out.round), name: out.round, coins: 0, tasks: 0 };
    return null;
  }
  const worth = Math.min(ROUND_MOST, got.coins * rule.coin + got.tasks * rule.task), playing = got.coins + got.tasks > 0;
  const counted = [got.coins && count(got.coins, "coin"), got.tasks && count(got.tasks, "task")].filter(Boolean).join(", ");
  return (
    <>
      <div className="earn-bar" data-end={(!!end && !playing) || undefined}>
        <p role="status">{mode === "on" && playing ? <><b>{n(worth)} $DOITFORIMD</b> <span>{counted}{worth === ROUND_MOST ? ", the most for one round" : ""}</span></>
          : end ? <>{end.text} {end.hash && <a href={`https://etherscan.io/tx/${end.hash}`} target="_blank" rel="noopener">See it on Etherscan</a>}</>
          : mode === "off" ? "You play just for fun." : `Play to earn: ${ruleText(rule)}.`}</p>
        <p className="race"><Crown />{race(rule.king, mode === "on" ? short(address) : null, mode === "on" && week !== null ? week + worth : null, playing)}</p>
        {mode === "on" && playing ? <button type="button" onClick={() => { void finish(); back(); }}>Send them now</button> : mode !== "ask" && <button type="button" onClick={() => setMode("ask")}>{mode === "on" ? `To ${short(address)}` : "Earn $DOITFORIMD"}</button>}
      </div>
      {mode === "ask" && <AddressAsk title="Play to earn" yes="Play and earn" text={<>You get {ruleText(rule)}. When your round ends, they go to your Ethereum address.</>}
        small={<>Only your public address, so you pay nothing, and you sign nothing to earn. One round pays up to {n(ROUND_MOST)}, one day up to {n(DAY_MOST)}. This game has {n(pot)} left to give.</>}
        go={join} skip={() => { setMode("off"); round.current = null; }} />}
    </>
  );
}
