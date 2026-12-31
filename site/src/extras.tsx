// The two boxes under an order: play to earn, and a v4 hook (the owner, 2026-12-25). What is ticked is the whole description, so nobody has
// to explain anything. A hook needs play to earn, because its swaps fill the pot that pays the players: the two are ticked together.
import type { ReactNode } from "react";
import type { Game } from "../shared/catalog.ts";
import { BUDGET, isRule, LIMIT, ROUND_MOST, type Rule } from "../shared/earn.ts";
import { GOAL, type HookRule, isHook } from "../shared/hook.ts";
import { HOOK_FEE, percent } from "../shared/token.ts";
import { count } from "./arcade.tsx";

const n = (v: number) => v.toLocaleString("en-US");
export interface ExtrasForm {
  earn: boolean; coin: boolean; task: boolean; coinPays: string; taskPays: string;
  hook: boolean; power: boolean; world: boolean; goal: boolean; goalEvery: string; crowd: boolean;
}
/** The boxes as they start. A remix starts with what the original has. */
export const extrasFor = (g?: Pick<Game, "earn" | "hook" | "pool">, earn = false, hook = false): ExtrasForm => ({
  earn: earn || hook || !!g?.earn, coin: g?.earn ? g.earn.coin > 0 : true, task: !!g?.earn?.task, coinPays: String(g?.earn?.coin || LIMIT.coin.usual), taskPays: String(g?.earn?.task || LIMIT.task.usual),
  hook: hook || !!g?.pool || !!g?.hook, power: g?.hook ? !!(g.hook.power || g.hook.look) : true, world: g?.hook ? !!g.hook.world : true, goal: !!g?.hook?.goal, goalEvery: String(g?.hook?.goal || GOAL.usual), crowd: !!g?.hook?.crowd,
});
/** What goes into the order, or what the visitor still has to do. */
export function extrasOrder(e: ExtrasForm): { earn?: Rule; hook?: HookRule; problem?: string } {
  if (!e.earn) return {};
  const earn = { coin: e.coin ? Number(e.coinPays || NaN) : 0, task: e.task ? Number(e.taskPays || NaN) : 0 };
  if (!e.coin && !e.task) return { problem: "Choose how players earn: coins, tasks or both." };
  if (!isRule(earn) || (e.coin && !earn.coin) || (e.task && !earn.task)) return { problem: `Use whole numbers: 1 to ${LIMIT.coin.most} for a coin, and 1 to ${LIMIT.task.most} for a task.` };
  if (!e.hook) return { earn };
  if (!e.power && !e.world && !e.goal && !e.crowd) return { problem: "Choose what a swap does in your game." };
  const hook: HookRule = { ...(e.power ? { power: true } : {}), ...(e.world ? { world: true } : {}), ...(e.goal ? { goal: Number(e.goalEvery || NaN) } : {}), ...(e.crowd ? { crowd: true } : {}) };
  return isHook(hook) ? { earn, hook } : { problem: `Use a whole number of swaps for a bonus level: ${GOAL.least} to ${n(GOAL.most)}.` };
}

function Choice({ on, turn, name, children, more }: { on: boolean; turn: () => void; name: string; children: ReactNode; more?: ReactNode }) {
  return <div data-on={on || undefined}><label className="earn-on"><input type="checkbox" checked={on} onChange={turn} /><b>{name}</b><span>{children}</span></label>{more}</div>;
}

/** `only`: the page makes games without a hook ("earn"), or only games with one ("hook"). A remix can have both. */
export function Extras({ value: e, set, only }: { value: ExtrasForm; set: (e: ExtrasForm) => void; only?: "earn" | "hook" }) {
  const pays = { coin: Number(e.coinPays), task: Number(e.taskPays) };
  const lasts = (["coin", "task"] as const).filter((k) => e[k] && pays[k] > 0).map((k) => count(Math.floor(BUDGET / pays[k]), k)).join(" or ");
  const number = (key: "coinPays" | "taskPays" | "goalEvery", on: boolean, least: number, most: number, before: string, after: string) => (
    <label className="earn-pays">{before}<input type="number" inputMode="numeric" min={least} max={most} value={e[key]} disabled={!on} onChange={(x) => set({ ...e, [key]: x.target.value })} />{after}</label>
  );
  return (
    <>
      <fieldset className="earn" data-on={e.earn || undefined}>
        <legend className="sr">Play to earn</legend>
        <label className="earn-on"><input type="checkbox" checked={e.earn} disabled={only === "hook"} onChange={() => set({ ...e, earn: !e.earn, hook: !e.earn && e.hook })} /><b>Make your game PLAY TO EARN</b><span>Players earn $DOITFORIMD while they play. The pot pays, with up to {n(BUDGET)} for your game.</span></label>
        {e.earn && <>
          <div className="earn-styles">
            <Choice on={e.coin} turn={() => set({ ...e, coin: !e.coin })} name="Collect coins" more={number("coinPays", e.coin, 1, LIMIT.coin.most, "1 coin =", "$DOITFORIMD")}>Coins lie around in the game, and players grab them on the way.</Choice>
            <Choice on={e.task} turn={() => set({ ...e, task: !e.task })} name="Complete tasks" more={number("taskPays", e.task, 1, LIMIT.task.most, "1 task =", "$DOITFORIMD")}>Players finish a level, a delivery or another goal.</Choice>
          </div>
          <p className="hint">{lasts && `Your ${n(BUDGET)} $DOITFORIMD pay for ${lasts}. `}One round pays up to {n(ROUND_MOST)}.</p>
        </>}
      </fieldset>
      {only !== "earn" && <fieldset className="earn hook" data-on={e.hook || undefined}>
        <legend className="sr">v4 hook</legend>
        <label className="earn-on"><input type="checkbox" checked={e.hook} disabled={only === "hook"} onChange={() => set({ ...e, hook: !e.hook, earn: e.earn || !e.hook })} /><b>Add a V4 HOOK to your game</b><span>Your game gets its own $DOITFORIMD pool on Ethereum, and a spot where players swap. {percent(HOOK_FEE.pot)} of each swap goes into your game's prize pot.</span></label>
        {e.hook && <>
          <h3>What does a swap do in your game?</h3>
          <div className="earn-styles">
            <Choice on={e.power} turn={() => set({ ...e, power: !e.power })} name="Golden power">Whoever swaps turns golden for a day and gets a boost, such as more speed or one more life.</Choice>
            <Choice on={e.world} turn={() => set({ ...e, world: !e.world })} name="Living world">A buy brings sunshine, a sell brings a storm, and everybody sees it.</Choice>
            <Choice on={e.goal} turn={() => set({ ...e, goal: !e.goal })} name="Team goal" more={number("goalEvery", e.goal, GOAL.least, GOAL.most, "Every", "swaps")}>All swaps fill one bar. A full bar opens a bonus level for everybody.</Choice>
            <Choice on={e.crowd} turn={() => set({ ...e, crowd: !e.crowd })} name="Swappers in the game">The last ten swappers walk through your game with their short address.</Choice>
          </div>
          <p className="hint">Nobody pays to win: a free swap does the same as a swap with own coins, and the prizes are for playing. {percent(HOOK_FEE.donation)} of each swap lets other people play for free.</p>
        </>}
      </fieldset>}
    </>
  );
}
