// The live numbers, and the ping that tells the arcade who is here and what they play.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CATALOG, type Game, withMade } from "../shared/catalog.ts";
import type { State } from "../shared/types.ts";

const PING_MS = 45_000;
/** 32 random hex digits: a name that nobody can guess. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
/** The names of free presses until their end is known, also after a reload. The same press again gets the first answer, so nothing is
 *  paid twice. Each press keeps its own name, so one that ends never forgets another one. */
const PRESS = "imd-presses";
const presses = (): Record<string, string> => {
  try {
    const old = JSON.parse(localStorage.getItem("imd-press") ?? "null") as { what: string; id: string } | null; // the one slot of before 2026-12-25
    return { ...(old ? { [old.what]: old.id } : {}), ...(JSON.parse(localStorage.getItem(PRESS) ?? "{}") as Record<string, string>) };
  } catch { return {}; }
};
const keep = (all: [string, string][]) => { try { localStorage.setItem(PRESS, JSON.stringify(Object.fromEntries(all.slice(-20)))); localStorage.removeItem("imd-press"); } catch { /* private window */ } };
export function pressId(what: string): string {
  const all = presses(), was = all[what];
  if (typeof was === "string" && /^[0-9a-f]{32}$/.test(was)) return was;
  const id = newId();
  keep([...Object.entries(all), [what, id]]);
  return id;
}
/** Forgets this press when its answer is final: it went through, or nothing was sent. */
export function pressEnded(id: string, status: number, sure?: boolean) {
  if ((status === 200 && sure) || (status >= 400 && status < 500 && status !== 429)) keep(Object.entries(presses()).filter(([, known]) => known !== id));
}
/** This browser's player on the leaderboard: a random id that stays in the browser. */
function playerId(): string {
  const fresh = newId();
  try {
    const known = localStorage.getItem("imd-player");
    if (known && /^[0-9a-f]{32}$/.test(known)) return known;
    localStorage.setItem("imd-player", fresh);
  } catch { /* a private window loses its place on the leaderboard when it closes */ }
  return fresh;
}
export const player = playerId();
const tab = newId();

async function call(path: string, init?: RequestInit): Promise<State> {
  const r = await fetch(path, init);
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r.json();
}

export const useArcade = () =>
  useQuery({ queryKey: ["state"], queryFn: () => call("/api/state"), staleTime: PING_MS, retry: 2, refetchOnWindowFocus: false }).data;

/** All games, with the finished games of visitors. */
export function useGames(): Game[] {
  const state = useArcade(), made = state?.made, pots = state?.pots;
  return useMemo(() => (made ? withMade(made, pots) : CATALOG), [made, pots]);
}

const Playing = createContext<(game: string | null) => void>(() => {});
/** Tells the arcade that a game runs in this tab while the component is on the page. */
export function usePlaying(game: string | null) {
  const set = useContext(Playing);
  useEffect(() => { set(game); return () => set(null); }, [game, set]);
}

let ended = 0; // rounds that this player finished since the last ping
/** A round is over, in a game that says so. Each one is a play. */
export const roundOver = () => { ended++; };

export function ArcadeProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [game, setGame] = useState<string | null>(null);
  const ping = useCallback(async () => {
    const rounds = ended;
    ended = 0;
    try {
      const state = await call("/api/ping", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tab, game, active: document.hasFocus(), player, ended: rounds }), // the focus in the game's frame counts too
      });
      if (state.asOf) client.setQueryData(["state"], state);
    } catch { ended += rounds; /* the next ping tries again; the page shows the last numbers it has */ }
  }, [client, game]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === "visible") void ping(); };
    go();
    // A closing page signs off, and the player gets the time since the ping before.
    const leave = () => void fetch("/api/ping", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ tab, game: null, player, bye: true, ended }) }).catch(() => {});
    const timer = setInterval(go, PING_MS);
    document.addEventListener("visibilitychange", go);
    window.addEventListener("pagehide", leave);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", go); window.removeEventListener("pagehide", leave); };
  }, [ping]);
  return <Playing value={setGame}>{children}</Playing>;
}

/** Hears what the Worker says about one game at once, over a socket that opens again by itself. Returns how to stop. */
export function listen(game: string, hear: (text: string) => void): () => void {
  let socket: WebSocket | null = null, timer: ReturnType<typeof setTimeout>, tries = 0, gone = false;
  const open = () => {
    socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live/${game}`);
    socket.onmessage = (e) => { if (e.data === "pong") return; tries = 0; hear(e.data as string); };
    socket.onclose = () => { if (!gone) timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** tries++)); };
  };
  open();
  const beat = setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send("ping"); }, 30_000);
  return () => { gone = true; clearTimeout(timer); clearInterval(beat); socket?.close(); };
}

export const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const count = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export function timeLeft(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}
