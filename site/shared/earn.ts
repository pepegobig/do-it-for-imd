// Play to earn: a player collects coins or completes tasks in a visitor's game, and the pot sends DOITFORIMD after the round.
// The game only reports what happened (../../play/made.js). It runs in the player's browser, so a script can report anything.
// These numbers are what keeps that harmless. The first one is the owner's (2026-12-25), the others are ours.
export const BUDGET = 100_000; // DOITFORIMD that one game may give away in its life
export const ROUND_MOST = 1_000; // for one round
export const DAY_MOST = 5_000; // for one player in one game on one day (UTC)
export const LEAST_SENT = 100; // less than this waits for the next round, because each payment costs a network fee
export const SENT_MOST = 10_000; // in one payment. The rest goes with the next one
/** What counts at most in a second of play. Nobody plays faster, and a script has to wait like everybody else. */
const PACE = { coin: 2, task: 0.5 };

/** What a game pays, in whole DOITFORIMD. 0: the game does not have this one. */
export interface Rule { coin: number; task: number; says?: string }
type Kind = "coin" | "task";
export const LIMIT: Record<Kind, { most: number; usual: number }> = { coin: { most: 100, usual: 10 }, task: { most: 500, usual: 50 } };
const fits = (kind: Kind, n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= LIMIT[kind].most;
export const isRule = (v: { coin?: unknown; task?: unknown }): v is Rule => fits("coin", v.coin) && fits("task", v.task) && v.coin + v.task > 0;

/** The owner's own games that pay. Their code is ours, so it says itself what counts as a coin or a task, and `says` tells the player. */
export const OWN_RULES: Record<string, Rule> = {
  // games/pepes-armed: the terrace slice is one coin, the VIP slice one task, the golden slice at the top four tasks. The climb is
  // skill only: no dice, no entry fee, and a swap wins nothing.
  "pepes-armed": { coin: 50, task: 250, says: "50 $DOITFORIMD for the terrace slice, 250 for the VIP slice or 1,000 for the golden slice" },
  // games/storm-watch: a coin is a doubloon in the beam. A task is a wave that nobody survives, a boat that comes home, or the whole night.
  "storm-watch": { coin: 10, task: 50 },
  // games/crash-yard: a coin is a gold coin in the yard, at most twelve in a round. A task is one of the twenty tasks of a test day.
  "crash-yard": { coin: 10, task: 50 },
};

/** The line in the order that says what the game pays. The order is public at IMD, and only our Worker writes this line, because a
 *  visitor's text has no line breaks. So the finished game's rule is read from its order. */
export const ruleLine = (r: Rule) => `Play to earn: ${[r.coin && `${r.coin} per coin`, r.task && `${r.task} per task`].filter(Boolean).join(", ")}`;
export function ruleIn(objective: string | undefined): Rule | null {
  const m = /^Play to earn: (?:(\d{1,3}) per coin)?(?:, )?(?:(\d{1,3}) per task)?$/m.exec(objective ?? "");
  const rule = m && { coin: Number(m[1] ?? 0), task: Number(m[2] ?? 0) };
  return rule && isRule(rule) ? rule : null;
}
/** "10 DOITFORIMD for each coin and 50 for each task" */
export const ruleText = (r: Rule) => r.says ?? [r.coin && `${r.coin} $DOITFORIMD for each coin`, r.task && `${r.task}${r.coin ? "" : " $DOITFORIMD"} for each task`].filter(Boolean).join(" and ");

/** 0x12ab…cd34 */
export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`.toLowerCase();
/** What a round is worth before the limits of the day and of the game. */
export function worth(rule: Rule, coins: number, tasks: number, seconds: number): number {
  const count = (n: number, pace: number) => Math.min(Math.max(0, Math.floor(n) || 0), Math.floor(Math.max(0, seconds) * pace));
  return Math.min(ROUND_MOST, count(coins, PACE.coin) * rule.coin + count(tasks, PACE.task) * rule.task);
}
