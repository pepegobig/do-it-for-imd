// The ping-pong table on the pink sign: two pepes, one ball and the button. ../shared/rally.ts has the rules, and the Worker keeps the rally.
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import type { Side } from "../shared/hookplay.ts";
import { DROP_MS, flown, type RallyView } from "../shared/rally.ts";
import { listen, useArcade } from "./arcade.tsx";

export interface Rally { r: RallyView; ahead: number } // ahead: how far the Worker's clock is before this one
/** The rally as the Worker tells it: at once over a socket, and with the live numbers when there is no socket. */
export function useRally(): Rally | null {
  const first = useArcade()?.rally, [heard, setHeard] = useState<Rally | null>(null);
  useEffect(() => listen("rally", (text) => { const r = JSON.parse(text) as RallyView; setHeard({ r, ahead: r.now - Date.now() }); }), []);
  useEffect(() => { if (first) setHeard((was) => (was && was.r.now >= first.now ? was : { r: first, ahead: first.now - Date.now() })); }, [first]);
  return heard;
}

const clockText = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
/** What happens on the table right now, in a few words. */
function says({ r, ahead }: Rally): string {
  const now = Date.now() + ahead;
  if (r.ball) return `${Math.max(0, Math.floor((now - r.ball.at) / 1000))} s · ${r.ball.who} hit it, waiting for ethereum`;
  if (r.last?.real && now - r.last.landed < 8000) return `golden smash by ${r.last.who}!`;
  if (r.since !== null) return `hit it back · ${clockText(r.since + DROP_MS - now)}`;
  return r.dropped && now - r.dropped.at < 60_000 ? `pepe dropped it after ${r.dropped.n}. your serve!` : "your serve!";
}

/** One pepe with a paddle, seen from the side. The right one is the same picture, mirrored. */
function Pepe({ side, swing, sad }: { side: Side; swing: number; sad: boolean }) {
  return (
    <svg className="pepe" data-side={side} viewBox="0 0 96 76" aria-hidden="true">
      <g transform={side === "right" ? "translate(96) scale(-1 1)" : undefined}>
        <path className={`shirt ${side}`} d="M11 76 C11 64 24 59 40 59 C57 59 69 64 69 76 Z" />
        <path className="skin" d="M8 45 C6 36 9 29 14 26 C11 11 31 7 36 18.5 C39 18 42 18 45 18.5 C50 7 70 11 67 26 C72 29 75 36 73 45 C71 58 57 63 40.5 63 C24 63 10 58 8 45 Z" />
        <g className="eye"><ellipse cx="25" cy="24.5" rx="8.6" ry="8" /><ellipse cx="56" cy="24.5" rx="8.6" ry="8" /></g>
        <g className="look"><circle cx="25" cy="25.5" r="4.2" /><circle cx="56" cy="25.5" r="4.2" /></g>
        <path className="lid" d="M16.4 22.5 C19 14.5 31 14.5 33.6 22.5 M47.4 22.5 C50 14.5 62 14.5 64.6 22.5" />
        <path className="lips" d={sad ? "M22 53 C32 43 49 43 60 52" : "M19 44 C31 55 51 55 63 43"} />
        <g className="arm" key={swing}><path className={`shirt ${side}`} d="M59 75 C62 67 69 63 75 59 L80 65 C75 70 71 74 69 76 Z" /><path className="grip" d="M76 63 L83 54" /><ellipse className="paddle" cx="87" cy="43" rx="6.8" ry="12.4" transform="rotate(18 87 43)" /></g>
      </g>
    </svg>
  );
}

const TRAIL = 5;
export function Court({ rally, children }: { rally: Rally | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), now = useRef(rally), [, tick] = useState(0);
  now.current = rally;
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  useEffect(() => {
    const el = box.current!, balls = [...el.querySelectorAll<HTMLElement>(".trail, .ball")].reverse(), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, path: [number, number][] = [];
    let frame = 0, last = performance.now(), at = now.current?.r.side === "left" ? 0 : 1, wide = el.clientWidth, high = el.clientHeight;
    const size = new ResizeObserver(() => { wide = el.clientWidth; high = el.clientHeight; });
    size.observe(el);
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      const state = now.current, dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (!state) return;
      const { r, ahead } = state, clock = Date.now() + ahead, end = r.side === "left" ? 0 : 1, gone = r.ball ? flown((clock - r.ball.at) / 1000) : 0, want = !r.ball ? end : r.ball.from === "left" ? gone : 1 - gone;
      at += (want - at) * Math.min(1, dt * (r.ball ? 9 : r.last?.real ? 11 : 6)); // it follows its flight, and drops in fast when Ethereum has confirmed the swap
      if (Math.abs(want - at) < 0.002) at = want;
      const fell = r.dropped ? (clock - r.dropped.at) / 1000 : 99, start = wide * 0.5 - Math.min(wide * 0.5 - 60, 330), from = Math.max(66, start), rest = at === end && !r.ball;
      const x = from + (wide - 2 * from) * at, lift = rest ? (calm || (fell >= 0 && fell < 1.6) ? 0 : Math.abs(Math.sin(t / 330)) * high * 0.17) : 4 * at * (1 - at) * high * 0.41;
      const y = high * 0.52 - lift + (rest && fell >= 0 && fell < 1.6 ? Math.min(1, fell * 2.4) ** 2 * high * 0.36 : 0);
      path.unshift([x, y]); path.length = Math.min(path.length, TRAIL * 5 + 1);
      balls.forEach((b, i) => { const p = path[Math.min(path.length - 1, i * 5)]!; b.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; });
      el.style.setProperty("--look", `${((at - 0.5) * 5).toFixed(2)}px`); el.style.setProperty("--up", `${(-lift / high * 5).toFixed(2)}px`);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); size.disconnect(); };
  }, []);
  const r = rally?.r, clock = Date.now() + (rally?.ahead ?? 0), hitBy = (side: Side) => (r?.ball?.from === side ? r.ball.at : r?.last?.from === side ? r.last.at : 0), sad = !!r?.dropped && !r.ball && r.since === null && clock - r.dropped.at < 8000;
  return (
    <div className="court" ref={box} data-side={r?.side ?? "right"} data-air={r?.ball ? true : undefined} data-gold={(!r?.ball && r?.last?.real) || undefined} data-smash={(!r?.ball && r?.last?.real && clock - r.last.landed < 1200) || undefined}>
      <Pepe side="left" swing={hitBy("left")} sad={sad} /><Pepe side="right" swing={hitBy("right")} sad={sad} />
      <span className="coin left">$imdUSD</span><span className="coin right">$DOITFORIMD</span>
      <i className="table" /><i className="net" />
      {Array.from({ length: TRAIL }, (_, i) => <i key={i} className="trail" style={{ opacity: 0.42 - i * 0.075, "--size": `${15 - i * 2.2}px` } as CSSProperties} />).reverse()}
      <i className="ball" />
      <p className="says" aria-live="off">{rally ? says(rally) : ""}</p>
      {children}
    </div>
  );
}
