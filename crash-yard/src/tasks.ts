// The round: twenty tasks from the level, one at a time, each against the clock. The rules and four of the five levels come from the first Ragdoll
// game (MIT, "Flopyard contributors"). New are the sled, the somersault, the gas tank and the fifth level.
import type { Cause, Dummy, Flight, Mode, Tool } from "./dummy.ts"; import type { LightId, PlaceId } from "./places.ts"; import old from "./levels.json" with { type: "json" };
export type TaskType = "knock" | "pop" | "launch" | "drop" | "throw" | "longshot" | "blast" | "bowl" | "ring" | "pad" | "crush" | "sled" | "flip" | "tank";
export interface Task { type: TaskType; count: number; seconds: number; meters?: number; tool?: string }
export interface Level { id: string; name: string; about: string; map: PlaceId; light: LightId; dummies: number; strikes: number; phases: { from: number; mode: Mode }[]; start: [number, number]; spawns: [number, number][]; ring: { x: number; z: number; radius: number } | null; pads: { x: number; z: number; power: number }[]; crusher: { x: number; z: number; speed: number } | null; crates: { x: number; z: number; size: number; stack: number }[]; tasks: Task[] }
const t = (type: TaskType, count: number, seconds: number, more: Partial<Task> = {}): Task => ({ type, count, seconds, ...more });
const night: Level = { id: "night-shift", name: "Night shift", about: "The lab toys come out after dark: air cannon, rockets, gas tanks and the crash sled.", map: "arena", light: "night", dummies: 8, strikes: 3, phases: [{ from: 1, mode: "passive" }, { from: 6, mode: "brawl" }, { from: 14, mode: "hostile" }], start: [0, 14], spawns: [[-10, 6], [10, 6], [-6, -4], [6, -6], [-13, -2], [14, 2], [0, 6], [-3, -17], [5, -17]], ring: { x: -11, z: 9, radius: 2.2 }, pads: [{ x: 9, z: 9, power: 12 }, { x: -15, z: -9, power: 13 }], crusher: { x: 0, z: -4, speed: 2.2 }, crates: [{ x: 5, z: 12, size: 0.8, stack: 3 }, { x: -5, z: 12, size: 0.8, stack: 2 }, { x: 14, z: -4, size: 0.9, stack: 3 }, { x: -13.6, z: 3, size: 0.7, stack: 3 }],
  tasks: [t("knock", 3, 45, { tool: "air" }), t("sled", 1, 50), t("knock", 2, 45, { tool: "rocket" }), t("flip", 1, 45), t("tank", 1, 45), t("launch", 1, 40, { meters: 4 }), t("pop", 3, 40, { tool: "shotgun" }), t("sled", 1, 40), t("throw", 1, 32, { meters: 10 }), t("bowl", 1, 32), t("pad", 2, 40), t("blast", 3, 42), t("flip", 1, 38), t("knock", 4, 34, { tool: "air" }), t("longshot", 2, 34, { meters: 14 }), t("crush", 2, 38), t("tank", 2, 48), t("sled", 2, 52), t("pop", 5, 36, { tool: "hammer" }), t("knock", 6, 34, { tool: "any" })] };
export const LEVELS: Level[] = [...(old as unknown as Level[]), night];

