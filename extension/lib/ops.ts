import { parseAddress, parseDec, MAX_AMOUNT, decodeEvent, parseIdl, fromHex, toHex, RpcError, RpcCode, type Idl, type NodeRpc, type SimulateResult } from "@bombyx/sdk";
import { contractCall, payment, fitGas, MAX_GAS, type CallRequest, type ContractCall, type Payment } from "./build";
import { isLoaderProgram, systemProgram } from "./programs";
import { spendable, type Sent } from "./keyring";
import { api, checkPayee, type Chain, type Network } from "./network";
import { parseHolding, parseMint, holdingId, allowanceId, tokenTransfer, HOLDING_LEN, type Token } from "./tokens";
import type { CallInput } from "./provider";
import type { Signer } from "./vault";

export async function coins(chain: Chain, s: Pick<Signer, "owner">, sent: Sent[]) {
  return spendable(await chain.rpc.getUtxos(s.owner, { timed: true }), sent);
}
export type FeeSpeed = "standard" | "fast";

/** Hard ceiling on wallet-accepted fee rate (0.001 BOMX/byte) to stop a rogue RPC from draining funds. */
export const MAX_SAFE_BYTE_FEE_RATE = 100_000n;

/** Computes the minimum RBF replacement fee rate (>= +15% and strictly higher than `previous`, capped at `MAX_SAFE_BYTE_FEE_RATE`). */
export function bumpFeeRate(previous: bigint): bigint {
  const base = previous > 0n ? previous : 1n;
  const bumped = (base * 115n + 99n) / 100n;
  const next = bumped > base ? bumped : base + 1n;
  if (next > MAX_SAFE_BYTE_FEE_RATE) throw Error("feeRateLimit");
  return next;
}

export async function rate(chain: Chain, speed: FeeSpeed = "standard") {
  let floor = 1n;
  try {
    const fee = await chain.rpc.estimateFee();
    const r = parseDec(String(fee.atoms_per_byte), "fee rate", MAX_AMOUNT);
    if (r > MAX_SAFE_BYTE_FEE_RATE) throw Error("feeRateLimit");
    if (r > floor) floor = r;
  } catch (e) {
    if (e instanceof Error && e.message === "feeRateLimit") throw e;
    // keep default floor if estimateFee is unavailable
  }
  try {
    const pf = await chain.rpc.getRecentPriorityFees();
    const raw = speed === "fast" ? pf.byte_fee_p90 : pf.byte_fee_p50;
    const p = parseDec(String(raw), "priority fee rate", MAX_AMOUNT);
    if (p > MAX_SAFE_BYTE_FEE_RATE) throw Error("feeRateLimit");
    return p > floor ? p : floor;
  } catch (e) {
    if (e instanceof Error && e.message === "feeRateLimit") throw e;
    return floor;
  }
}
export async function funding(chain: Chain, s: Signer, sent: Sent[]) {
  const [list, r, policy] = await Promise.all([coins(chain, s, sent), rate(chain), chain.rpc.getPolicy(s.owner)]);
  const payer = { owner: s.owner, policy: s.policy, registered: policy !== null };
  return { payer, list, r };
}
export function total(list: { amount: string }[]) {
  const v = list.reduce((a, c) => a + parseDec(c.amount, "value", MAX_AMOUNT), 0n);
  if (v > MAX_AMOUNT) throw Error("balance");
  return v;
}

export async function quotePayment(chain: Chain, s: Signer, sent: Sent[], to: string, atoms: bigint): Promise<Payment> {
  await checkPayee(chain.rpc, toHex(parseAddress(to, "dev")), "bomx");
  const { payer, list, r } = await funding(chain, s, sent);
  return payment(payer, list, to, atoms, r);
}

