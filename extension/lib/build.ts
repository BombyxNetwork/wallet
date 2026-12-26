import {
  parseAddress,
  addressToText,
  parseDec,
  MAX_AMOUNT,
  U64_MAX,
  encodeTx,
  encodeOutput,
  txid,
  toHex,
  SIG_LEN,
  type Tx,
  type Input,
  type Output,
  type Utxo,
  type Call,
  type CallIntent,
  type Prepared,
} from "@bombyx/sdk";

export type Payer = { owner: string; policy: string; registered: boolean };
export const MIN_GAS_PRICE = 1n;
export const MAX_GAS = 1_000_000_000n;
export const MAX_CALL_ACCOUNTS = 31;
export const MAX_CALL_DATA = 16 * 1024;

const pay = (address: string, value: bigint): Output => ({ value: String(value), lock: { type: "pay", address } });
const order = (coins: Utxo[]) =>
  coins.toSorted((a, b) => {
    const x = BigInt(a.amount),
      y = BigInt(b.amount);
    return x > y ? -1 : x < y ? 1 : a.txid < b.txid ? -1 : a.txid > b.txid ? 1 : a.index - b.index;
  });

function fundingInput(s: Payer, { txid, index }: Utxo, position: number): Input {
  const signature = "00".repeat(SIG_LEN);
  return !s.registered && position === 0
    ? { txid, index, policy: s.policy, signature }
    : { txid, index, sigs: [{ key_index: 0, signature }] };
}

export function fund(
  s: Payer,
  coins: Utxo[],
  rate: bigint,
  need: { paid?: { to: string; amount: bigint }; locked?: bigint; gasFee?: bigint },
  make: (inputs: Input[], outputs: Output[]) => Tx,
) {
  if (rate <= 0n) throw Error("fee");
  const paid = need.paid?.amount ?? 0n,
    locked = need.locked ?? 0n,
    gasFee = need.gasFee ?? 0n;
  const sorted = order(coins);
  const build = (fee: bigint) => {
    const want = paid + locked + fee;
    if (want > MAX_AMOUNT) throw Error("funds");
    const spent: Output[] = [];
    const inputs: Input[] = [];
    let total = 0n;
    for (const c of sorted) {
      if (total >= want && inputs.length) break;
      const value = parseDec(c.amount, "value", MAX_AMOUNT);
      total += value;
      spent.push(c.unlock === undefined
        ? pay(s.owner, value)
        : { value: c.amount, lock: { type: "timed", address: s.owner, unlock: String(c.unlock) } });
      inputs.push(fundingInput(s, c, inputs.length));
    }
    if (total < want || !inputs.length) throw Error("funds");
    const outputs = need.paid ? [pay(need.paid.to, paid)] : [];
    if (total > want) {
      if (need.paid && inputs.length === sorted.length && total - paid === rate * BigInt(encodeTx(make(inputs, outputs)).length))
        return { tx: make(inputs, outputs), spent, total };
      outputs.push(pay(s.owner, total - want));
    }
    return { tx: make(inputs, outputs), spent, total };
  };
  let fee = gasFee;
  for (let i = 0; i < 4; i++) {
    const built = build(fee);
    const want = gasFee + rate * BigInt(encodeTx(built.tx).length);
    if (want <= fee) {
      const prepared: Prepared = {
        tx_hex: toHex(encodeTx(built.tx)),
        txid: txid(built.tx),
        spent_hex: built.spent.map((o) => toHex(encodeOutput(o))),
      };
      return { prepared, fee, total: built.total, outpoints: built.tx.kind === "coinbase" ? [] : outpointsOf(built.tx) };
    }
    fee = want;
  }
  throw Error("fee");
}
function outpointsOf(tx: Tx) {
  const ins = tx.kind === "transfer" ? tx.inputs : tx.kind === "call" || tx.kind === "deploy" ? tx.funding : [];
  return ins.map((i) => i.txid + ":" + i.index);
}

