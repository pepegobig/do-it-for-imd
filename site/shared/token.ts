// DOITFORIMD and its Uniswap v4 pool on Ethereum. IMD's factory opened the pool. A trade costs 1.25%: 1% of the trade is for
// the wallet that paid for the launch (DONATE), so every swap pays for players, and 0.25% is for IMD's network. Nobody can take the pool's liquidity out.
export const IMDUSD = "0x61aAF8a992A3143e2B0C9cB0030b9fE702854a25"; // https://imdusd.com/docs
export const BUY_IMDUSD = "https://imdusd.com/terminal/";
export const TOKEN = "0xEC227a0B2846f0B4944827F1F86d27eAbF7B5176"; // IMD launch 3868, 2026-12-24
/** Its Uniswap v4 pool, and the contract that holds all v4 pools. */
export const POOL_ID = "0x76783f5a550426fc1b3455299a415eb2c0b6b559b81f24c9817f0ca60bcbc39b", POOL_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
/** The token's page on IMD's own explorer: price chart, trades, and a buy box (the owner, 2026-12-25). */
export const CHART = `https://explorer.imd.fun/token/${TOKEN.toLowerCase()}`;

export const LAUNCH = 3868;
/** IMD's ProjectFactory. It holds the pool's position and its fees until somebody calls claimFees(LAUNCH). */
export const LAUNCH_FACTORY = "0xff03410d0fe5fa8f7f59f743de35e333d9857120";

// https://docs.uniswap.org/contracts/v4/deployments (Ethereum, read 2026-12-24)
export const ROUTER = "0x66a9893cc07d91d95644aedd05d03f95e1dba8af";
export const QUOTER = "0x99bd42B2B22e531f283b7F8a86dFf631EB16A9D1";

export interface PoolKey { currency0: `0x${string}`; currency1: `0x${string}`; fee: number; tickSpacing: number; hooks: `0x${string}` }
/** The pool of a token that IMD launched against imdUSD (GET /launches/:id, seeded.pools). */
export function poolOf(token: string): PoolKey {
  const [currency0, currency1] = [token, IMDUSD].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)) as [`0x${string}`, `0x${string}`];
  return { currency0, currency1, fee: 12_500, tickSpacing: 60, hooks: "0x784ff9a3ac5d88a30bfff6f7f2a270161fbe6000" };
}

/** The arcade's one hook contract (../../hook/src/ArcadeHook.sol), on Ethereum since 2026-12-25 and audited before that. Each game has a pool of its own
 *  there, and the pool's tick spacing is the game's number. The hook makes each swap in the pool above. */
export const HOOK: `0x${string}` | null = "0xc339a529af7a65c2e4d703692d58b1899d3fa888";
export const HOOK_AUDIT = "https://api.imd.fun/jobs/d74520ed-b5a7-4a1b-bc02-270a509a558f/report.md"; // no critical, high or medium finding
export const HOOK_GAMES: Record<string, number> = { "pepes-armed": 1 };
/** The pool of a game, or null when it cannot swap yet. */
export const gamePool = (game: string): PoolKey | null => (HOOK && HOOK_GAMES[game] ? { ...poolOf(TOKEN), fee: 0, tickSpacing: HOOK_GAMES[game]!, hooks: HOOK } : null);

/** If visitors can order a game with a pool of its own in that contract. Not yet: the order text for it (../worker/orders.ts) is still the old
 *  one for a test network, and the owner wants no test network any more (2026-12-25). */
export const HOOKS_OPEN = false;
/** What a game with a v4 hook takes of each swap, in hundredths of a percent (the owner, 2026-12-25): for the prize pot of the game, and for the
 *  donations. The orders and the page both use it. */
export const HOOK_FEE = { pot: 75, donation: 25 };
export const percent = (n: number) => `${n / 100}%`;
