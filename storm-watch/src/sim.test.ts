import assert from "node:assert/strict"; import { test } from "node:test"; import { LEVELS } from "./levels.ts"; import { type GameEvent, Sim } from "./sim.ts";

/** Plays a night. `skill` 1 always turns to the most urgent ship; lower skill looks later and less often. */
export function play(level: (typeof LEVELS)[number], skill: number) {
  const seen: Record<string, number> = {}, sim = new Sim(level, (e: GameEvent) => { seen[e.type] = (seen[e.type] ?? 0) + 1; }); let aim = 0, wait = 0, most = 0; const dt = 1 / 60;
  while (!sim.over && sim.time < 900) {
    if ((wait -= dt) <= 0) {
      wait = 0.12 + (1 - skill) * 0.9; const live = sim.ships.filter((s) => s.state === "sail"); most = Math.max(most, live.length);
      const urgent = live.sort((a, b) => a.r / a.speed - b.r / b.speed)[0], coin = sim.coins[0], boat = sim.boats.find((b) => b.state === "sea");
      if (urgent && (urgent.r < 0.55 || (!coin && !boat))) aim = urgent.a; else if (coin) aim = coin.a; else if (boat) aim = boat.a;
      if (live.some((s) => s.r < 0.12) && live.length > 1) sim.horn();
    }
    sim.step(dt, { aim, turn: 0 });
  }
  return { won: sim.phase === "won", seconds: Math.round(sim.time), coins: sim.coinsGot, tasks: sim.tasksDone, lamps: sim.lamps, score: sim.score, most, seen };
}
test("a good keeper wins every night, in two to five minutes, and earns within the round limit", () => {
  for (const l of LEVELS) { const r = play(l, 1); console.log(l.id, JSON.stringify({ ...r, seen: undefined })); assert.ok(r.won, l.id); assert.ok(r.seconds > 60 && r.seconds < 330, `${l.id} ${r.seconds}`); assert.ok(r.most <= 12); assert.ok(r.tasks <= l.waves.length + 3); }
});
test("a keeper who never turns the lamp loses", () => { for (const l of LEVELS) { const sim = new Sim(l, () => {}); while (!sim.over && sim.time < 900) sim.step(1 / 60, { aim: 79, turn: 0 }); assert.equal(sim.phase, "lost", l.id); } });
test("a slow keeper gets through the first night but not the last", () => { assert.ok(play(LEVELS[0], 0.35).won); assert.ok(!play(LEVELS[4], -0.6).won); });
