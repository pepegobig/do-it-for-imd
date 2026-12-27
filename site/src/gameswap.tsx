// The swaps of a game with the arcade's hook (../../hook). The game only asks for one (window.GameSwap in ../../play/shared.js, and the
// golden throne of games/pepes-armed): it never sees a wallet. This window shows the price, the visitor's wallet asks, and the game hears
// how it ended and what the swaps change in its world (shared/hook.ts).
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { GOLDEN_MS, type HookRule, stateFor, type Swaps } from "../shared/hook.ts";
import { gamePool, HOOK_FEE, percent, TOKEN } from "../shared/token.ts";
import { WalletError } from "../shared/x402.ts";
import { pressEnded, pressId, useArcade } from "./arcade.tsx";
import { needMore } from "./more.tsx";
import { gameFrame } from "./earn.tsx";
import { nice, units } from "./hooksign.tsx";

const GOLDEN = "imd-golden"; // game -> until when this browser's player is golden there
const golden = (): Record<string, number> => { try { return (JSON.parse(localStorage.getItem(GOLDEN) ?? "{}") as Record<string, number>) ?? {}; } catch { return {}; } };
function turnGolden(id: string) {
  const now = Date.now(), all = Object.fromEntries(Object.entries({ ...golden(), [id]: now + GOLDEN_MS }).filter(([, until]) => until > now));
  try { localStorage.setItem(GOLDEN, JSON.stringify(all)); } catch { /* private window */ }
}
const NONE: Swaps = { n: 0, last: [] };

/** `pool` is the game's number in the hook. Without one, its pool is not open yet. `pot`: what the game may still give to players. `moves`: in this
 *  game each swap is a move, and free moves have buttons of their own. */
