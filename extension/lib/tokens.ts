import { fromHex, toHex, utf8, le, readLe, pda, minBalance, parseAddress, type NodeRpc } from "@bombyx/sdk";
import { api, checkPayee, type Network } from "./network";
import type { CallRequest } from "./build";

export const HOLDING_LEN = 77;
const LEGACY_HOLDING_LEN = 73;
export const MINT_LEN = 42;
const hex32 = /^[0-9a-f]{64}$/;

export type Token = {
  mint: string;
  program: string;
  account: string;
  amount: bigint;
  decimals: number;
  name: string;
  symbol: string;
};

export function holdingId(program: string, mint: string, owner: string) {
  return pda(program, [utf8("acct"), fromHex(mint, 32), fromHex(owner, 32)]);
}
export function allowanceId(program: string, tokenAccount: string, spender: string) {
  return pda(program, [utf8("allow"), fromHex(tokenAccount, 32), fromHex(spender, 32)]);
}
export function parseHolding(dataHex: string) {
  const b = fromHex(dataHex);
  if ((b.length !== HOLDING_LEN && b.length !== LEGACY_HOLDING_LEN) || b[0] !== 0x41) throw Error("token");
  return { mint: toHex(b.subarray(1, 33)), holder: toHex(b.subarray(33, 65)), amount: readLe(b.subarray(65, 73)) };
}
export function parseMint(dataHex: string) {
  const b = fromHex(dataHex);
  if (b.length !== MINT_LEN || b[0] !== 0x4d || b[41]! > 18) throw Error("token");
  return { authority: toHex(b.subarray(1, 33)), supply: readLe(b.subarray(33, 41)), decimals: b[41]! };
}

export function formatUnits(amount: bigint, decimals: number) {
  const s = amount.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals),
    frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return (whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") || "0") + (frac ? "." + frac : "");
}
export function parseUnits(text: string, decimals: number) {
  const v = text.trim().replace(/,/g, "");
  const m = /^([0-9]+)(?:\.([0-9]*))?$/.exec(v) || /^()\.([0-9]+)$/.exec(v);
  if (!m || (m[2] ?? "").length > decimals) throw Error("amount");
  const n = BigInt((m[1] || "0") + (m[2] ?? "").padEnd(decimals, "0"));
  if (n <= 0n || n >= 1n << 64n) throw Error("amount");
  return n;
}

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/gu, "").slice(0, max) : "";

export async function verifyHolding(rpc: NodeRpc, program: string, owner: string, mint: string) {
  const account = holdingId(program, mint, owner);
  const [held, minted] = await Promise.all([rpc.getAccount(account), rpc.getAccount(mint)]);
  if (!minted || minted.owner !== program) throw Error("token");
  const { decimals } = parseMint(minted.data_hex);
  if (!held) return { account, amount: 0n, decimals, exists: false };
  if (held.owner !== program) throw Error("token");
  const h = parseHolding(held.data_hex);
  if (h.mint !== mint || h.holder !== owner) throw Error("token");
  return { account, amount: h.amount, decimals, exists: true };
}

export async function holdings(n: Network, rpc: NodeRpc, owner: string): Promise<Token[]> {
  const seen = new Map<string, { mint: string; program: string }>();
  let cursor = "";
  for (let page = 0; page < 12; page++) {
    const r = await api(n, "/api/tokens", { owner, cursor, limit: "100" });
    if (!Array.isArray(r.items)) throw Error("indexer");
    for (const it of r.items)
      if (hex32.test(it?.mint) && hex32.test(it?.program_id) && it.owner === owner)
        seen.set(it.mint + it.program_id, { mint: it.mint, program: it.program_id });
    if (!r.next_cursor) break;
    cursor = String(r.next_cursor);
  }
  const out = await Promise.all(
    [...seen.values()].slice(0, 64).map(async ({ mint, program }) => {
      const [h, meta] = await Promise.all([
        verifyHolding(rpc, program, owner, mint),
        api(n, "/api/token/" + mint).catch(() => null),
      ]);
      if (!h.exists || !h.amount) return null;
      const name = clean(meta?.metadata?.name, 32),
        symbol = clean(meta?.metadata?.symbol, 10);
      return { mint, program, account: h.account, amount: h.amount, decimals: h.decimals, name, symbol } satisfies Token;
    }),
  );
  return out
    .filter((t): t is Token => !!t)
    .sort((a, b) => (a.symbol || "~").localeCompare(b.symbol || "~") || a.mint.localeCompare(b.mint));
}

export function transferData(amount: bigint) {
  return toHex(Uint8Array.of(3, ...le(amount, 8)));
}
export function initAccountData(owner: string) {
  return toHex(Uint8Array.of(1, ...fromHex(owner, 32)));
}

export async function tokenTransfer(rpc: NodeRpc, t: Pick<Token, "mint" | "program">, from: string, recipient: string, amount: bigint) {
  const to = toHex(parseAddress(recipient, "dev"));
  if (to === from) throw Error("amount");
  await checkPayee(rpc, to, "token");
  const mine = await verifyHolding(rpc, t.program, from, t.mint);
  if (!mine.exists || mine.amount < amount) throw Error("funds");
  const theirs = await verifyHolding(rpc, t.program, to, t.mint);
  const transfer: Omit<CallRequest, "gasLimit"> = {
    program: t.program,
    accounts: [
      { id: mine.account, writable: true },
      { id: theirs.account, writable: true },
    ],
    data: transferData(amount),
    deposit: null,
  };
  const open: Omit<CallRequest, "gasLimit"> | null = theirs.exists
    ? null
    : {
        program: t.program,
        accounts: [
          { id: t.mint, writable: false },
          { id: theirs.account, writable: true },
        ],
        data: initAccountData(to),
        deposit: { account: 1, amount: minBalance(HOLDING_LEN) },
      };
  return { to, decimals: mine.decimals, transfer, open };
}
