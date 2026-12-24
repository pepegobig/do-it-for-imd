// What the swarm has built into the games: Feed Squeek levels and Swarm Derby ballparks, read from the games' own lists.
import type { Built } from "../shared/types.ts";
import { short, UPSTREAM, xHandle } from "./lib.ts";

const IMD_API = "https://api.imd.fun";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export interface JobFacts { seats: string[]; minutes: number }

const json = async <T>(url: string): Promise<T> => {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: 120, cacheEverything: true } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json<T>();
};

/** Who built a job and how long it took. Null while the job is not finished. */
export async function jobFacts(id: string): Promise<JobFacts | null> {
  const j = await json<{ state?: string; createdAt?: string; updatedAt?: string; nodes?: { seat?: { tokenId?: string } | null }[] }>(`${IMD_API}/jobs/${id}`);
  if (j.state !== "completed") return null;
  const seats = [...new Set((j.nodes ?? []).map((n) => n.seat?.tokenId).filter((t): t is string => /^\d{1,6}$/.test(t ?? "")))];
  const minutes = Math.max(1, Math.round((Date.parse(j.updatedAt ?? "") - Date.parse(j.createdAt ?? "")) / 60_000));
  return Number.isFinite(minutes) ? { seats, minutes } : null;
}

interface LevelEntry { id?: string; name?: string; start?: number; speed?: number; weapon?: { name?: string }; added?: string; order?: { job?: string } }
export async function readLevels(): Promise<Built[]> {
  const { levels = [] } = await json<{ levels?: LevelEntry[] }>(`${UPSTREAM["feed-squeek"]}/levels/index.json`);
  return levels.filter((l) => /^[a-z0-9-]{3,48}$/.test(l.id ?? "") && DATE.test(l.added ?? "")).map((l) => ({
    game: "feed-squeek", kind: "level", id: l.id!, name: short(l.name, 40) || l.id!, added: l.added!,
    detail: `${Math.round(l.start ?? 14)} snacks, ${Math.round(((l.speed ?? 1) - 1) * 100)}% faster. Weapon: ${(short(l.weapon?.name, 40) || "standard scope").toLowerCase()}.`,
    credit: null, seats: [], minutes: null, job: UUID.test(l.order?.job ?? "") ? l.order!.job! : null,
  }));
}

interface Theme { title?: string; shoutout?: string | null; stadium?: { name?: string }; batter?: { name?: string } }
/** A ballpark that cannot be read right now keeps its last known entry. */
export async function readBallparks(known: Built[]): Promise<Built[]> {
  const base = `${UPSTREAM["swarm-derby"]}/themes`;
  const { days = {} } = await json<{ days?: Record<string, string> }>(`${base}/index.json`);
  const dates = Object.keys(days).filter((d) => DATE.test(d) && DATE.test(days[d] ?? "")).sort().slice(-12);
  const themes = await Promise.all(dates.map(async (d): Promise<Built | null> => {
    try {
      const t = await json<Theme>(`${base}/${days[d]}/theme.json`);
      return {
        game: "swarm-derby", kind: "ballpark", id: days[d]!, name: short(t.stadium?.name, 40) || short(t.title, 40), added: d,
        detail: `${short(t.title, 40)} day. ${short(t.batter?.name, 24)} at bat.`, credit: xHandle(t.shoutout), seats: [], minutes: null, job: null,
      };
    } catch { return known.find((b) => b.id === days[d]) ?? null; }
  }));
  return themes.filter((t): t is Built => t !== null);
}

/** How many Feed Squeek level orders the swarm is working on now. The order texts are not shown: anyone can write them. */
export async function ordersRunning(): Promise<number> {
  const { jobs = [] } = await json<{ jobs?: { state?: string; objective?: string }[] }>(`${IMD_API}/jobs?limit=50&q=Feed%20Squeek%20level%20order`);
  return jobs.filter((j) => j.objective?.startsWith("Feed Squeek level order") && !["completed", "blocked", "cancelled"].includes(j.state ?? "")).length;
}
