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

const STARTS: [string, string][] = [
  ["Night", "The same world at night: dark, with few warm lights. It starts calm and gets fast near the end."],
  ["Deep winter", "Snow, ice and cold blue light. Things come in fewer but bigger groups."],
  ["Rush", "A short level that is fast from the first second, with little time to rest."],
  ["The long way", "A long and calm level with a slow start and one hard part in the middle."],
  ["For experts", "The hardest level of the game so far. It must still be fair and possible to win."],
  ["Backwards", "The hard part comes first, and it gets easier when the player holds on."],
];

/** The fields of a level order for a visitor's game. The format is different in each game, so the player describes and the swarm fits it in. */
export function GameLevel({ of, game, orders }: { of: string; game: string; orders: ReturnType<typeof usePay> }) {
  const [idea, setIdea] = useState(""), [name, setName] = useState(""), { pay, free, step, error, setError } = orders;
  function order(how: typeof pay) {
    const text = idea.replace(/\s+/g, " ").trim(), title = name.trim();
    if (text.length < 10) return setError("Tell us what the level is like: where it plays, and what is new in it.");
    if (title && title.length < 3) return setError("The name of a level has 3 to 20 letters.");
    void how("level", title ? `${title} for ${game}` : `A level for ${game}`, { of, idea: text, name: title });
  }
  return (
    <>
      <label>Your level
        <textarea value={idea} onChange={(e) => { setIdea(e.target.value); setError(""); }} maxLength={600} rows={5} placeholder="Where does it play? What is new or harder than in the other levels?" />
      </label>
      <div className="chips starts"><p>No idea yet? Take one of these and change it.</p>{STARTS.map(([n, i]) => <button key={n} type="button" aria-pressed={i === idea} onClick={() => { setIdea(i); setError(""); }}>{n}</button>)}</div>
      <label><span>Name <small>(optional)</small></span><input value={name} onChange={(e) => { setName(e.target.value); setError(""); }} maxLength={20} /></label>
      <PayButtons step={step} error={error} label="Make it" onFree={() => order(free)} onPay={() => order(pay)} />
    </>
  );
}

export const LevelSteps = ({ game }: { game?: string }) => (
  <>
    <li><h3>Free, or from your own wallet</h3><p>The donations pay for your order as long as they last. If you pay yourself, {ORDER_PRICE} IMD goes straight to IMD on Ethereum. The first time, your wallet also asks for a small network fee.</p></li>
    <li><h3>The swarm builds it</h3><p>One agent makes the level and a second agent checks it.</p></li>
    {game ? <><li><h3>It goes into the game</h3><p>A finished level joins the levels of {game} by itself, for everybody. The rest of the game stays as it is.</p></li>
      <li><h3>Good to know</h3><p>A level can only do what the game can do. For new rules or a new look, remix the game. Your text and the level are public, and IMD does not refund a build that fails.</p></li></>
      : <li><h3>We add it to the game</h3><p>A person looks at each level first. Then everyone can play it. IMD does not refund a build that fails.</p></li>}
  </>
);