export function GameSwap({ id, host, pool, hook, swaps = NONE, pot, moves = false }: { id: string; host: string; pool?: number; hook?: HookRule; swaps?: Swaps; pot: number; moves?: boolean }) {
  const client = useQueryClient(), per = useArcade()?.tokensPerImdusd ?? null, origin = new URL(host).origin, key = gamePool(pool);
  const [open, setOpen] = useState(false), [sell, setSell] = useState(false), [amount, setAmount] = useState("1"), [busy, setBusy] = useState(false);
  const [note, setNote] = useState(""), [real, setReal] = useState<bigint | null>(null);
  const [from, to] = sell ? ["$DOITFORIMD", "$imdUSD"] : ["$imdUSD", "$DOITFORIMD"], value = units(amount);
  const about = real ?? (per && value ? (sell ? value / BigInt(per) : value * BigInt(per)) : null);
  function turn(back: boolean, much?: number) { setSell(back); setNote(""); setReal(null); setAmount(back ? per ?? "50000" : String(much ?? 1)); }

  const told = useRef(""), closed = useRef(0);
  /** The game hears its state when it asks, and when it changed. The weather also ends by itself, so a clock looks again. */
  function tell(again: boolean) {
    const state = hook && stateFor(hook, pot, swaps, golden()[id] ?? 0, Date.now()), text = JSON.stringify(state);
    if (!state || (!again && told.current === text)) return;
    told.current = text; gameFrame()?.postMessage({ arcade: "hook", state }, origin);
  }
  // The swaps of others change the game too, so an open hook game asks for news more often than the rest of the site.
  useEffect(() => {
    if (!hook) return;
    const timer = setInterval(() => void client.invalidateQueries({ queryKey: ["state"] }), 15_000);
    return () => clearInterval(timer);
  }, [!!hook, client]);
  useEffect(() => { tell(false); const timer = setInterval(() => tell(false), 10_000); return () => clearInterval(timer); });
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const d = e.data as { arcade?: string; sell?: boolean; amount?: number } | null;
      if (e.origin !== origin || e.source !== gameFrame()) return;
      if (d?.arcade === "hello") return tell(true);
      if (d?.arcade !== "swap") return;
      if (Date.now() - closed.current < 1500) return; // a game that asks again and again must not trap the player
      setOpen((was) => { if (!was) turn(!!d.sell, Number(d.amount) > 0 && Number(d.amount) <= 1000 ? Number(d.amount) : 1); return true; });
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  });
  function close() { closed.current = Date.now(); setOpen(false); gameFrame()?.focus(); }
  async function press(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!key) return setNote("The pool of this game opens in a few minutes. Please try again then.");
    if (!value) return setNote("Type an amount first, for example 1.");
    setBusy(true);
    try {
      const { swap, lastSwap, PriceMoved } = await import("./swap.ts"), last = await lastSwap();
      if (last) return setNote(`Your last swap went through: you got ${nice(last.got)} ${last.token === TOKEN ? "$DOITFORIMD" : "$imdUSD"}. Press again for another one.`);
      const got = await swap(TOKEN, sell, value, about, (step) => setNote(`${step[0]!.toUpperCase()}${step.slice(1)}.`), key).catch((x: unknown) => {
        if (!(x instanceof PriceMoved)) throw x;
        setReal(x.now); setNote(`You get about ${nice(x.now)} ${to} for this. Press again to swap.`);
        return null;
      });
      if (got === null) return;
      gameFrame()?.postMessage({ arcade: "swapped", text: `you got ${nice(got)} ${to}` }, origin);
      turnGolden(id); setReal(null); setNote(""); close();
    } catch (x) { setNote(x instanceof WalletError ? `${x.message[0]!.toUpperCase()}${x.message.slice(1)}` : "That did not work. Look in your wallet before you try again."); } finally { setBusy(false); void client.invalidateQueries({ queryKey: ["state"] }); }
  }
  /** No wallet needed: the donations swap in the pool of this game. What comes back stays in the pot. */
  async function free() {
    if (busy) return;
    setBusy(true); setNote("The pot swaps for you. Ethereum needs up to a minute.");
    try {
      const press = pressId(`game ${id} ${sell}`), r = await fetch("/api/swap/free", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ back: sell, id: press, game: id }) });
      const out = (await r.json()) as { problem?: string; coin?: string; hash?: string; sure?: boolean };
      pressEnded(press, r.status, out.sure);
      if (r.status === 402) needMore(out.coin ?? from);
      if (!r.ok || !out.hash) { const why = out.problem ?? "That did not work. Please try again."; return setNote(why[0]!.toUpperCase() + why.slice(1)); }
      gameFrame()?.postMessage({ arcade: "swapped", text: "the pot swapped for you" }, origin);
      turnGolden(id); setNote(""); close(); void client.invalidateQueries({ queryKey: ["state"] });
    } catch { setNote("The connection broke. Press again: a swap that went through is found first."); } finally { setBusy(false); }
  }
  if (!open) return null;
  return (
    <div className="earn-ask">
      <form role="dialog" aria-labelledby="swap-title" onSubmit={(e) => void press(e)} noValidate>
        <h2 id="swap-title">Swap in this game</h2>
        <p>{moves ? "A real swap on Ethereum with your own coins. It is one move in the game: a buy goes left, a sell goes right." : "A real swap on Ethereum. The donations can make it for you, or you swap your own coins."}{hook?.power ? " Both turn you golden for a day, with a boost in the game." : hook?.look ? " Both turn you golden for a day." : ""}</p>
        {!moves && <button type="button" className="button gold" onClick={() => void free()} disabled={busy}>{busy ? "One moment" : "Swap for free"}</button>}
        <label>{moves ? "You give" : "Your own coins: you give"}, in {from}<input value={amount} onChange={(e) => { setAmount(e.target.value); setNote(""); setReal(null); }} inputMode="decimal" maxLength={16} disabled={busy} autoFocus /></label>
        <p>You get {about === null ? to : <><b>about {nice(about)}</b> {to}</>} <button type="button" className="linkish" onClick={() => turn(!sell)} disabled={busy}>Turn around</button></p>
        {note && <p className="error" role="status">{note}</p>}
        <div><button type="submit" className={moves ? "button" : "button dark"} disabled={busy}>{busy ? "One moment" : moves ? "Swap" : "Swap my own"}</button><button type="button" className="button plain" onClick={close}>Back to the game</button></div>
        <p className="soft">{percent(HOOK_FEE.pot)} of your swap fills the prize pot of this game, and {percent(HOOK_FEE.donation)} lets other people play for free. The pool takes its usual 1.25%. A swap wins nothing: the prizes are for playing.</p>
      </form>
    </div>
  );
}