const NAME: Record<string, string> = { hammer: "the sledgehammer", pistol: "the pistol", shotgun: "the shotgun", charge: "a charge", grab: "something you fling", air: "the air cannon", rocket: "a rocket" };
const some = (n: number, one: string, many: string): string => (n === 1 ? one : `${n} ${many}`);
export function describe(k: Task): string {
  const n = k.count, who = some(n, "a dummy", "dummies"), tool = k.tool && k.tool !== "any" ? ` with ${NAME[k.tool]}` : "", m = `${k.meters}\u00a0m`;
  switch (k.type) { case "knock": return `Knock down ${who}${tool}`; case "pop": return `Pop off ${some(n, "a limb", "limbs")}${tool}`; case "launch": return `Launch ${who} ${m} up${n > 1 ? " each" : ""}`; case "drop": return `Drop ${who} from ${m} up`; case "throw": return `Fling ${who} ${m} across the yard`; case "longshot": return `Hit ${who} with the pistol from ${m} away`; case "blast": return `Catch ${n} dummies in one blast`; case "bowl": return `Bowl over ${who} with a throw`; case "ring": return `Put ${who} in the blue ring`; case "pad": return `Bounce ${who} on a spring pad`; case "crush": return `Feed ${who} to the rotor`; case "sled": return `Send ${who} down the sled track`; case "flip": return `Make ${who} turn a full somersault in the air`; case "tank": return `Knock ${who} over with a gas tank`; }
}
/** How to do it, with the key or the touch button. On touch the tool number is something to tap. */
export function hint(k: Task, touch = false): string {
  const fling = touch ? "tap Fling" : "press F", boom = touch ? "tap Detonate" : "press G", use: Record<string, string> = { any: "Any tool counts. Hit hard, legs go first.", hammer: "Tool 2. Get close and swing.", pistol: "Tool 3. Aim for the legs or hit twice.", shotgun: "Tool 4. Get close before you fire.", charge: `Tool 5. Throw one, then ${boom}.`, grab: `Tool 1. Hold something, then ${fling}.`, air: "Tool 6. Aim at a group and fire.", rocket: "Tool 7. Stick one on and stand back." };
  const text = ((): string => { switch (k.type) { case "knock": return use[k.tool ?? "any"]!; case "pop": return !k.tool || k.tool === "any" ? "One spot needs a few hits. Tool 4 is quickest up close." : use[k.tool]!.replace(" or hit twice", ""); case "launch": return `Tool 1. Hold one, look up and ${fling}.`; case "drop": return "Tool 1. Hold one, look up to lift it and let go."; case "throw": return `Tool 1. Hold one, aim a little up and ${fling}.`; case "longshot": return "Tool 3. The number under the crosshair is your distance."; case "blast": return `Tool 5. Throw charges at several, then ${boom}.`; case "bowl": return `Tool 1. Hold a dummy or crate, aim at another and ${fling}.`; case "ring": return "Tool 1. Hold one, carry it to the ring and let go."; case "pad": return "Tool 1. Let one go over a pad with an arrow."; case "crush": return `Tool 1. Hold one, face the spinning beams and ${fling}.`; case "sled": return "Tool 1. Lay one on the sled by the west wall and step back."; case "flip": return "Tool 7 on the chest, or a hard fling upwards."; case "tank": return "Tool 3. Shoot a gas tank next to them. Tool 1 can carry it there."; } })();
  return touch ? text.replace(/^Tool (\d)\b/, "Tap $1") : text;
}
export const MOOD: Record<Mode, string> = { passive: "The dummies are calm", brawl: "The dummies start fighting each other", hostile: "The dummies turn on you" };
export const TOOLS: Tool[] = ["grab", "hammer", "pistol", "shotgun", "charge", "air", "rocket", "spawn"];
export interface Hooks { step(): void; done(points: number): void; missed(): void; end(won: boolean): void }
export class TaskBook {
  index = 0; done = 0; missed = 0; score = 0; streak = 0; best = 0; progress = 0; left: number; gap = 0; over = false;
  /** done or missed while the result of the last task is on screen. */
  result: "done" | "missed" | null = null; readonly strikes: number; private tasks: Task[]; private hooks: Hooks; private seen = new Set<unknown>();
  constructor(tasks: Task[], strikes: number, hooks: Hooks) { this.tasks = tasks; this.strikes = strikes; this.hooks = hooks; this.left = tasks[0]!.seconds; }
  get task(): Task { return this.tasks[Math.min(this.index, this.tasks.length - 1)]!; } get total(): number { return this.tasks.length; }
  /** The clock runs in real time, so slow motion helps the aim but not the time. */
  tick(dt: number): void {
    if (this.over) return; if (this.result) { this.gap -= dt; if (this.gap > 0) return; this.result = null; this.index++; if (this.index >= this.tasks.length) { this.finish(true); return; } this.left = this.task.seconds; this.progress = 0; this.seen.clear(); return; }
    this.left = Math.max(0, this.left - dt); if (this.left > 0) return; this.missed++; this.streak = 0; this.result = "missed"; this.gap = 2; this.hooks.missed(); if (this.missed >= this.strikes) this.finish(false);
  }
  finish(won: boolean): void { if (this.over) return; this.over = true; this.hooks.end(won); }
  bonus(n: number): void { if (!this.over) this.score += n; }
  private active(type: TaskType): boolean { return !this.over && !this.result && this.task.type === type; }
  /** Count something once for each dummy or limb, so the same one never pays twice in a task. */
  private count(key: unknown): void { if (this.seen.has(key)) return; this.seen.add(key); this.set(this.progress + 1); }
  private set(n: number): void { if (n <= this.progress) return; this.progress = Math.min(n, this.task.count); if (this.progress < this.task.count) { this.hooks.step(); return; } const points = Math.round((100 + 100 * (this.left / this.task.seconds)) * (1 + Math.min(this.streak, 10) * 0.1)); this.done++; this.streak++; this.best = Math.max(this.best, this.streak); this.score += points; this.result = "done"; this.gap = 2; this.hooks.done(points); }
  private tool(c: Cause): boolean { const k = this.task.tool ?? "any"; return c.player && (k === "any" || k === c.by); }
  downed(d: Dummy, c: Cause): void { if (this.active("knock") && this.tool(c)) this.count(d); if (this.active("bowl") && c.player && c.throwId) this.count(d); if (this.active("tank") && c.player && c.by === "tank") this.count(d); }
  popped(d: Dummy, part: number, c: Cause): void { if (this.active("pop") && this.tool(c)) this.count(`${d.chest.key}:${part}`); }
  flight(d: Dummy, f: Flight): void { const m = this.task.meters ?? 0; if (this.active("launch") && f.rise >= m) this.count(d); if (this.active("drop") && f.landed && f.drop >= m) this.count(d); if (this.active("throw") && f.landed && f.dist >= m) this.count(d); if (this.active("flip") && f.flips >= 1) this.count(d); }
  shot(d: Dummy, dist: number): void { if (this.active("longshot") && dist >= (this.task.meters ?? 0)) this.count(d); }
  /** One press of the detonator, however many charges went off. */
  blast(n: number): void { if (this.active("blast")) this.set(n); }
  tank(d: Dummy): void { if (this.active("tank")) this.count(d); }
  ring(d: Dummy): void { if (this.active("ring")) this.count(d); } pad(d: Dummy): void { if (this.active("pad")) this.count(d); } crush(d: Dummy): void { if (this.active("crush")) this.count(d); } sled(d: Dummy): void { if (this.active("sled")) this.count(d); }
}