export type Simulation = SimulateResult & { gas: bigint };
export async function simulate(rpc: NodeRpc, s: Pick<Signer, "owner">, c: Omit<CallRequest, "gasLimit">, gas = MAX_GAS) {
  const sim = await rpc.simulateCall({
    program: c.program,
    accounts: c.accounts,
    data_hex: c.data,
    gas: Number(gas),
    ...(c.deposit ? { deposit: { account: c.deposit.account, amount: String(c.deposit.amount) } } : {}),
    signers: [s.owner],
  });
  return { ...sim, gas: fitGas(sim.gas_used) } as Simulation;
}
export async function quoteCall(
  chain: Chain,
  s: Signer,
  sent: Sent[],
  c: Omit<CallRequest, "gasLimit">,
  gasLimit: bigint | null = null,
): Promise<{ draft: ContractCall; sim: Simulation }> {
  const sim = await simulate(chain.rpc, s, c, gasLimit ?? MAX_GAS);
  if (!sim.ok) return { sim, draft: undefined as never };
  const { payer, list, r } = await funding(chain, s, sent);
  return { sim, draft: contractCall(payer, list, { ...c, gasLimit: gasLimit ?? sim.gas }, r) };
}
export function callRequest(a: CallInput): Omit<CallRequest, "gasLimit"> & { gasLimit: bigint | null } {
  return {
    program: a.program,
    accounts: a.accounts,
    data: a.data,
    deposit: a.deposit ? { account: a.deposit.account, amount: BigInt(a.deposit.amountAtoms) } : null,
    gasLimit: a.gasLimit ? BigInt(a.gasLimit) : null,
  };
}

