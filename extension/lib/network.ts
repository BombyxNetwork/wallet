import { formatBomx, NodeRpc, HttpError, chainId, networkOf, toHex, type ExplorerTx } from "@bombyx/sdk";
import { timedOutputs, type TimedOutput } from "./outputs";

export type Network = { rpc: string; api: string; web: string };
export const defaults: Network = {
  rpc: "https://rpc.devnet.bombyx.network/",
  api: "https://explorer-api.devnet.bombyx.network",
  web: "https://explorer.devnet.bombyx.network",
};
export const publicNetwork = "bombyx-devnet-pouw";
const legacyExplorer = "https://explorer.devnet.bombyx.network";

export function endpoint(value: string) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname)))
  )
    throw Error("endpoint");
  return u.href;
}
const base = (value: string) => endpoint(value).replace(/\/$/, "");

export function normalize(stored: unknown): Network {
  if (!stored || typeof stored !== "object") return defaults;
  const v = stored as Record<string, unknown>;
  try {
    if (typeof v.rpc === "string" && typeof v.api === "string" && typeof v.web === "string")
      return { rpc: endpoint(v.rpc), api: base(v.api), web: base(v.web) };
    if (typeof v.rpc === "string" && typeof v.explorer === "string") {
      const rpc = endpoint(v.rpc);
      if (rpc === defaults.rpc && base(v.explorer) === legacyExplorer) return defaults;
      return { rpc, api: base(v.explorer), web: base(v.explorer) };
    }
  } catch {}
  return defaults;
}
export const isDefault = (n: Network) => n.rpc === defaults.rpc && n.api === defaults.api && n.web === defaults.web;
export function origins(n: Network) {
  return [...new Set([n.rpc, n.api, n.web].map((v) => new URL(v).protocol + "//" + new URL(v).hostname + "/*"))];
}

export function rpcClient(n: Network) {
  return new NodeRpc({
    url: endpoint(n.rpc),
    user: "",
    password: "",
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      }),
  });
}
export async function connect(n: Network) {
  const rpc = rpcClient(n);
  const info = await rpc.getInfo().catch((e) => {
    if (e instanceof HttpError && e.status === 429) throw e;
    throw Error("rpc");
  });
  if (n.rpc === defaults.rpc && info.network !== publicNetwork) throw Error("network");
  if (networkOf(info.network) !== "dev" || toHex(chainId(info.network)) !== info.chain_id) throw Error("network");
  return { rpc, network: info.network, height: info.height, miningHeight: info.mining_height };
}
export type Chain = Awaited<ReturnType<typeof connect>>;

export async function checkPayee(rpc: NodeRpc, id: string, asset: "bomx" | "token") {
  const account = await rpc.getAccount(id).catch(() => {
    throw Error("rpc");
  });
  if (account === null) return;
  if (account.executable) throw Error(asset === "bomx" ? "programPayee" : "tokenProgram");
  if (asset === "bomx") throw Error("contractPayee");
}

export async function api<T = any>(n: Network, path: string, query: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== ""));
  const r = await fetch(base(n.api) + path + (q.size ? "?" + q : ""), {
    redirect: "error",
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new HttpError(r.status, path, null);
  if (!(r.headers.get("content-type") || "").includes("json")) throw Error("indexer");
  return r.json();
}
export async function indexer(n: Network, network: string) {
  const stats = await api(n, "/api/stats");
  if (stats.network !== network) throw Error("network");
  return stats as { height: number; indexed_height: number; network: string };
}

export type Activity = { txid: string; delta_atoms: string; height: number; program?: string; timed: TimedOutput[] };
export function formatDelta(value: string) {
  if (typeof value !== "string" || !/^[-]?[0-9]{1,20}$/.test(value)) throw Error("history");
  const n = BigInt(value);
  return n < 0n ? "−" + formatBomx(-n) : formatBomx(n);
}
export async function history(n: Network, address: string, cursor = "", limit = 20) {
  const data = await api(n, "/api/transactions", { address, cursor, limit: String(limit) });
  if (!Array.isArray(data.transactions) || data.address !== address) throw Error("history");
  const transactions: Activity[] = data.transactions.map((row: ExplorerTx & { height: number; delta_atoms: string }) => {
    if (!/^[0-9a-f]{96}$/.test(row.txid) || !Number.isSafeInteger(row.height) || row.height < 0) throw Error("history");
    formatDelta(row.delta_atoms);
    return {
      txid: row.txid,
      height: row.height,
      delta_atoms: row.delta_atoms,
      program: row.contract?.program_id,
      timed: timedOutputs(row.outputs, address),
    };
  });
  return { transactions, next_cursor: data.next_cursor as string | null };
}
export const txLink = (n: Network, txid: string) => base(n.web) + "/tx/" + encodeURIComponent(txid);
export const addressLink = (n: Network, address: string) => base(n.web) + "/address/" + encodeURIComponent(address);
export const tokenLink = (n: Network, mint: string) => base(n.web) + "/token/" + encodeURIComponent(mint);
