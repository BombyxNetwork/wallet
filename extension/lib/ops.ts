import { parseAddress, parseDec, MAX_AMOUNT, decodeEvent, parseIdl, fromHex, toHex, type Idl, type NodeRpc, type SimulateResult } from "@bombyx/sdk";
import { contractCall, payment, fitFuel, MAX_FUEL, type CallRequest, type ContractCall, type Payment } from "./build";
import { spendable, type Sent } from "./keyring";
import { api, checkPayee, type Chain, type Network } from "./network";
import { parseHolding, tokenTransfer, HOLDING_LEN, type Token } from "./tokens";
import type { CallInput } from "./provider";
import type { Signer } from "./vault";

export async function coins(chain: Chain, s: Pick<Signer, "owner">, sent: Sent[]) {
  return spendable(await chain.rpc.getUtxos(s.owner), sent);
}
export async function rate(chain: Chain) {
  const fee = await chain.rpc.estimateFee();
  const r = parseDec(String(fee.atoms_per_byte), "fee rate", MAX_AMOUNT);
  return r > 0n ? r : 1n;
}
export function total(list: { amount: string }[]) {
  const v = list.reduce((a, c) => a + parseDec(c.amount, "value", MAX_AMOUNT), 0n);
  if (v > MAX_AMOUNT) throw Error("balance");
  return v;
}

export async function quotePayment(chain: Chain, s: Signer, sent: Sent[], to: string, atoms: bigint): Promise<Payment> {
  await checkPayee(chain.rpc, toHex(parseAddress(to, "dev")), "bomx");
  const [list, r] = await Promise.all([coins(chain, s, sent), rate(chain)]);
  return payment(s, list, to, atoms, r);
}

export type Simulation = SimulateResult & { fuel: bigint };
export async function simulate(rpc: NodeRpc, s: Pick<Signer, "owner">, c: Omit<CallRequest, "fuelLimit">, fuel = MAX_FUEL) {
  const sim = await rpc.simulateCall({
    program: c.program,
    accounts: c.accounts,
    data_hex: c.data,
    fuel: Number(fuel),
    ...(c.deposit ? { deposit: { account: c.deposit.account, amount: String(c.deposit.amount) } } : {}),
    signers: [s.owner],
  });
  return { ...sim, fuel: fitFuel(sim.fuel_used) } as Simulation;
}
export async function quoteCall(
  chain: Chain,
  s: Signer,
  sent: Sent[],
  c: Omit<CallRequest, "fuelLimit">,
  fuelLimit: bigint | null = null,
): Promise<{ draft: ContractCall; sim: Simulation }> {
  const sim = await simulate(chain.rpc, s, c, fuelLimit ?? MAX_FUEL);
  if (!sim.ok) return { sim, draft: undefined as never };
  const [list, r] = await Promise.all([coins(chain, s, sent), rate(chain)]);
  return { sim, draft: contractCall(s, list, { ...c, fuelLimit: fuelLimit ?? sim.fuel }, r) };
}
export function callRequest(a: CallInput): Omit<CallRequest, "fuelLimit"> & { fuelLimit: bigint | null } {
  return {
    program: a.program,
    accounts: a.accounts,
    data: a.data,
    deposit: a.deposit ? { account: a.deposit.account, amount: BigInt(a.deposit.amountAtoms) } : null,
    fuelLimit: a.fuelLimit ? BigInt(a.fuelLimit) : null,
  };
}

export type TokenQuote = {
  token: Token;
  to: string;
  recipient: string;
  amount: bigint;
  open: { draft: ContractCall; sim: Simulation } | null;
  transfer: { draft: ContractCall; sim: Simulation } | null;
  request: Omit<CallRequest, "fuelLimit">;
  estimate: bigint;
};
export async function quoteToken(chain: Chain, s: Signer, sent: Sent[], token: Token, recipient: string, amount: bigint) {
  const plan = await tokenTransfer(chain.rpc, token, s.owner, recipient, amount);
  if (!plan.open) {
    const q = await quoteCall(chain, s, sent, plan.transfer);
    if (!q.sim.ok) throw Error("simulation");
    return {
      token,
      to: plan.to,
      recipient,
      amount,
      open: null,
      transfer: q,
      request: plan.transfer,
      estimate: q.draft.fee,
    } satisfies TokenQuote;
  }
  const o = await quoteCall(chain, s, sent, plan.open);
  if (!o.sim.ok) throw Error("simulation");
  const [list, r] = await Promise.all([coins(chain, s, sent), rate(chain)]);
  const estimate = contractCall(s, list, { ...plan.transfer, fuelLimit: o.sim.fuel }, r).fee;
  return { token, to: plan.to, recipient, amount, open: o, transfer: null, request: plan.transfer, estimate } satisfies TokenQuote;
}

