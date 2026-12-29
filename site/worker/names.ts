// The usernames of wallets (../shared/names.ts): who may choose one, and which names are free.
import { recoverMessageAddress } from "viem/utils";
import { NAME_MOST, type Named, nameText, SIGN_MS } from "../shared/names.ts";
import { goodName } from "./board.ts";

const FORGOTTEN_MS = 30 * 86_400_000;
/** player: the browser that may change the name. name: null until somebody chooses one. key: the name without capitals and spaces, so that no two look the same. */
export const setUpNames = (sql: SqlStorage) => sql.exec("CREATE TABLE IF NOT EXISTS wallets (address TEXT PRIMARY KEY, name TEXT, key TEXT UNIQUE, player TEXT, at INTEGER NOT NULL)");
const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
/** A username, or null when it does not fit. It must not look like an address. */
export const walletName = (v: unknown): string | null => { const name = goodName(v); return name && name.length <= NAME_MOST && !/^0x/i.test(name) && keyOf(name).length > 1 ? name : null; };

/** True when the owner of the wallet signed exactly this name in the last minutes. */
export async function signedBy(address: string, name: string, at: unknown, signature: unknown, now: number): Promise<boolean> {
  if (typeof at !== "number" || !(at > now - SIGN_MS && at < now + 120_000) || typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return false;
  return (await recoverMessageAddress({ message: nameText(address, name, at), signature: signature as `0x${string}` }).catch(() => "")).toLowerCase() === address.toLowerCase();
}

interface Row { name: string | null; player: string | null }
const rowOf = (sql: SqlStorage, address: string) => sql.exec<{ name: string | null; player: string | null }>("SELECT name, player FROM wallets WHERE address = ?", address.toLowerCase()).toArray()[0] as Row | undefined;
/** `earned`: this wallet has paid rounds from before anybody could name it, so its first browser is not known. */
export function nameOfWallet(sql: SqlStorage, address: string, player: string | null, earned: boolean): Named {
  const row = rowOf(sql, address);
  return { name: row?.name ? goodName(row.name) : null, mine: !!player && (row ? row.player === player : !earned), ...(!row && !earned ? { fresh: true as const } : {}) };
}
/** Notes the first browser of a new wallet, and gives the wallet this name. An empty name takes it away. "sign": the owner must sign first. */
export function nameWallet(sql: SqlStorage, address: string, name: string, player: string, earned: boolean, signed: boolean, now: number): Named | "sign" | "taken" {
  const was = nameOfWallet(sql, address, player, earned), id = address.toLowerCase();
  sql.exec("DELETE FROM wallets WHERE name IS NULL AND at < ?", now - FORGOTTEN_MS);
  if (!was.mine && !signed) return name === (was.name ?? "") ? was : "sign";
  if (name && sql.exec("SELECT 1 FROM wallets WHERE key = ? AND address <> ?", keyOf(name), id).toArray().length) return "taken";
  sql.exec("INSERT INTO wallets VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(address) DO UPDATE SET name = ?2, key = ?3, player = ?4, at = ?5", id, name || null, name ? keyOf(name) : null, player, now);
  return { name: name || null, mine: true };
}
/** All usernames, by address in small letters. A name that is not good any more, because the list of bad words grew, is left out. */
export const allNames = (sql: SqlStorage) => new Map(sql.exec<{ address: string; name: string }>("SELECT address, name FROM wallets WHERE name IS NOT NULL").toArray().flatMap((r) => (goodName(r.name) ? [[r.address, r.name] as const] : [])));
