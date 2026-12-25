// The swap of a game with the arcade's hook (../../hook). The game only asks for it (games/pepes-armed, the golden throne): it never
// sees a wallet. This window shows the price, the visitor's wallet asks, and the game hears how it ended.
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { frameUrl, type Game } from "../shared/catalog.ts";
import { gamePool, HOOK_FEE, percent, TOKEN } from "../shared/token.ts";
import { WalletError } from "../shared/x402.ts";
import { useArcade } from "./arcade.tsx";
import { gameFrame } from "./earn.tsx";
import { nice, units } from "./hooksign.tsx";

export function GameSwap({ game }: { game: Game }) {
  const client = useQueryClient(), per = useArcade()?.tokensPerImdusd ?? null, origin = new URL(frameUrl(game)).origin;
  const [open, setOpen] = useState(false), [sell, setSell] = useState(false), [amount, setAmount] = useState("1"), [busy, setBusy] = useState(false);
  const [note, setNote] = useState(""), [real, setReal] = useState<bigint | null>(null);
  const [from, to] = sell ? ["$DOITFORIMD", "imdUSD"] : ["imdUSD", "$DOITFORIMD"], value = units(amount);
  const about = real ?? (per && value ? (sell ? value / BigInt(per) : value * BigInt(per)) : null);
  function turn(back: boolean, much?: number) { setSell(back); setNote(""); setReal(null); setAmount(back ? per ?? "50000" : String(much ?? 1)); }

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const d = e.data as { arcade?: string; sell?: boolean; amount?: number } | null;
      if (d?.arcade !== "swap" || e.origin !== origin || e.source !== gameFrame()) return;
      setOpen((was) => { if (!was) turn(!!d.sell, Number(d.amount) > 0 && Number(d.amount) <= 1000 ? Number(d.amount) : 1); return true; });
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  });
  function close() { setOpen(false); gameFrame()?.focus(); }
  async function press(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!value) return setNote("Type an amount first, for example 1.");
    setBusy(true);
    try {
      const { swap, lastSwap, PriceMoved } = await import("./swap.ts"), last = await lastSwap();
      if (last) return setNote(`Your last swap went through: you got ${nice(last.got)} ${last.token === TOKEN ? "$DOITFORIMD" : "imdUSD"}. Press again for another one.`);
      const got = await swap(TOKEN, sell, value, about, (step) => setNote(`${step[0]!.toUpperCase()}${step.slice(1)}.`), gamePool(game.id)!).catch((x: unknown) => {
        if (!(x instanceof PriceMoved)) throw x;
        setReal(x.now); setNote(`You get about ${nice(x.now)} ${to} for this. Press again to swap.`);
        return null;
      });
      if (got === null) return;
      gameFrame()?.postMessage({ arcade: "swapped", text: `you got ${nice(got)} ${to}` }, origin);
      setReal(null); setNote(""); close();
    } catch (x) { setNote(x instanceof WalletError ? `${x.message[0]!.toUpperCase()}${x.message.slice(1)}` : "That did not work. Look in your wallet before you try again."); } finally { setBusy(false); void client.invalidateQueries({ queryKey: ["state"] }); }
  }
  if (!open) return null;
  return (
    <div className="earn-ask">
      <form role="dialog" aria-labelledby="swap-title" onSubmit={(e) => void press(e)} noValidate>
        <h2 id="swap-title">Swap in this game</h2>
        <p>A real swap on Ethereum, with your own coins.</p>
        <label>You give, in {from}<input value={amount} onChange={(e) => { setAmount(e.target.value); setNote(""); setReal(null); }} inputMode="decimal" maxLength={16} disabled={busy} autoFocus /></label>
        <p>You get {about === null ? to : <><b>about {nice(about)}</b> {to}</>} <button type="button" className="linkish" onClick={() => turn(!sell)} disabled={busy}>Turn around</button></p>
        {note && <p className="error" role="status">{note}</p>}
        <div><button type="submit" className="button" disabled={busy}>{busy ? "One moment" : "Swap"}</button><button type="button" className="button plain" onClick={close}>Back to the game</button></div>
        <p className="soft">{percent(HOOK_FEE.pot)} of your swap fills the prize pot of this game, and {percent(HOOK_FEE.donation)} lets other people play for free. The pool takes its usual 1.25%. A swap wins nothing: the prizes are for playing.</p>
      </form>
    </div>
  );
}
