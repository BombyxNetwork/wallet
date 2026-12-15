import { MAX_AMOUNT } from "@bombyx/sdk";
import { MAX_FUEL, MAX_CALL_ACCOUNTS, MAX_CALL_DATA } from "./build";

export type CallInput = {
  program: string;
  accounts: { id: string; writable: boolean }[];
  data: string;
  deposit: { account: number; amountAtoms: string } | null;
  fuelLimit: string | null;
};
export type Action =
  | { method: "connect" | "getAddress" | "getNetwork" | "disconnect" }
  | { method: "signMessage"; message: string }
  | { method: "signTransaction" | "sendTransaction"; to: string; amountAtoms: string; network: string | null }
  | ({ method: "signContractCall" | "sendContractCall"; network: string | null } & CallInput);
export type Approval = { origin: string; action: Action; address?: string; index?: number };
export const signing = (a: Action) =>
  a.method === "signMessage" ||
  a.method === "signTransaction" ||
  a.method === "sendTransaction" ||
  a.method === "signContractCall" ||
  a.method === "sendContractCall";

export function allowed(origin: string) {
  try {
    const u = new URL(origin);
    return (
      origin === u.origin &&
      (u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}

const atoms = (v: unknown, max = MAX_AMOUNT): v is string =>
  typeof v === "string" && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= max;
const hex32 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
function only(x: Record<string, unknown>, keys: string[]) {
  if (Object.keys(x).some((k) => !keys.includes(k))) throw Error("Invalid request");
}
function network(v: unknown) {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v)) return v;
  throw Error("Invalid request");
}

export function action(x: unknown): Action {
  if (!plain(x)) throw Error("Invalid request");
  const { method } = x;
  if (method === "connect" || method === "getAddress" || method === "getNetwork" || method === "disconnect") {
    only(x, ["method"]);
    return { method };
  }
  if (method === "signMessage") {
    only(x, ["method", "message"]);
    const { message } = x;
    if (
      typeof message === "string" &&
      message.trim() &&
      new TextEncoder().encode(message).length <= 4096 &&
      !/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/u.test(message)
    )
      return { method, message };
  }
  if (method === "signTransaction" || method === "sendTransaction") {
    only(x, ["method", "to", "amountAtoms", "network"]);
    const { to, amountAtoms } = x;
    if (typeof to === "string" && /^dbx1[a-z0-9]{59}$/.test(to) && atoms(amountAtoms))
      return { method, to, amountAtoms, network: network(x.network) };
  }
  if (method === "signContractCall" || method === "sendContractCall") {
    only(x, ["method", "program", "accounts", "data", "deposit", "fuelLimit", "network"]);
    const { program, accounts, data, deposit, fuelLimit } = x;
    if (
      hex32(program) &&
      Array.isArray(accounts) &&
      accounts.length <= MAX_CALL_ACCOUNTS &&
      accounts.every(
        (a) => plain(a) && Object.keys(a).length === 2 && hex32(a.id) && typeof a.writable === "boolean",
      ) &&
      typeof data === "string" &&
      /^([0-9a-f]{2})*$/.test(data) &&
      data.length / 2 <= MAX_CALL_DATA &&
      (deposit === undefined ||
        deposit === null ||
        (plain(deposit) &&
          Object.keys(deposit).length === 2 &&
          Number.isInteger(deposit.account) &&
          (deposit.account as number) >= 0 &&
          (deposit.account as number) < accounts.length &&
          atoms(deposit.amountAtoms))) &&
      (fuelLimit === undefined || fuelLimit === null || atoms(fuelLimit, MAX_FUEL))
    )
      return {
        method,
        program,
        accounts: accounts.map((a) => ({ id: a.id as string, writable: a.writable as boolean })),
        data,
        deposit: deposit ? { account: deposit.account as number, amountAtoms: deposit.amountAtoms as string } : null,
        fuelLimit: (fuelLimit as string | undefined) ?? null,
        network: network(x.network),
      };
  }
  throw Error("Invalid request");
}
