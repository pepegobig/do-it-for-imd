// Pure helpers of the Worker: contract call encoding and decoding, and the rules of the game proxy.
import type { OwnGame } from "../shared/types.ts";

/** Where each game is hosted. own.ts serves these pages under /g/<game>/, because their own hosts refuse frames. */
export const UPSTREAM: Record<OwnGame, string> = {
  "feed-squeek": "https://feed-squeek.imd.site",
  "swarm-derby": "https://swarm-derby.sites.imd.fun",
  "pepes-armed": "https://pepes-armed.sites.imd.fun",
};
const isOwn = (v: unknown): v is OwnGame => typeof v === "string" && Object.hasOwn(UPSTREAM, v);

/** /g/<game>/<path> -> the upstream URL, or null when the path is not a game's. */
export function upstreamUrl(pathname: string, search = ""): string | null {
  const m = /^\/g\/([a-z-]+)(\/.*)$/.exec(pathname);
  if (!m || !isOwn(m[1])) return null;
  const path = m[2]!;
  if (path.includes("//") || path.includes("\\") || /%2e|%2f|%5c/i.test(path)) return null;
  return UPSTREAM[m[1]] + path + search;
}

const FRAMED_BY = "frame-ancestors 'self' https://do-it-for-imd.swarmderby.workers.dev http://localhost:* http://172.17.0.1:*";
/** The upstream policy with two changes: the arcade may frame the page, and the page may frame its own files (Pepes does). */
export function framePolicy(csp: string | null): string {
  const rest = (csp ?? "").split(";").map((d) => d.trim()).filter((d) => d && !/^frame-ancestors\b/i.test(d))
    .map((d) => (/^frame-src\b/i.test(d) && !d.includes("'self'") ? `${d} 'self'` : d));
  return [...rest, FRAMED_BY].join("; ");
}

/** The network of an address: an IPv4 address itself, or the first 64 bits of an IPv6 address, which one household shares. */
export function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::"), h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const all = tail === undefined ? h : [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return all.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":");
}

// ── contract calls ──
export const word = (n: number | bigint) => BigInt(n).toString(16).padStart(64, "0");
export const callData = (selector: string, ...args: (number | bigint)[]) => selector + args.map(word).join("");
export const words = (hex: string): bigint[] => {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  return Array.from({ length: Math.floor(h.length / 64) }, (_, i) => BigInt("0x" + h.slice(i * 64, i * 64 + 64)));
};
export const address = (w: bigint) => "0x" + w.toString(16).padStart(40, "0");
export const isZero = (w: bigint | undefined) => w === undefined || w === 0n;

/** An ABI array of words whose offset is in head slot `slot`. */
export function arrayAt(w: bigint[], slot: number): bigint[] {
  const at = Number(w[slot] ?? 0n) / 32;
  const n = Number(w[at] ?? 0n);
  return n > 0 && n <= 1000 ? w.slice(at + 1, at + 1 + n) : [];
}

/** Multicall3 aggregate3((address,bool,bytes)[]): no call may fail. */
export function multicall(calls: [to: string, data: string][]): string {
  const items = calls.map(([to, data]) => {
    const bytes = data.slice(2);
    return BigInt(to).toString(16).padStart(64, "0") + word(0) + word(96) + word(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
  });
  let at = calls.length * 32;
  const heads = items.map((i) => { const h = word(at); at += i.length / 2; return h; });
  return "0x82ad56cb" + word(32) + word(calls.length) + heads.join("") + items.join("");
}
/** The words of each answer of aggregate3, which returns (bool,bytes)[]. */
export function multicallAnswers(hex: string): bigint[][] {
  const w = words(hex), n = Number(w[1] ?? 0n);
  return Array.from({ length: Math.min(n, 100) }, (_, i) => {
    const item = 2 + Number(w[2 + i]) / 32, size = Number(w[item + 2] ?? 0n) / 32;
    return w[item] === 1n ? w.slice(item + 3, item + 3 + size) : [];
  });
}

/** 18-decimal units -> a decimal string with at most 4 decimals and no trailing zeros. */
export function imd(units: bigint): string {
  const s = (units / 10n ** 14n).toString().padStart(5, "0");
  return (s.slice(0, -4) + "." + s.slice(-4)).replace(/\.?0+$/, "");
}

export const dayOf = (ms: number) => Math.floor(ms / 86_400_000);
export const dateOfDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

// ── text that other people wrote ──
export const short = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, max) : "";
export const xHandle = (v: unknown) => (typeof v === "string" && /^@[A-Za-z0-9_]{1,15}$/.test(v) ? v : null);
