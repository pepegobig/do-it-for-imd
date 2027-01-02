// Every game on the site, in the order in which Next game goes through them. All of them play in the site's own frame.
import { FOUND } from "./found.ts";
import { CODE } from "./code.ts";
import { BUILT } from "./dates.ts";
import { OWN_RULES, ruleText } from "./earn.ts";
import type { HookRule, Swaps } from "./hook.ts";
import { PLAYS, type PlayRule } from "./hookplay.ts";
import type { Made, Season, State } from "./types.ts";

export interface Game {
  id: string;
  // ours:     the owner's games, on a host of their own (../worker/own.ts).
  // guest:    MIT-licensed swarm games by other builders, pinned copies on the games host.
  // live:     other builders' live pages, passed on by the games host (../play/worker.js, LIVE), with credit.
  // official: a site that allows frames, shown from its own address.
  // made:     games that visitors ordered here, on a host of their own. They join by themselves when they are finished.
  kind: "ours" | "guest" | "live" | "official" | "made";
  name: string;
  line: string; // what you do, in one sentence
  controls: string;
  money: string;
  art?: string; // without a picture, the list shows the name in big letters
  by?: string; // who made it, when it is not the usual builder of its kind
  closed?: true; // ours, but its code is not a base that the swarm can remix
  source: string; // the code, or for live and official games the builder's own page
  code?: string; // live and official: the public code that a remix starts from (code.ts)
  away?: true; // its builder refuses frames, so it opens on its own page
  pays?: true; // live: takes payments, so it has the arcade's wallet and an address of its own
  added?: string; // YYYY-MM-DD, when the swarm first published it. Unknown for a few
  job?: string; // made: the IMD order that built it
  hook?: HookRule; // made: what a swap does in it
  play?: PlayRule; // made: the game is only a v4 hook (hookplay.ts), and the arcade runs its rules
  pool?: number; // its number in the arcade's hook (../../hook), when its pool is open
  swaps?: Swaps;
  earn?: Made["earn"]; // made, and the owner's own: play to earn
  levels?: Made["levels"]; // made: players can order new levels for it
  more?: number; // how many they added
}
/** Games that anybody can add something to today, by name. */
export interface Add {
  id: string;
  button: string; // the player's button
  title: string;
  what: string;
  price: string;
  action: string;
  to: "levels" | "game"; // the order page, or the game itself
  free?: FreeKind; // donations can pay for this one
  ask?: string; // what the visitor types for it
}
/** What the donations can pay for in other builders' projects: a wish on the tree, a wish for changeme. */
export type FreeKind = "wish" | "change";
const PRICE_TEXT = "Free while the donations last, or 0.5 IMD from your wallet";
export const ADDS: Add[] = [
  { id: "changeme", button: "Change it", title: "Change this website", what: "Make a wish, and the swarm changes the site for everybody.", price: "From 0.1 IMD on Ethereum", action: "Make a wish", to: "game", free: "change", ask: "make the title rainbow" },
  { id: "feed-squeek", button: "Levels and remix", title: "Make a new level", what: "Describe a room and choose the weapon. The swarm builds the level.", price: PRICE_TEXT, action: "Make a level", to: "levels" },
  { id: "christmas-tree", button: "Add a wish", title: "Hang an ornament", what: "Your wish becomes an ornament on the tree that everybody shares.", price: "From 0.001 ETH. No refunds.", action: "Hang a wish", to: "game", free: "wish", ask: "I wish for snow in Bangkok" },
  { id: "swarm-derby", button: "Levels and remix", title: "Add a ballpark", what: "Win tomorrow's ballpark: you name the creature at bat and the stadium. The swarm draws both.", price: "A daily auction in the game, from 2 IMD on Robinhood Chain. Press Auction there.", action: "Bid in the game", to: "game" },
];
/** What people can add to today. The tree closes with the season. */
export const openAdds = (season: Season | null | undefined, now: number) => ADDS.filter((a) => a.id !== "christmas-tree" || (!!season?.tree.open && season.tree.closesAt > now));
/** What people can add to this game: its own entry above, or a level when the levels of a visitor's game are files. */
export const addTo = (game: Game, season: Season | null | undefined, now: number): Add | undefined => openAdds(season, now).find((a) => a.id === game.id)
  ?? (game.levels ? { id: game.id, button: "Levels and remix", title: "Make a new level", what: `Describe a level for ${game.name}. The swarm builds it, and then everybody can play it in the game.${game.more ? ` Players added ${game.more} so far.` : ""}`, price: PRICE_TEXT, action: "Make a level", to: "levels" } : undefined);
