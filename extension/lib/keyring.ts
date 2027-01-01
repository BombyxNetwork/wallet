import { fromHex, toHex, type Utxo } from "@bombyx/sdk";
import { isPayment } from "./outputs";
import { signer, type Vault } from "./vault";
import { normalize, type Network } from "./network";

export type Account = { index: number; name: string; address: string; owner: string };
export type Settings = { autolock: number; hideBalance: boolean };
export type Site = { origin: string; index: number; address: string; at: number };
export type Sent = {
  txid: string;
  network: string;
  rpc: string;
  address: string;
  time: number;
  status: "pending" | "unknown" | "confirmed";
  kind: "payment" | "call" | "token";
  label: string;
  amount: string;
  outpoints: string[];
};
export const autolockChoices = [5, 15, 30, 60];
export const defaultSettings: Settings = { autolock: 15, hideBalance: false };
export const MAX_ACCOUNTS = 32;

const local = () => chrome.storage.local;
const session = () => chrome.storage.session;

export async function load() {
  const v = await local().get(["vault", "accounts", "selected", "net", "settings", "sites", "sent"]);
  const accounts: Account[] = Array.isArray(v.accounts) ? v.accounts : [];
  const selected = accounts.some((a) => a.index === v.selected) ? (v.selected as number) : (accounts[0]?.index ?? 0);
  return {
    vault: v.vault as Vault | undefined,
    accounts,
    selected,
    net: normalize(v.net),
    settings: { ...defaultSettings, ...(v.settings ?? {}) } as Settings,
    sites: (v.sites ?? {}) as Record<string, Site>,
    sent: (Array.isArray(v.sent) ? v.sent : []) as Sent[],
  };
}

function popupToken(): string | undefined {
  return typeof location !== "undefined" && location.hash.length > 1 ? location.hash.slice(1) : undefined;
}

export async function begin(seed: Uint8Array) {
  await session().set({ seed: toHex(seed) });
  await chrome.runtime.sendMessage({ type: "touch", token: popupToken() }).catch(() => undefined);
}
export async function seed(): Promise<Uint8Array | undefined> {
  const { seed } = await session().get("seed");
  return typeof seed === "string" && seed.length === 128 ? fromHex(seed, 64) : undefined;
}
export async function end() {
  await session().remove("seed");
  await chrome.runtime.sendMessage({ type: "lock" }).catch(() => undefined);
}
export const touch = () => chrome.runtime.sendMessage({ type: "touch", token: popupToken() }).catch(() => undefined);

export function describe(seedBytes: Uint8Array, index: number, name: string): Account {
  const s = signer(seedBytes, index);
  try {
    return { index, name, address: s.address, owner: s.owner };
  } finally {
    s.close();
  }
}
export async function ensureAccounts(seedBytes: Uint8Array, vault: Vault, current: Account[], fallback: (n: number) => string) {
  if (current.length) {
    const derived = current.map((a) => describe(seedBytes, a.index, a.name));
    if (derived.every((d, i) => d.address === current[i]!.address && d.owner === current[i]!.owner)) return current;
    await local().set({ accounts: derived });
    return derived;
  }
  const first = [describe(seedBytes, 0, fallback(1))];
  const { vault: stored = vault } = await local().get("vault");
  await local().set({ accounts: first, selected: 0, vault: { ...stored, next_index: Math.max(stored.next_index, 1) } });
  return first;
}
export async function addAccount(seedBytes: Uint8Array, accounts: Account[], name: string) {
  if (accounts.length >= MAX_ACCOUNTS) throw Error("limit");
  const index = accounts.reduce((m, a) => Math.max(m, a.index + 1), 0);
  const account = describe(seedBytes, index, name);
  const next = [...accounts, account];
  const { vault } = await local().get("vault");
  await local().set({ accounts: next, selected: index, vault: { ...vault, next_index: Math.max(vault.next_index, index + 1) } });
  return next;
}
export async function renameAccount(accounts: Account[], index: number, name: string) {
  const clean = name.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/gu, "").trim().slice(0, 24);
  if (!clean) throw Error("invalid");
  const next = accounts.map((a) => (a.index === index ? { ...a, name: clean } : a));
  await local().set({ accounts: next });
  return next;
}
export const select = (index: number) => local().set({ selected: index });
export const saveSettings = (s: Settings) => local().set({ settings: s });
export const saveNetwork = (n: Network) => local().set({ net: n });

const HOLD_MS = 10 * 60 * 1000;
export async function record(entry: Sent) {
  const { sent = [] } = await local().get("sent");
  const next = [entry, ...(sent as Sent[]).filter((x) => x.txid !== entry.txid)].slice(0, 50);
  await local().set({ sent: next });
  return next;
}
export async function update(txid: string, status: Sent["status"]) {
  const { sent = [] } = await local().get("sent");
  const next = (sent as Sent[]).map((x) => (x.txid === txid ? { ...x, status } : x));
  await local().set({ sent: next });
  return next;
}
export function spendable(coins: Utxo[], sent: Sent[], now = Date.now()) {
  const held = new Set(
    sent.filter((x) => x.status !== "confirmed" && now - x.time < HOLD_MS).flatMap((x) => x.outpoints),
  );
  return coins.filter((c) => isPayment(c) && !held.has(c.txid + ":" + c.index));
}

export async function wipe() {
  await session().clear();
  await local().clear();
  await chrome.runtime.sendMessage({ type: "reset" }).catch(() => undefined);
}
