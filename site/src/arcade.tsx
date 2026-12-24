// The live numbers, and the ping that tells the arcade who is here and what they play.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CATALOG, type Game, withMade } from "../shared/catalog.ts";
import type { State } from "../shared/types.ts";

const PING_MS = 45_000;
/** 32 random hex digits: a name that nobody can guess. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
/** The name of a free press until its end is known, also after a reload. The same press again gets the first answer, so nothing is
 *  paid twice. Another press gets a name of its own. */
const PRESS = "imd-press";
export function pressId(what: string): string {
  try {
    const was = JSON.parse(localStorage.getItem(PRESS) ?? "null") as { what: string; id: string } | null;
    if (was?.what === what && /^[0-9a-f]{32}$/.test(was.id)) return was.id;
  } catch { /* a new name */ }
  const id = newId();
  try { localStorage.setItem(PRESS, JSON.stringify({ what, id })); } catch { /* private window */ }
  return id;
}
/** Forgets the press when the answer is final: it went through, or nothing was sent. */
export function pressEnded(status: number, sure?: boolean) {
  if ((status === 200 && sure) || (status >= 400 && status < 500 && status !== 429)) try { localStorage.removeItem(PRESS); } catch { /* private window */ }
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
  const made = useArcade()?.made;
  return useMemo(() => (made?.length ? withMade(made) : CATALOG), [made]);
}

const Playing = createContext<(game: string | null) => void>(() => {});
/** Tells the arcade that a game runs in this tab while the component is on the page. */
export function usePlaying(game: string | null) {
  const set = useContext(Playing);
  useEffect(() => { set(game); return () => set(null); }, [game, set]);
}

export function ArcadeProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [game, setGame] = useState<string | null>(null);
  const counted = useRef<string | null>(null);
  const ping = useCallback(async () => {
    const started = game !== null && counted.current !== game;
    counted.current = game;
    try {
      const state = await call("/api/ping", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tab, game, started, player }),
      });
      if (state.asOf) client.setQueryData(["state"], state);
    } catch { /* the next ping tries again; the page shows the last numbers it has */ }
  }, [client, game]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === "visible") void ping(); };
    go();
    // A closing page signs off, and the player gets the time since the ping before.
    const leave = () => void fetch("/api/ping", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ tab, game: null, started: false, player, bye: true }) }).catch(() => {});
    const timer = setInterval(go, PING_MS);
    document.addEventListener("visibilitychange", go);
    window.addEventListener("pagehide", leave);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", go); window.removeEventListener("pagehide", leave); };
  }, [ping]);
  return <Playing value={setGame}>{children}</Playing>;
}

export const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const count = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export function timeLeft(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}