export type TokenQuote = {
  token: Token;
  to: string;
  recipient: string;
  amount: bigint;
  open: { draft: ContractCall; sim: Simulation } | null;
  transfer: { draft: ContractCall; sim: Simulation } | null;
  request: Omit<CallRequest, "gasLimit">;
  estimate: bigint;
};
export async function quoteToken(chain: Chain, s: Signer, sent: Sent[], token: Token, recipient: string, amount: bigint) {
  const plan = await tokenTransfer(chain.rpc, token, s.owner, recipient, amount);
  if (!plan.open) {
    const q = await quoteCall(chain, s, sent, plan.transfer);
    const withdrawals = q.sim.withdrawals ?? q.sim.appended ?? [];
    if (!q.sim.ok || withdrawals.length > 0) throw Error("simulation");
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
  const sim = await simulate(chain.rpc, s, plan.open);
  const openWithdrawals = sim.withdrawals ?? sim.appended ?? [];
  if (!sim.ok || openWithdrawals.length > 0) throw Error("simulation");
  const { payer, list, r } = await funding(chain, s, sent);
  const open = { sim, draft: contractCall(payer, list, { ...plan.open, gasLimit: sim.gas }, r) };
  const estimate = contractCall(payer, list, { ...plan.transfer, gasLimit: sim.gas }, r).fee;
  return { token, to: plan.to, recipient, amount, open, transfer: null, request: plan.transfer, estimate } satisfies TokenQuote;
}

export async function submit(
  chain: Chain,
  signed: { tx_hex: string; txid: string },
  opts?: { protected?: boolean; allowPublicFallback?: boolean },
) {
  let id: string;
  if (opts?.protected) {
    try {
      id = await chain.rpc.sendProtectedTx(signed.tx_hex);
    } catch (err) {
      // Fail closed by default so anti-sandwich txs are never silently leaked to the public mempool
      // on transient network/429/5xx errors or rejections. Only fall back on explicit opt-in AND -32601.
      if (opts.allowPublicFallback && err instanceof RpcError && err.code === RpcCode.METHOD_NOT_FOUND) {
        id = await chain.rpc.sendRawTx(signed.tx_hex);
      } else {
        throw err;
      }
    }
  } else {
    id = await chain.rpc.sendRawTx(signed.tx_hex);
  }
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

function decodeLoaderInstruction(data: string): { instruction: string | null; args: [string, string][] } {
  try {
    const b = fromHex(data);
    if (b.length < 33 || b.length > 16_384) return { instruction: null, args: [] };
    const op = b[0];
    const target = toHex(b.subarray(1, 33));
    if (op === 0) {
      const idlLen = b.length - 33;
      return {
        instruction: "set_idl",
        args: [
          ["target_program", target],
          ["idl_bytes", idlLen === 0 ? "0 (clear IDL)" : String(idlLen)],
        ],
      };
    }
    if (op === 1) {
      if (b.length === 34 && b[33] === 0) {
        return {
          instruction: "set_authority",
          args: [
            ["target_program", target],
            ["new_authority", "RENOUNCE (permanent)"],
          ],
        };
      }
      if (b.length === 66 && b[33] === 1) {
        return {
          instruction: "set_authority",
          args: [
            ["target_program", target],
            ["new_authority", toHex(b.subarray(34, 66))],
          ],
        };
      }
    }
    if (op === 2 && b.length > 33) {
      return {
        instruction: "upgrade",
        args: [
          ["target_program", target],
          ["bytecode_bytes", String(b.length - 33)],
        ],
      };
    }
    if (op === 3 && b.length > 37) {
      const offset = new DataView(b.buffer, b.byteOffset + 33, 4).getUint32(0, true);
      const chunkLen = b.length - 37;
      if (offset + chunkLen <= 524_288) {
        return {
          instruction: "write_buffer",
          args: [
            ["buffer_tag", target],
            ["offset", String(offset)],
            ["chunk_bytes", String(chunkLen)],
          ],
        };
      }
    }
    if (op === 4 && b.length === 65) {
      return {
        instruction: "upgrade_from_buffer",
        args: [
          ["target_program", target],
          ["buffer_tag", toHex(b.subarray(33, 65))],
        ],
      };
    }
    if (op === 5 && b.length === 33) {
      return {
        instruction: "close_program",
        args: [["target_program", target]],
      };
    }
    if (op === 6 && b.length === 33) {
      return {
        instruction: "close_buffer",
        args: [["buffer_tag", target]],
      };
    }
  } catch {
    // fall through to unknown instruction
  }
  return { instruction: null, args: [] };
}

export type Decoded = { program: string; name: string | null; instruction: string | null; args: [string, string][] };
export async function describeCall(n: Network, program: string, data: string): Promise<Decoded> {
  const base: Decoded = { program, name: systemProgram(program) ?? null, instruction: null, args: [] };
  if (isLoaderProgram(program)) {
    return { ...base, ...decodeLoaderInstruction(data) };
  }
  try {
    const info = await api(n, "/api/program/" + program, { limit: "1" });
    if (!info?.idl) return base;
    const idl = parseIdl(JSON.stringify(info.idl));
    return { ...base, name: base.name ?? idl.name, ...decodeInstruction(idl, data) };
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
export type AllowanceChange = { account: string; tokenAccount: string; mint: string; spender: string; before: bigint; after: bigint };

const ALLOWANCE_TAG = 0x4c;
const ALLOWANCE_LEN = 105;

function safeAllowance(hex: string): { tokenAccount: string; owner: string; spender: string; amount: bigint } | null {
  if (hex.length !== ALLOWANCE_LEN * 2) return null;
  try {
    const b = fromHex(hex);
    if (b.length !== ALLOWANCE_LEN || b[0] !== ALLOWANCE_TAG) return null;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return {
      tokenAccount: toHex(b.subarray(1, 33)),
      owner: toHex(b.subarray(33, 65)),
      spender: toHex(b.subarray(65, 97)),
      amount: dv.getBigUint64(97, true),
    };
  } catch {
    return null;
  }
}

export async function tokenChanges(rpc: NodeRpc, owner: string, sim: SimulateResult): Promise<TokenChange[]> {
  const out: TokenChange[] = [];
  const mintOwners = new Map<string, string | null>();
  const verifiedMintOwner = async (mint: string): Promise<string | null> => {
    if (mintOwners.has(mint)) return mintOwners.get(mint)!;
    // Do NOT swallow RPC errors (e.g. 429/timeout): fail closed so the approval UI never hides a token drain.
    const acc = await rpc.getAccount(mint);
    let prog: string | null = null;
    if (acc?.data_hex) {
      try {
        parseMint(acc.data_hex);
        prog = acc.owner;
      } catch {
        prog = null;
      }
    }
    mintOwners.set(mint, prog);
    return prog;
  };
  for (const c of sim.changed_accounts ?? []) {
    const after = c.account?.data_hex ? safeHolding(c.account.data_hex) : null;
    // Propagate RPC errors instead of defaulting `prev = null` (which would invert a -999 drain into +1).
    const prev = await rpc.getAccount(c.id);
    const before = prev?.data_hex ? safeHolding(prev.data_hex) : null;
    const h = after ?? before;
    if (!h || h.holder !== owner) continue;
    // Verify the account is the canonical BRC-1 holding PDA owned by the legitimate mint's token program.
    const prog = await verifiedMintOwner(h.mint);
    if (!prog) continue;
    if (c.id !== holdingId(prog, h.mint, owner)) continue;
    if (after && c.account?.owner !== prog) continue;
    if (before && prev?.owner !== prog) continue;
    if (before && after && (before.mint !== after.mint || before.holder !== after.holder)) continue;
    out.push({ account: c.id, mint: h.mint, before: before?.amount ?? 0n, after: after?.amount ?? 0n });
  }
  return out;
}

export type AppendedOut = { amount: bigint; recipient: string | null; isOther: boolean };
export type StaticWritableRisk = { id: string; label: string };
export type CallRisks = { appended: AppendedOut[]; cpiSystemPrograms: string[]; isLoaderCall: boolean };

export function callRiskSummary(
  owner: string,
  program: string,
  sim: SimulateResult,
  accounts?: { id: string; writable: boolean }[],
): CallRisks {
  const appended: AppendedOut[] = [];
  // Prefer `sim.withdrawals` (excludes synthetic unused gas refund) when supported by the node.
  const outs = sim.withdrawals ?? sim.appended ?? [];
  for (const a of outs) {
    let amount = 0n;
    try {
      amount = parseDec(String(a.amount), "appended amount", MAX_AMOUNT);
    } catch {
      amount = 0n;
    }
    let recipient: string | null = null;
    try {
      const raw = fromHex(a.txout_hex);
      // TxOut binary format: amount (8B LE) || lock_tag (1B) || Address (32B for LOCK_PAY=0 or LOCK_TIMED=3).
      if (raw.length >= 41 && (raw[8] === 0 || raw[8] === 3)) {
        recipient = toHex(raw.subarray(9, 41));
      }
    } catch {
      recipient = null;
    }
    appended.push({ amount, recipient, isOther: recipient === null || recipient !== owner });
  }
  const cpiSet = new Set<string>();
  const directSystem = systemProgram(program);
  if (!directSystem) {
    // Statically inspect declared call accounts so a simulation-evading contract (branching on block_height
    // or external state) cannot hide system-program CPI capability behind a benign simulation.
    for (const acc of accounts ?? []) {
      const name = systemProgram(acc.id);
      if (name) cpiSet.add(name);
    }
    for (const lp of sim.log_programs ?? []) {
      const name = systemProgram(lp);
      if (name) cpiSet.add(name);
    }
    for (const c of sim.changed_accounts ?? []) {
      const name = c.account?.owner ? systemProgram(c.account.owner) : null;
      if (name) cpiSet.add(name);
    }
  }
  return { appended, cpiSystemPrograms: Array.from(cpiSet), isLoaderCall: isLoaderProgram(program) };
}

export async function staticWritableRisks(
  rpc: NodeRpc,
  owner: string,
  program: string,
  accounts: { id: string; writable: boolean }[],
): Promise<StaticWritableRisk[]> {
  if (systemProgram(program) && !isLoaderProgram(program)) return [];
  const out: StaticWritableRisk[] = [];
  const seen = new Set<string>();
  for (const a of accounts) {
    if (!a.writable) continue;
    const id = a.id.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    // Do NOT swallow RPC errors: fail closed so a transient RPC failure cannot hide writable sensitive accounts.
    const prev = await rpc.getAccount(a.id);
    if (!prev) continue;
    const ownerSys = systemProgram(prev.owner);
    const holding = prev.data_hex ? safeHolding(prev.data_hex) : null;
    const allow = prev.data_hex ? safeAllowance(prev.data_hex) : null;
    if (holding && holding.holder === owner) {
      out.push({ id: a.id, label: "Your token holding" });
    } else if (allow && allow.owner === owner) {
      out.push({ id: a.id, label: "Your spending allowance" });
    } else if (isLoaderProgram(prev.owner)) {
      out.push({ id: a.id, label: "Program metadata / authority" });
    } else if (ownerSys) {
      out.push({ id: a.id, label: `${ownerSys} account` });
    }
  }
  return out;
}

export async function allowanceChanges(rpc: NodeRpc, owner: string, sim: SimulateResult): Promise<AllowanceChange[]> {
  const out: AllowanceChange[] = [];
  const postMap = new Map<string, { owner: string; data_hex: string }>();
  for (const c of sim.changed_accounts ?? []) {
    if (c.account) postMap.set(c.id, c.account);
  }
  const mintOwners = new Map<string, string | null>();
  const verifiedMintOwner = async (mint: string): Promise<string | null> => {
    if (mintOwners.has(mint)) return mintOwners.get(mint)!;
    const acc = postMap.get(mint) ?? (await rpc.getAccount(mint));
    let prog: string | null = null;
    if (acc?.data_hex) {
      try {
        parseMint(acc.data_hex);
        prog = acc.owner;
      } catch {
        prog = null;
      }
    }
    mintOwners.set(mint, prog);
    return prog;
  };
  for (const c of sim.changed_accounts ?? []) {
    const after = c.account?.data_hex ? safeAllowance(c.account.data_hex) : null;
    const prev = await rpc.getAccount(c.id);
    const before = prev?.data_hex ? safeAllowance(prev.data_hex) : null;
    const al = after ?? before;
    if (!al || al.owner !== owner) continue;
    const prog = c.account?.owner ?? prev?.owner;
    if (!prog) continue;
    if (after && c.account?.owner !== prog) continue;
    if (before && prev?.owner !== prog) continue;
    if (before && after && (before.tokenAccount !== after.tokenAccount || before.spender !== after.spender || before.owner !== after.owner)) continue;
    if (c.id !== allowanceId(prog, al.tokenAccount, al.spender)) continue;
    // Resolve TokenAccount from post-tx changed_accounts FIRST so same-tx `brc1::init_account` + `brc1::approve`
    // can never hide an unlimited spending approval from the user.
    const ta = postMap.get(al.tokenAccount) ?? (await rpc.getAccount(al.tokenAccount));
    const holding = ta?.data_hex ? safeHolding(ta.data_hex) : null;
    if (!holding || ta?.owner !== prog || holding.holder !== owner) continue;
    const mintProg = await verifiedMintOwner(holding.mint);
    if (!mintProg || mintProg !== prog) continue;
    if (al.tokenAccount !== holdingId(prog, holding.mint, owner)) continue;
    out.push({
      account: c.id,
      tokenAccount: al.tokenAccount,
      mint: holding.mint,
      spender: al.spender,
      before: before?.amount ?? 0n,
      after: after?.amount ?? 0n,
    });
  }
  return out;
}
function safeHolding(hex: string) {
  try {
    return hex.length === HOLDING_LEN * 2 || hex.length === 73 * 2 ? parseHolding(hex) : null;
  } catch {
    return null;
  }
}
export const eventsOf = (idl: Idl, sim: SimulateResult) =>
  sim.logs_hex.map((l) => decodeEvent(idl, fromHex(l))).filter((e) => e !== null);
