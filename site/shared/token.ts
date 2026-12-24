// DOITFORIMD and its Uniswap v4 pool on Ethereum. IMD's factory opened the pool. A trade costs 1.25%: 1% of the trade is for
// the wallet that paid for the launch (DONATE), so every swap pays for players, and 0.25% is for IMD's network. Nobody can take the pool's liquidity out.
export const IMDUSD = "0x61aAF8a992A3143e2B0C9cB0030b9fE702854a25"; // https://imdusd.com/docs
export const BUY_IMDUSD = "https://imdusd.com/terminal/";
export const TOKEN = "0xEC227a0B2846f0B4944827F1F86d27eAbF7B5176"; // IMD launch 3868, 2026-12-24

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