export async function submit(chain: Chain, signed: { tx_hex: string; txid: string }) {
  const id = await chain.rpc.sendRawTx(signed.tx_hex);
  if (id !== signed.txid) throw Error("unknown");
  return id;
}
export async function confirmation(chain: Chain, txid: string, ms = 180_000, stop = () => false) {
  const until = Date.now() + ms;
  while (Date.now() < until && !stop()) {
    const { status } = await chain.rpc.txStatus(txid);
    if (status === "confirmed") return true;
    if (status !== "mempool") throw Error("unknown");
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

export type Decoded = { program: string; name: string | null; instruction: string | null; args: [string, string][] };
export async function describeCall(n: Network, program: string, data: string): Promise<Decoded> {
  const base: Decoded = { program, name: null, instruction: null, args: [] };
  try {
    const info = await api(n, "/api/program/" + program, { limit: "1" });
    if (!info?.idl) return base;
    const idl = parseIdl(JSON.stringify(info.idl));
    return { ...base, name: idl.name, ...decodeInstruction(idl, data) };
  } catch {
    return base;
  }
}
const FIXED: Record<string, number> = { u8: 1, u16: 2, u32: 4, u64: 8, bool: 1, id: 32 };
export function decodeInstruction(idl: Idl, data: string): { instruction: string | null; args: [string, string][] } {
  const b = fromHex(data);
  const ix = idl.instructions.find((i) => i.tag === b[0]);
  if (!ix) return { instruction: null, args: [] };
  const args: [string, string][] = [];
  let at = 1;
  for (const f of ix.args) {
    const t = f.type;
    if (t.t === "bytes") {
      const len = b[at];
      if (len === undefined || len > t.n || at + 1 + len > b.length) return { instruction: ix.name, args: [] };
      const raw = b.subarray(at + 1, at + 1 + len);
      const text = new TextDecoder("utf-8", { fatal: false }).decode(raw);
      args.push([f.name, /^[\x20-\x7e]*$/.test(text) ? JSON.stringify(text) : "0x" + toHex(raw)]);
      at += 1 + len;
      continue;
    }
    const w = t.t === "array" ? t.n : FIXED[t.t]!;
    if (at + w > b.length) return { instruction: ix.name, args: [] };
    const v = b.subarray(at, at + w);
    at += w;
    if (t.t === "bool") args.push([f.name, v[0] ? "true" : "false"]);
    else if (t.t.startsWith("u")) args.push([f.name, v.reduceRight((acc, x) => acc * 256n + BigInt(x), 0n).toString()]);
    else args.push([f.name, toHex(v)]);
  }
  return at === b.length ? { instruction: ix.name, args } : { instruction: ix.name, args: [] };
}

export type TokenChange = { account: string; mint: string; before: bigint; after: bigint };
export async function tokenChanges(rpc: NodeRpc, owner: string, sim: SimulateResult): Promise<TokenChange[]> {
  const out: TokenChange[] = [];
  for (const c of sim.changed_accounts ?? []) {
    const after = c.account?.data_hex ? safeHolding(c.account.data_hex) : null;
    const prev = await rpc.getAccount(c.id).catch(() => null);
    const before = prev?.data_hex ? safeHolding(prev.data_hex) : null;
    const h = after ?? before;
    if (!h || h.holder !== owner) continue;
    out.push({ account: c.id, mint: h.mint, before: before?.amount ?? 0n, after: after?.amount ?? 0n });
  }
  return out;
}
function safeHolding(hex: string) {
  try {
    return hex.length === HOLDING_LEN * 2 ? parseHolding(hex) : null;
  } catch {
    return null;
  }
}
export const eventsOf = (idl: Idl, sim: SimulateResult) =>
  sim.logs_hex.map((l) => decodeEvent(idl, fromHex(l))).filter((e) => e !== null);
