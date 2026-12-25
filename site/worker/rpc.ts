// JSON-RPC over free public servers. They limit how often Cloudflare's addresses may ask, so callers send as few
// requests as they can: one Multicall3 call for all current numbers of a chain.
import { multicall, multicallAnswers } from "./lib.ts";

export const ROBINHOOD_LOGS = "https://rpc.mainnet.chain.robinhood.com"; // the only one with log queries over 100 blocks
export const ROBINHOOD = ["https://robinhood.drpc.org", "https://robinhood-rpc.publicnode.com", ROBINHOOD_LOGS];
export const ETHEREUM = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://rpc.mevblocker.io/fast", "https://ethereum.public.blockpi.network/v1/rpc/public"];

export async function rpc<T>(servers: string[], method: string, params: unknown[]): Promise<T> {
  const failed: string[] = [];
  for (const url of servers) {
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8000),
      });
      const body = (await r.json()) as { result?: T; error?: { message?: string } };
      if (body.result !== undefined && body.result !== null) return body.result;
      failed.push(`${new URL(url).host}: ${body.error?.message ?? `HTTP ${r.status}`}`);
    } catch (e) { failed.push(`${new URL(url).host}: ${String(e)}`); }
  }
  throw new Error(`${method} ${failed.join(" | ")}`);
}

/** The answer of each server by itself: null when it does not have the thing, undefined when it did not answer. */
export const each = <T>(servers: string[], method: string, params: unknown[]): Promise<(T | null | undefined)[]> => Promise.all(servers.map(async (url) => {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8000) });
    const body = (await r.json()) as { result?: T | null; error?: unknown };
    return body.error || body.result === undefined ? undefined : body.result;
  } catch { return undefined; }
}));

/** Runs all calls in one eth_call through Multicall3 (the same address on every chain), so all answers are from one block. */
export async function readAll(servers: string[], calls: [to: string, data: string][]): Promise<bigint[][]> {
  return multicallAnswers(await rpc<string>(servers, "eth_call", [{ to: "0xcA11bde05977b3631167028862bE2a173976CA11", data: multicall(calls) }, "latest"]));
}