/** The owner's choice of 2026-12-24: donations go to the wallet that already pays for the site's swarm orders. */
export const DONATE = "0xc3F59E5dD9e8D8a74631c0ea68E38fD49FF1b04b";
export const SWARM = "https://imd.fun/";
export const PLAY_HOST = "https://do-it-for-imd-play.swarmderby.workers.dev";
/** The same Worker again for the games with a wallet, so that no other game shares their address. */
export const PAY_HOST = "https://do-it-for-imd-pay.swarmderby.workers.dev";
/** Swarm Derby has a host of its own, because it keeps a player's quick-swing key in the browser. */
export const ownHost = (game: string) => `https://do-it-for-imd-${game === "swarm-derby" ? "derby" : "games"}.swarmderby.workers.dev`;
export const MADE_HOST = "https://do-it-for-imd-made.swarmderby.workers.dev";
/** Visitor games that must not be in the arcade: put the order's id here and deploy. */
export const HIDDEN: string[] = [];
/** Orders from before the Worker kept a list of them. The donations paid for one of them (EARLY_FREE). */
export const EARLY = ["d7037359-8ff8-48fe-b593-5da8637c4c42", "6b4f364f-8035-41b1-9d4c-3f643b3503c3"], EARLY_FREE = 1;
const launch = (name: string) => `https://github.com/identity-md-launches/${name}`;
const live = (id: string, name: string, line: string, source: string, controls = "Follow the keys shown in the game."): Game =>
  ({ id, kind: "live", name, line, controls, money: "Free to play.", art: `/art/${id}.webp`, source });
const paid = (id: string, name: string, line: string, source: string, money: string): Game => ({ ...live(id, name, line, source, "Connect your wallet in the page to take part."), money, pays: true });
const guest = (id: string, name: string, line: string, controls: string, repo: string): Game =>
  ({ id, kind: "guest", name, line, controls, money: "Free to play. No wallet needed.", art: `/art/${id}.webp`, source: launch(repo) });

