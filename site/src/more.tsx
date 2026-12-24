// The donation address, and the pop-up for the moment when the donations cannot pay for a free thing any more.
import { useEffect, useRef, useState } from "react";
import { DONATE } from "../shared/catalog.ts";

export function Address() {
  const [copied, setCopied] = useState(false), field = useRef<HTMLInputElement>(null);
  async function copy() {
    try { await navigator.clipboard.writeText(DONATE); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { field.current?.select(); }
  }
  return <div className="address"><input ref={field} readOnly value={DONATE} aria-label="Donation address" onFocus={(e) => e.target.select()} /><button type="button" className="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div>;
}

const EVENT = "need-donations";
/** Opens the pop-up. `coin` is the one that is used up. */
export const needMore = (coin: string) => void window.dispatchEvent(new CustomEvent(EVENT, { detail: coin }));

export function NeedMore() {
  const box = useRef<HTMLDialogElement>(null), [coin, setCoin] = useState("IMD");
  useEffect(() => {
    const open = (e: Event) => { setCoin(String((e as CustomEvent).detail)); if (!box.current?.open) box.current?.showModal(); box.current?.querySelector<HTMLElement>(".button")?.focus(); }; // the focus is on Copy, so the address shows its start
    window.addEventListener(EVENT, open);
    return () => window.removeEventListener(EVENT, open);
  }, []);
  return (
    <dialog ref={box} className="more" aria-labelledby="more" onClick={(e) => { if (e.target === box.current) box.current?.close(); }}>
      <div>
        <h2 id="more">Do It For IMD needs more donations to continue</h2>
        <p>The donated {coin} is used up. Send {coin} on Ethereum to this address, and everybody plays on for free.</p>
        <Address />
        <button type="button" className="ghost" onClick={() => box.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}