export function payment(s: Payer, coins: Utxo[], destination: string, atoms: bigint, rate: bigint) {
  const to = toHex(parseAddress(destination, "dev"));
  if (atoms <= 0n || atoms > MAX_AMOUNT || to === s.owner) throw Error("amount");
  const built = fund(s, coins, rate, { paid: { to, amount: atoms } }, (inputs, outputs) => ({
    kind: "transfer",
    inputs,
    outputs,
  }));
  return {
    kind: "payment" as const,
    destination: addressToText("dev", parseAddress(destination, "dev")),
    amount: atoms,
    fee: built.fee,
    prepared: built.prepared,
    outpoints: built.outpoints,
    intent: { to, amount: atoms, maxFee: built.fee },
  };
}
export type Payment = ReturnType<typeof payment>;

export type CallRequest = {
  program: string;
  accounts: { id: string; writable: boolean }[];
  data: string;
  deposit: { account: number; amount: bigint } | null;
  gasLimit: bigint;
  gasPrice?: bigint;
};
export function checkRequest(c: CallRequest) {
  const hex32 = /^[0-9a-f]{64}$/;
  if (
    !hex32.test(c.program) ||
    !Array.isArray(c.accounts) ||
    c.accounts.length > MAX_CALL_ACCOUNTS ||
    c.accounts.some((a) => !hex32.test(a.id) || typeof a.writable !== "boolean") ||
    !/^([0-9a-f]{2})*$/.test(c.data) ||
    c.data.length / 2 > MAX_CALL_DATA ||
    c.gasLimit <= 0n ||
    c.gasLimit > MAX_GAS ||
    (c.gasPrice ?? MIN_GAS_PRICE) < MIN_GAS_PRICE ||
    (c.gasPrice ?? MIN_GAS_PRICE) > U64_MAX ||
    (c.deposit &&
      (!Number.isInteger(c.deposit.account) ||
        c.deposit.account < 0 ||
        c.deposit.account >= c.accounts.length ||
        c.deposit.amount <= 0n ||
        c.deposit.amount > MAX_AMOUNT))
  )
    throw Error("invalid");
}
export function contractCall(s: Payer, coins: Utxo[], c: CallRequest, rate: bigint) {
  checkRequest(c);
  const gasPrice = c.gasPrice ?? MIN_GAS_PRICE;
  const gasFee = c.gasLimit * gasPrice;
  if (gasFee > MAX_AMOUNT) throw Error("fee");
  const call: Call = {
    program: c.program,
    accounts: c.accounts.map((a) => ({ id: a.id, writable: a.writable })),
    data: c.data,
    deposit: c.deposit ? { account: c.deposit.account, amount: String(c.deposit.amount) } : null,
    gas_limit: String(c.gasLimit),
    gas_price: String(gasPrice),
  };
  const locked = c.deposit?.amount ?? 0n;
  const built = fund(s, coins, rate, { locked, gasFee }, (funding, outputs) => ({ kind: "call", funding, call, outputs }));
  const intent: CallIntent & { maxFee: bigint } = {
    program: call.program,
    accounts: call.accounts,
    data: call.data,
    deposit: c.deposit,
    gas_limit: c.gasLimit,
    gas_price: gasPrice,
    maxFee: built.fee,
  };
  return {
    kind: "call" as const,
    deposit: locked,
    fee: built.fee,
    gasFee,
    prepared: built.prepared,
    outpoints: built.outpoints,
    intent,
  };
}
export type ContractCall = ReturnType<typeof contractCall>;

export function fitGas(used: number) {
  const v = (BigInt(used) * 3n + 1n) / 2n + 10_000n;
  return v > MAX_GAS ? MAX_GAS : v;
}

export function sweepAmount(s: Payer, coins: Utxo[], destination: string, rate: bigint) {
  const to = toHex(parseAddress(destination, "dev"));
  let all = 0n;
  const inputs = coins.map((c, i) => {
    all += parseDec(c.amount, "value", MAX_AMOUNT);
    return fundingInput(s, c, i);
  });
  const fee = rate * BigInt(encodeTx({ kind: "transfer", inputs, outputs: [pay(to, 1n)] }).length);
  if (all <= fee) throw Error("funds");
  return all - fee;
}