const FIXED: Game[] = [
  paid("christmas-tree", "IMD Christmas Tree", "Hang an ornament with a wish on a tree that everyone shares.", "https://christmastree.imd.site/", "An ornament costs 0.001 ETH or more. No refunds."),
  {
    id: "feed-squeek", kind: "ours", name: "Feed Squeek", line: "Shoot the snacks before they pair up and multiply.",
    controls: "Move the mouse to aim the scope. Click or press Space to fire.", money: "Free to play. No wallet needed.",
    art: "/art/squeek-holiday.webp", source: "https://github.com/pepegobig/feed-squeek",
  },
  {
    id: "tiny-tow-truck", kind: "made", name: "Tiny Tow Truck", line: "Pull stuck cars out of a flooded town before the truck floods.",
    controls: "Arrow keys or WASD drive. Space throws the hook.", money: "Free to play. No wallet needed.", art: "/art/tiny-tow-truck.webp",
    source: "https://github.com/identity-md-launches/launch-3867-do-imd-game-order", job: "d7037359-8ff8-48fe-b593-5da8637c4c42",
  },
  live("apex-run", "Apex Run", "Race three rivals through Copper Canyon in 3D.", "https://apex-run-chase-the-next-corner.sites.imd.fun/", "Arrow keys steer. Space boosts."),
  guest("burrow-raid", "Burrow Raid", "Team up in 3D and bring down the Cable Gnawer.", "Pick a hero, then use the buttons and keys shown in the fight.", "launch-2937-burrow-raid"),
  {
    id: "swarm-derby", kind: "ours", name: "Swarm Derby", line: "One button, one swing. The longest homer of the day wins the pot.",
    controls: "Press Space or tap when the ball reaches the plate.",
    money: "Practice is free. A live swing costs 0.15 IMD, or 0.5 IMD for five, on Robinhood Chain.",
    art: "/art/derby-gus.webp", source: "https://github.com/pepegobig/swarm-derby-site",
  },
  live("among-squeeks", "Among Squeeks", "Find the traitor among the hamsters, alone or with friends.", "https://among-squeeks.imd.site/"),
  paid("swarmvent", "Swarmvent Calendar", "24 doors of Christmas art, made by the swarm from everybody's words.", "https://swarmvent.imd.site/", "Looking is free. All 24 doors have their words."),
  {
    id: "pepes-armed", kind: "ours", name: "Pepes Armed With AI", line: "Raid the fridge, climb the pizza tower and eat the slices that pay.",
    controls: "Arrow keys move and jump. Space strikes, aims and flies. C cashes out. Best on a computer.",
    money: "Free to play. A slice pays 50, 250 or 1,000 $DOITFORIMD from the pot, while it lasts. Nobody pays to win.", earn: OWN_RULES["pepes-armed"]!, pool: 1,
    art: "/art/pepes.webp", source: "https://github.com/pepegobig/pepes-armed-with-ai",
  },
  {
    id: "crash-yard", kind: "ours", name: "Ragdoll: Crash Yard", line: "You are the new engineer at the crash test center. Grab, blow up and launch dummies that stand, stumble and fly like real bodies.",
    controls: "W A S D and the mouse, 1 to 8 for the tools. Touch works too. Best on a computer.",
    money: "Free to play. A coin pays 10 $DOITFORIMD and a task 50 from the pot, while it lasts.", earn: OWN_RULES["crash-yard"]!, closed: true,
    by: "Made with GameBuilder and Claude. Its rules come from the Ragdoll game, which the IMD swarm built. Open source.",
    art: "/art/crash-yard.webp", source: "https://github.com/pepegobig/do-it-for-imd/tree/main/crash-yard",
  },
  {
    id: "storm-watch", kind: "ours", name: "Ghost Ships: Storm Watch", line: "Keep the lighthouse burning in a 3D storm, and burn the ghost ships with your beam.",
    controls: "Point, drag or use the arrow keys to turn the light. Space sounds the horn. Best on a computer or a newer phone.",
    money: "Free to play. A coin pays 10 $DOITFORIMD and a task 50 from the pot, while it lasts.", earn: OWN_RULES["storm-watch"]!, closed: true,
    by: "Made with GameBuilder and Claude. Its rules come from Ghost Ships, which the IMD swarm built. Open source.",
    art: "/art/storm-watch.webp", source: "https://github.com/pepegobig/do-it-for-imd/tree/main/storm-watch",
  },
  live("frog-blast", "Frog Blast", "Drop bombs in a garden maze and be the last frog standing.", "https://frog-blast-garden-bomb-arena.imd.site/"),
  guest("wheel-run", "Wheel Run", "Run for as long as you can through the deep burrow.", "Space or Up jumps, Down slides.", "launch-2956-build-publish-wheel-run"),
  live("squeek-penalty", "Squeek Penalty", "A quick penalty shootout between very competitive hamsters.", "https://squeek-penalty-tiny-paws-big-pre.imd.site/"),
  guest("squeek-run", "SqueekRun", "Dress up a hamster and run straight into trouble.", "Follow the keys shown in the game.", "launch-2780-project-goal-funny-chaotic"),
  live("seed-slash", "Seed Slash", "Slice the snacks and leave the bombs alone.", "https://seed-slash-a-little-forest-frenz.imd.site/", "Swipe or drag to slice."),
  guest("hamster-friendship", "Hamster Friendship", "A pixel adventure through the forest to find Alice.", "Follow the keys shown in the game.", "launch-2971-project-hamster-friendship"),
  live("tongue-rush", "Tongue Rush", "Snap up bugs from a moonlit lily pad.", "https://tongue-rush-snap-bugs-from-a-moo.sites.imd.fun/", "Aim with the mouse. Click or press Space to snap."),
  guest("maze-sprint", "Squeek Maze Sprint", "Clear the maze in 60 seconds.", "WASD or arrow keys move.", "launch-2959-build-ship-squeek-maze"),
  {
    id: "imd-picks", kind: "official", name: "IMD Picks", line: "Pick a sports event and read what the swarm expects.",
    controls: "Choose a sport, then an event.", money: "A report on 1 to 4 events costs 1 IMD. The scores and odds are free to read.",
    art: "/art/imd-picks.webp", source: "https://imdpicks.com/",
  },
  {
    id: "pepe-run", kind: "official", name: "Pepe Run", line: "Jump the obstacles, duck under the birds and run for distance.",
    controls: "Space or the up arrow jumps. The down arrow ducks.", money: "Free play. Skins cost extra on the builder's page.",
    art: "/art/pepe-run.webp", source: "https://play.imdpicks.com/play/#en",
  },
  {
    id: "ember-world", kind: "official", away: true, name: "Ember World", line: "Walk through a 3D town where every IMD agent has a home.",
    controls: "Click a glowing place to see what it is.", money: "Free to visit. Its shop and its token are the builder's own.",
    art: "/art/ember-world.webp", source: "https://imdember.com/?lang=en",
  },
  {
    id: "ember-clash", kind: "official", away: true, name: "Ember Clash", line: "Fight an AI over the center of the arena. First to three rounds wins.",
    controls: "WASD moves, Q dashes, Space jumps. Right click aims, left click fires. The game's own texts are in Chinese.", money: "Free to play. No wallet needed.",
    art: "/art/ember-clash.webp", source: "https://imdember.com/?portal=ember-clash&lang=en",
  },
  guest("squeek-dj", "Squeek DJ", "Hit the notes as they fall in four lanes.", "D, F, J and K, or tap the pads.", "launch-3129-build-publish-squeek-dj"),
  guest("burrow-circuit", "Burrow Circuit", "Turn the tunnels and lead Squeek home.", "Click or tap a tunnel to turn it.", "launch-2910-build-publish-original-complete"),
  paid("changeme", "changeme", "One website that anybody can change with a wish.", "https://changeme.imd.site/", "A wish costs 0.1 IMD or more on Ethereum."),
  guest("seedkeeper", "Seedkeeper", "Plant the right seeds to wake a moonlit forest.", "Pick a seed, then pick a tile.", "launch-2823-build-complete-original-playable"),
  guest("squeekquest", "SqueekQuest", "Gather, craft and survive as a very small hamster.", "WASD or arrow keys move.", "launch-3041-build-squeekquest"),
  guest("wheel-rush", "Wheel Rush", "Catch the good stuff while the wheel spins.", "Follow the keys shown in the game.", "launch-2966-build-single-page-web-mini-game"),
  guest("squeekburrow", "SqueekBurrow", "Keep a whole colony alive, one choice at a time.", "Click or tap.", "launch-3045-build-ship-squeekburrow-original"),
  guest("wheelworks", "Wheelworks", "Route the spark from the wheel to the cheese grater.", "Pick a part, then pick a square.", "launch-2852-build-wheelworks-complete-playable"),
  guest("wheelhouse", "Wheelhouse", "Guess what the hamster does next and beat Pip the bot.", "Click or tap.", "launch-2984-website-contract-launch-you"),
  ...FOUND.map(([id, page, name, line, controls]) => live(id, name, line, page, controls)),
];
export const CATALOG: Game[] = FIXED.map((g) => ({ ...g, ...(BUILT[g.id] ? { added: BUILT[g.id]! } : {}), ...(CODE[g.id] ? { code: launch(CODE[g.id]!) } : {}) }));
/** The game in the featured spot: the first one under "All games", with a glow. The owner chooses it. A visitor's game has the id of its order. */
export const FEATURED = "8bb489b2-b3b8-47fb-8719-3a97d7a8a6de"; // Ghost Ships, 2026-12-27
export const GAME_IDS = CATALOG.map((g) => g.id);
export const findGame = (id: unknown) => CATALOG.find((g) => g.id === id);
/** The catalog with the visitor games behind the first four, newest first. */
export function withMade(made: Made[], pots: State["pots"] = {}): Game[] {
  const fresh = made.filter((m) => !CATALOG.some((g) => g.job === m.job)).map((m): Game => ({
    id: m.job, job: m.job, kind: "made", name: m.name, added: m.added, line: m.play ? `${PLAYS[m.play.kind].name}. ${PLAYS[m.play.kind].what}` : m.kind === "remix" ? `A player's remix${m.of ? ` of ${m.of}` : ""}, built by the IMD swarm.` : "A player's idea, built by the IMD swarm.",
    controls: m.play ? "Two buttons, or the left and right arrow keys." : "Follow the keys shown in the game.", money: m.play ? `Free to play, because the donations make the swaps. A win pays ${m.play.win} $DOITFORIMD, while the pot lasts.` : m.earn ? `Play to earn: ${ruleText(m.earn)}, while the pot lasts.${m.hook ? " You can swap in it with your own coins, and nobody pays to win." : ""}` : "Free to play. No wallet needed.", ...(m.play ? { play: m.play, earn: { coin: 0, task: m.play.win, says: `${m.play.win} $DOITFORIMD for a win` } } : m.earn ? { earn: m.earn } : {}), ...(m.hook ? { hook: m.hook } : {}), ...(m.levels ? { levels: m.levels, more: m.more ?? 0 } : {}),
    source: m.source ?? "https://github.com/identity-md-launches", ...(m.cover ? { art: `${MADE_HOST}/made/${m.job}/cover.webp` } : {}),
  }));
  const all = [...CATALOG.slice(0, 4), ...fresh, ...CATALOG.slice(4)];
  return all.map((g) => { const p = pots[g.id]; return g.earn && p ? { ...g, earn: { ...g.earn, given: p.given, budget: p.budget, ...(p.king ? { king: p.king } : {}) }, ...(p.pool ? { pool: p.pool } : {}), ...(p.swaps ? { swaps: p.swaps } : {}) } : g; });
}
/** Games with a trading pool of their own (the owner, 2026-12-25: they have a label like play to earn games). */
export const hooked = (g: Game) => !!(g.pool || g.hook || g.play);
/** Every game whose code we can read can be remixed (the owner, 2026-12-25). */
export const remixable = (g: Game) => !g.closed && (g.kind === "ours" || g.kind === "guest" || g.kind === "made" || !!g.code);
/** Games where earning makes no sense, so their picture has no "Remix, make play to earn" (the owner, 2026-12-25: leave out what does not fit). */
const NO_EARNING = [
  "christmas-tree", "swarmvent", "changeme", "imd-picks", // not games
  "swarm-derby", // it has a pot of its own, in IMD
  "lucky-club", "pepe-village", // pure luck
  "squeek-clicker", "squeek-tap", "hamster-tycoon", "spoke-sprint", // only tapping, which a script does best
  "squeek-tales", // a story to read
];
/** A game that does not pay yet, and that a remix can make play to earn. */
export const canEarn = (g: Game) => !g.earn && remixable(g) && !NO_EARNING.includes(g.id);
export const nextGame = (games: Game[], id: string) => games[(games.findIndex((g) => g.id === id) + 1) % games.length]!;
export const frameUrl = (g: Game) =>
  g.kind === "ours" ? `${ownHost(g.id)}/g/${g.id}/` : g.kind === "guest" ? `${PLAY_HOST}/${g.id}/`
    : g.kind === "live" ? `${g.pays ? PAY_HOST : PLAY_HOST}/live/${g.id}/` : g.kind === "made" ? `${MADE_HOST}/made/${g.job}/` : g.source;
