// The username of a wallet (the owner, 2026-12-29). It stands in place of the address on the leaderboard and on the crowns. People only type their address, so
// anybody can type the address of somebody else. The rules are in ../worker/names.ts: the first browser that plays with a new wallet may name it, and everybody
// else shows with a free signature that the wallet is theirs.
export const NAME_MOST = 20;
export const SIGN_MS = 10 * 60_000; // a signature is good for this time

/** What the wallet signs. It moves nothing and costs nothing. */
export const nameText = (address: string, name: string, at: number) =>
  `Do It For IMD\n\nThis is my wallet, and I choose its username. This costs nothing and moves nothing.\n\nUsername: ${name || "(none)"}\nWallet: ${address.toLowerCase()}\nTime: ${new Date(at).toISOString()}`;
/** name: null when the wallet has none. mine: this browser may change it without a signature. fresh: nobody has played with this wallet yet. */
export interface Named { name: string | null; mine: boolean; fresh?: true }
