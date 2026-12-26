// What a swap does in a visitor's game with the arcade's hook (../../hook). Whoever orders a game chooses from these four. They fit every
// kind of game: gold with a small boost, the weather, a bonus level for everybody, and guests. Nobody pays to win: "Swap for free" makes a player golden exactly like
// a swap with own coins, and what a coin or a task pays never changes (the owner, 2026-12-26).
/** look: gold is only for show. Games from before 2026-12-26 have it. The form gives power now. */
export interface HookRule { look?: true; power?: true; world?: true; goal?: number; crowd?: true }
/** Swaps that fill the bar once. */
export const GOAL = { least: 5, most: 1000, usual: 10 };
export const BONUS_LEVELS = 3; // that each game with a team goal has
export const GOLDEN_MS = 86_400_000, WEATHER_MS = 5 * 60_000; // how long a swapper stays golden, and how long a swap makes the weather
export const CROWD = 10;

export function isHook(v: unknown): v is HookRule {
  const h = (v ?? {}) as Record<string, unknown>, goal = h.goal;
  if (h.look && h.power) return false;
  if ([h.look, h.power, h.world, h.crowd].some((x) => x !== undefined && x !== true)) return false;
  if (goal !== undefined && !(Number.isInteger(goal) && (goal as number) >= GOAL.least && (goal as number) <= GOAL.most)) return false;
  return !!(h.look || h.power || h.world || goal || h.crowd);
}
/** The line in the order, as ruleLine in earn.ts: public at IMD, written only by our Worker, and read again when the game is finished. */
export const hookLine = (h: HookRule) => `Hook: ${[h.look && "golden look", h.power && "golden power", h.world && "living world", h.goal && `bonus level every ${h.goal} swaps`, h.crowd && "swappers in the game"].filter(Boolean).join(", ")}`;
export function hookIn(objective: string | undefined): HookRule | null {
  const m = /^Hook: (golden look|golden power)?(?:, )?(living world)?(?:, )?(?:bonus level every (\d{1,4}) swaps)?(?:, )?(swappers in the game)?$/m.exec(objective ?? "");
  const h: HookRule | null = m && { ...(m[1] === "golden power" ? { power: true } : m[1] ? { look: true } : {}), ...(m[2] ? { world: true } : {}), ...(m[3] ? { goal: Number(m[3]) } : {}), ...(m[4] ? { crowd: true } : {}) };
  return isHook(h) ? h : null;
}

/** The swaps in a game's pool: all of them, and the last ones that were made on this site, newest first. */
export interface Swaps { n: number; last: { who: string; buy: boolean; at: number }[] }
/** What the game hears (window.GameSwap in ../../play/shared.js). The order text explains each field to the swarm (../worker/orders.ts). */
export interface HookState { pot: number; swaps: number; golden: boolean; weather: "calm" | "sun" | "storm"; bonus: number; toNext: number; swappers: string[] }
export function stateFor(rule: HookRule, pot: number, swaps: Swaps, goldenUntil: number, now: number): HookState {
  const last = swaps.last[0], bonus = rule.goal ? Math.min(BONUS_LEVELS, Math.floor(swaps.n / rule.goal)) : 0;
  return {
    pot, swaps: swaps.n, golden: !!(rule.look || rule.power) && goldenUntil > now,
    weather: rule.world && last && now - last.at < WEATHER_MS ? (last.buy ? "sun" : "storm") : "calm",
    bonus, toNext: rule.goal && bonus < BONUS_LEVELS ? rule.goal - (swaps.n % rule.goal) : 0,
    swappers: rule.crowd ? [...new Set(swaps.last.map((s) => s.who))].slice(0, CROWD) : [],
  };
}
