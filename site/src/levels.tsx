import { useState } from "react";
import { ORDER_PRICE } from "./games.ts";
import { PayButtons, type usePay } from "./order.tsx";

/** The fields of a Feed Squeek level order, on the Make page. */
export function LevelOrder({ orders }: { orders: ReturnType<typeof usePay> }) {
  const [theme, setTheme] = useState(""), [weapon, setWeapon] = useState(""), [snacks, setSnacks] = useState(18), [faster, setFaster] = useState(20);
  const { pay, free, step, error, setError } = orders;
  function order(how: typeof pay) {
    const t = theme.replace(/\s+/g, " ").trim();
    if (!t) return setError("Describe the room first, for example: a flooded arcade in 1994.");
    void how("level", t.slice(0, 60), { theme: t, weapon, snacks, faster });
  }
  return (
    <>
      <label>The room
        <textarea value={theme} onChange={(e) => (setTheme(e.target.value), setError(""))} maxLength={140} rows={3} placeholder="A flooded arcade in 1994" />
      </label>
      <label><span>The weapon <small>(optional)</small></span>
        <input value={weapon} onChange={(e) => setWeapon(e.target.value)} maxLength={100} placeholder="A nail gun with a laser sight" />
      </label>
      <label className="range"><span>Snacks at the start <output>{snacks}</output></span>
        <input type="range" min={8} max={40} value={snacks} onChange={(e) => setSnacks(+e.target.value)} />
      </label>
      <label className="range"><span>Faster than the original <output>{faster}%</output></span>
        <input type="range" min={0} max={100} step={5} value={faster} onChange={(e) => setFaster(+e.target.value)} />
      </label>
      <PayButtons step={step} error={error} label="Build it" onFree={() => order(free)} onPay={() => order(pay)} />
    </>
  );
}

export const LevelSteps = () => (
  <>
    <li><h3>Free, or from your own wallet</h3><p>The players' wallet pays for one order a day for each person. If you pay yourself, {ORDER_PRICE} IMD goes straight to IMD on Ethereum. The first time, your wallet also asks for a small network fee.</p></li>
    <li><h3>The swarm builds it</h3><p>One agent makes the level and a second agent checks it.</p></li>
    <li><h3>We add it to the game</h3><p>A person looks at each level first. Then everyone can play it. IMD does not refund a build that fails.</p></li>
  </>
);
