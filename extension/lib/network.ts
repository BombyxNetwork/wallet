import {
  formatBomx,
  NodeRpc,
  chainId,
  networkOf,
  toHex,
  parseAddress,
  addressToText,
  parseDec,
  MAX_AMOUNT,
  encodeTx,
  encodeOutput,
  txid,
  SIG_LEN,
  type Tx,
  type Output,
  type Utxo,
} from "@bombyx/sdk";
import type { deriveSigner } from "@bombyx/sdk/signing";

export type Signer = ReturnType<typeof deriveSigner>;
export const defaults = {
  rpc: "https://rpc.devnet.bombyx.network/",
  explorer: "https://explorer.devnet.bombyx.network",
};
export type Network = typeof defaults;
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
export async function connect(n: Network) {
  const rpc = new NodeRpc({
    url: endpoint(n.rpc),
    user: "",
    password: "",
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      }),
  });
  const info = await rpc.getInfo();
  if (networkOf(info.network) !== "dev" || toHex(chainId(info.network)) !== info.chain_id) throw Error("network");
  return { rpc, network: info.network };
}
export function payment(s: Signer, coins: Utxo[], destination: string, atoms: string) {
  const to = parseAddress(destination, "dev");
  const amount = parseDec(atoms, "amount", MAX_AMOUNT);
  if (!amount || toHex(to) === s.owner) throw Error("amount");
  const tx: Tx = { kind: "transfer", inputs: [], outputs: [] };
  const spent: Output[] = [];
  const pay = (address: string, value: bigint): Output => ({ value: String(value), lock: { type: "pay", address } });
  let total = 0n;
  for (const coin of coins.toSorted((a, b) =>
    BigInt(a.amount) > BigInt(b.amount) ? -1 : BigInt(a.amount) < BigInt(b.amount) ? 1 : 0,
  )) {
    total += parseDec(coin.amount, "value", MAX_AMOUNT);
    spent.push(pay(s.owner, BigInt(coin.amount)));
    tx.inputs.push({ txid: coin.txid, index: coin.index, policy: s.policy, signature: "00".repeat(SIG_LEN) });
    if (total <= amount) continue;
    tx.outputs = [pay(toHex(to), amount), pay(s.owner, 1n)];
    const fee = 2n * BigInt(encodeTx(tx).length);
    if (total < amount + fee) continue;
    const change = total - amount - fee;
    tx.outputs.pop();
    if (change) tx.outputs.push(pay(s.owner, change));
    return {
      destination: addressToText("dev", to),
      fee,
      amount,
      prepared: { tx_hex: toHex(encodeTx(tx)), txid: txid(tx), spent_hex: spent.map((o) => toHex(encodeOutput(o))) },
      intent: { to: toHex(to), amount, maxFee: fee },
    };
  }
  throw Error("funds");
}
export type Payment = ReturnType<typeof payment>;
export type Activity = { txid: string; delta_atoms: string; height: number };
export function formatDelta(value: string) {
  if (typeof value !== "string" || !/^[-]?[0-9]{1,20}$/.test(value)) throw Error("history");
  const n = BigInt(value);
  return n < 0n ? "−" + formatBomx(-n) : formatBomx(n);
}
export async function history(n: Network, address: string, network: string, cursor = "") {
  const base = endpoint(n.explorer).replace(/\/$/, "");
  async function read(path: string) {
    const r = await fetch(base + path, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw Error("history");
    return r.json();
  }
  const stats = await read("/api/stats");
  if (stats.network !== network) throw Error("network");
  const query = new URLSearchParams({ limit: "15", ...(cursor ? { before: cursor } : {}) });
  const data = await read("/api/address/" + encodeURIComponent(address) + "?" + query);
  if (!Array.isArray(data.txs) || data.address !== address) throw Error("history");
  for (const row of data.txs) {
    if (!/^[0-9a-f]{96}$/.test(row.txid) || !Number.isSafeInteger(row.height) || row.height < 0) throw Error("history");
    formatDelta(row.delta_atoms);
  }
  const transactions: Activity[] = data.txs;
  const last = transactions.at(-1);
  return { transactions, next_cursor: last && last.height && transactions.length >= 15 ? String(last.height) : null };
}
