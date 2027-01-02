import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { recoveryWords } from "@bombyx/sdk/signing";
import {
  addressToText,
  chainId,
  checkPayment,
  checkCall,
  toHex,
  utf8,
  fromHex,
  pda,
  parseIdl,
  encodeInstruction,
  minBalance,
  decodeOutput,
  encodeOutput,
  decodeTx,
  encodeTx,
  sighash,
  signedInputs,
  txid,
  SIG_LEN,
  SYSTEM_PROGRAMS,
  loaderId,
  RpcError,
  RpcCode,
  type Prepared,
} from "@bombyx/sdk";
import { action, allowed } from "../lib/provider";
import { endpoint, formatDelta, history, publicNetwork, normalize, defaults, rpcClient } from "../lib/network";
import { payment, contractCall, sweepAmount, fitGas, MAX_GAS } from "../lib/build";
import { seal, reveal, reseal, unlockSeed, signer } from "../lib/vault";
import { spendable, ensureAccounts, describe as describeAccount, type Sent, type Account } from "../lib/keyring";
import { holdingId, parseHolding, parseMint, formatUnits, parseUnits, transferData, initAccountData, tokenTransfer, HOLDING_LEN } from "../lib/tokens";
import { isPayment, timedOutputs } from "../lib/outputs";
import { systemProgram } from "../lib/programs";
import { bumpFeeRate, decodeInstruction, describeCall, quotePayment, rate, submit, callRiskSummary, staticWritableRisks } from "../lib/ops";
import { resources } from "../lib/i18n";

const brc1 = parseIdl(readFileSync("../sdk/bombyx/chain/contracts/standards/brc1/brc1.idl.json", "utf8"));
const coins = [
  { amount: "5000000", txid: "21".repeat(48), index: 2, coinbase: false, mining_height: 3 },
  { amount: "5000000", txid: "22".repeat(48), index: 0, coinbase: true, mining_height: 501 },
];

test("public network uses the published chain ID", () => {
  assert.equal(toHex(chainId(publicNetwork)), "43badec6b724a0d0cf936e777471f1e8bbabbababbb7a2877d20e27da512d6495a9f5a2e511945b9529de1563bfb3e7e");
});

test("language bundles share the English keys", () => {
  const keys = Object.keys(resources.en.translation).sort();
  for (const [lang, v] of Object.entries(resources)) {
    assert.deepEqual(Object.keys(v.translation).sort(), keys, lang);
    assert.ok(Object.values(v.translation).every((x) => typeof x === "string" && x.length), lang);
  }
});

test("stored endpoints migrate to the explorer API host", () => {
  assert.deepEqual(normalize({ rpc: defaults.rpc, explorer: "https://explorer.devnet.bombyx.network" }), defaults);
  assert.deepEqual(normalize({ rpc: "http://127.0.0.1:9000/", explorer: "http://127.0.0.1:9100/" }), {
    rpc: "http://127.0.0.1:9000/",
    api: "http://127.0.0.1:9100",
    web: "http://127.0.0.1:9100",
  });
  assert.deepEqual(normalize({ rpc: "http://evil.example/", api: "x", web: "y" }), defaults);
  assert.deepEqual(normalize(undefined), defaults);
});

test("origins, messages, payments and calls are validated exactly", () => {
  assert.ok(allowed("https://example.org"));
  for (const url of ["https://example.org/path", "http://example.org", "null", "data:,1"]) assert.equal(allowed(url), false);
  for (const url of ["https://user:pass@example.org/", "http://example.org", "file:///test"]) assert.throws(() => endpoint(url));
  const to = "dbx1" + "q".repeat(59);
  const call = { method: "sendContractCall", program: "ab".repeat(32), accounts: [{ id: "01".repeat(32), writable: true }], data: "03" };
  for (const m of [
    { method: "signMessage", message: "a‮b" },
    { method: "signMessage", message: "x".repeat(4097) },
    { method: "signTransaction", to, amountAtoms: 1 },
    { method: "signTransaction", to, amountAtoms: "01" },
    { method: "sendTransaction", to, amountAtoms: "100000000000000001" },
    { method: "sendTransaction", to, amountAtoms: "5", extra: 1 },
    { method: "connect", origin: "https://x.org" },
    { ...call, program: "AB".repeat(32) },
    { ...call, data: "0" },
    { ...call, accounts: [{ id: "01".repeat(32), writable: 1 }] },
    { ...call, accounts: Array(32).fill({ id: "01".repeat(32), writable: true }) },
    { ...call, deposit: { account: 1, amountAtoms: "5" } },
    { ...call, gasLimit: "1000000001" },
    { ...call, network: "Bombyx Devnet" },
    { method: "export" },
  ])
    assert.throws(() => action(m), JSON.stringify(m).slice(0, 60));
  assert.deepEqual(action({ ...call, deposit: { account: 0, amountAtoms: "5" }, network: publicNetwork }), {
    ...call,
    deposit: { account: 0, amountAtoms: "5" },
    gasLimit: null,
    network: publicNetwork,
  });
  assert.deepEqual(action({ method: "sendTransaction", to, amountAtoms: "5" }), {
    method: "sendTransaction",
    to,
    amountAtoms: "5",
    network: null,
  });
});

test("vault roundtrip, password change and tampering", async () => {
  const words = recoveryWords(),
    pw = randomBytes(20).toString("hex");
  const vault = await seal(words, pw);
  assert.equal(await reveal(vault, pw), words);
  await assert.rejects(unlockSeed(vault, pw + "x"));
  await assert.rejects(unlockSeed({ ...vault, kdf: { ...vault.kdf, t: 1 } }, pw));
  await assert.rejects(unlockSeed({ ...vault, cipher: { ...vault.cipher, nonce: "00".repeat(24) } }, pw));
  const seed = await unlockSeed(vault, pw);
  const moved = await reseal({ ...vault, next_index: 4 }, pw, pw + "-next");
  assert.equal(moved.next_index, 4);
  assert.notEqual(moved.kdf.salt, vault.kdf.salt);
  assert.deepEqual(await unlockSeed(moved, pw + "-next"), seed);
  await assert.rejects(unlockSeed(moved, pw));
  await assert.rejects(reseal(vault, pw, "short"));
  assert.notEqual(signer(seed, 0).owner, signer(seed, 1).owner);
});

test("payment and token quotes check the recipient ID before preparing a transfer", async (t) => {
  const s = signer(randomBytes(64), 0);
  t.after(() => s.close());
  const id = "15".repeat(32);
  const address = addressToText("dev", fromHex(id));
  const rpc = rpcClient({ ...defaults, rpc: "http://127.0.0.1/" });
  const chain = { rpc, network: publicNetwork, height: 1, miningHeight: 1 };
  const token = { program: "16".repeat(32), mint: "17".repeat(32) };
  const account = { id, owner: token.program, balance: "0", data_hex: "", executable: false };
  const pay = () => quotePayment(chain, s, [], address, 50000n);
  const transfer = () => tokenTransfer(rpc, token, s.owner, address, 1n);
  rpc.getUtxos = async (owner, opts) => {
    assert.equal(owner, s.owner);
    assert.deepEqual(opts, { timed: true });
    return coins;
  };
  rpc.estimateFee = async () => ({ atoms_per_byte: 1, blocks: 6 });
  rpc.getPolicy = async () => null;

  await t.test("program IDs cannot receive BOMX or tokens", async () => {
    rpc.getAccount = async (target) => {
      assert.equal(target, id);
      return { ...account, executable: true };
    };
    await assert.rejects(pay, { message: "programPayee" });
    await assert.rejects(transfer, { message: "tokenProgram" });
  });
  await t.test("contract accounts cannot receive BOMX but can be token owners", async () => {
    rpc.getAccount = async (target) => {
      if (target === id) return account;
      if (target === token.mint) return { ...account, id: target, data_hex: "4d" + "00".repeat(41) };
      if (target === holdingId(token.program, token.mint, s.owner))
        return { ...account, id: target, data_hex: "41" + token.mint + s.owner + "0100000000000000" };
      return null;
    };
    await assert.rejects(pay, { message: "contractPayee" });
    assert.equal((await transfer()).open?.data, initAccountData(id));
  });
  await t.test("an ordinary wallet can receive BOMX", async () => {
    rpc.getAccount = async () => null;
    const first = await pay();
    assert.equal(first.intent.to, id);
    assert.ok("policy" in signedInputs(decodeTx(first.prepared.tx_hex))[0]!);
    rpc.getPolicy = async (owner) => {
      assert.equal(owner, s.owner);
      return { policy: s.policy, height: 1 };
    };
    assert.ok(!("policy" in signedInputs(decodeTx((await pay()).prepared.tx_hex))[0]!));
  });
  await t.test("a failed policy lookup blocks payment", async () => {
    rpc.getAccount = async () => null;
    rpc.getPolicy = async () => { throw Error("offline"); };
    await assert.rejects(pay, /offline/);
  });
  await t.test("failed RPC lookups block both transfers", async () => {
    rpc.getAccount = async () => { throw Error("offline"); };
    await assert.rejects(pay, { message: "rpc" });
    await assert.rejects(transfer, { message: "rpc" });
  });
});

function checkWitnesses(draft: Prepared, signed: Prepared, policy: string, registered: boolean, count: number) {
  const tx = decodeTx(signed.tx_hex);
  assert.equal(signed.txid, draft.txid);
  assert.equal(txid(tx), draft.txid);
  const inputs = signedInputs(tx);
  assert.equal(inputs.length, count);
  const placeholders = signedInputs(decodeTx(draft.tx_hex));
  const zero = "00".repeat(SIG_LEN);
  for (const [i, input] of inputs.entries()) {
    const { txid, index } = coins[i]!;
    if (!registered && i === 0) {
      assert.deepEqual(placeholders[i], { txid, index, policy, signature: zero });
      assert.ok("signature" in input);
      assert.equal(input.policy, policy);
      assert.notEqual(input.signature, zero);
    } else {
      assert.deepEqual(placeholders[i], { txid, index, sigs: [{ key_index: 0, signature: zero }] });
      assert.ok(!("policy" in input));
      assert.equal(input.sigs.length, 1);
      assert.equal(input.sigs[0]!.key_index, 0);
      assert.notEqual(input.sigs[0]!.signature, zero);
    }
  }
  return tx;
}

test("payments pay for one inline witness at most and return change to the signer", (t) => {
  const s = signer(randomBytes(64), 0);
  t.after(() => s.close());
  const to = "15".repeat(32);
  const { txs }: { txs: { name: string; hex: string }[] } = JSON.parse(readFileSync("../chain/vectors/tx.json", "utf8"));
  const bytes = (name: string) => txs.find((v) => v.name === name)!.hex.length / 2;
  const saving = bytes("transfer") - bytes("transfer_reference");
  for (const registered of [false, true]) {
    const payer = { ...s, registered };
    for (const [amount, count] of [[50000n, 1], [5000000n, 2]] as const) {
      const draft = payment(payer, coins, to, amount, 3n);
      const signed = s.signPayment("bombyx-devnet", draft.prepared, draft.intent);
      const tx = checkWitnesses(draft.prepared, signed, s.policy, registered, count);
      assert.equal(tx.kind, "transfer");
      assert.equal(checkPayment(signed, draft.intent).changeAddress, s.owner);
      assert.equal(draft.fee, 3n * BigInt(signed.tx_hex.length / 2));
      const inputs = tx.inputs.map(({ txid, index }) => ({ txid, index, policy: s.policy, signature: "00".repeat(SIG_LEN) }));
      const inlineBytes = encodeTx({ ...tx, inputs }).length;
      assert.equal(draft.fee, 3n * BigInt(inlineBytes - saving * (registered ? count : count - 1)));
      assert.deepEqual(draft.outpoints, coins.slice(0, count).map((c) => c.txid + ":" + c.index));
    }
    assert.throws(() => payment(payer, coins, s.address, 1n, 1n));
    assert.throws(() => payment(payer, coins, to, 10000000n, 1n), /funds/);
    assert.throws(() => payment(payer, coins, to, 50000n, 0n));
  }
});

test("payments and contract calls preserve mixed pay and timed locks in signing order", (t) => {
  const s = signer(randomBytes(64), 2);
  t.after(() => s.close());
  const to = "15".repeat(32);
  const req = { program: "ab".repeat(32), accounts: [], data: "", deposit: null, gasLimit: 5000000n };
  for (const registered of [false, true]) {
    const payer = { ...s, registered };
    const unlock = registered ? 0 : 123;
    const mixed = [{ ...coins[1]!, unlock }, coins[0]!];
    const pay = payment(payer, mixed, to, 5000000n, 2n);
    const call = contractCall(payer, mixed, req, 2n);
    assert.equal(pay.fee, payment(payer, coins, to, 5000000n, 2n).fee);
    assert.equal(call.fee, contractCall(payer, coins, req, 2n).fee);
    for (const draft of [pay, call]) {
      assert.deepEqual(draft.prepared.spent_hex.map(decodeOutput), [
        { value: coins[0]!.amount, lock: { type: "pay", address: s.owner } },
        { value: coins[1]!.amount, lock: { type: "timed", address: s.owner, unlock: String(unlock) } },
      ]);
      const signed = draft.kind === "payment"
        ? s.signPayment(publicNetwork, draft.prepared, draft.intent)
        : s.signCall(publicNetwork, draft.prepared, draft.intent);
      assert.deepEqual(signed.spent_hex, draft.prepared.spent_hex);
      const tx = checkWitnesses(draft.prepared, signed, s.policy, registered, 2);
      const spent = signed.spent_hex.map(decodeOutput);
      for (const [i, input] of signedInputs(tx).entries()) {
        const signature = "signature" in input ? input.signature : input.sigs[0]!.signature;
        const hash = sighash(chainId(publicNetwork), tx, spent, i);
        assert.ok(ml_dsa65.verify(fromHex(signature), hash, fromHex(s.policy).subarray(2), { context: utf8("bombyx/v1/ml-dsa-65") }));
      }
    }
  }
});

test("timed spends enforce intent, ownership, network, unique inputs and signer lifetime", () => {
  const s = signer(randomBytes(64), 1);
  const to = "15".repeat(32);
  const mixed = [{ ...coins[0]!, unlock: 1 }, coins[1]!];
  const payer = { ...s, registered: true };
  const { prepared, intent } = payment(payer, mixed, to, 5000000n, 2n);
  const sign = () => s.signPayment(publicNetwork, prepared, intent);
  assert.throws(() => s.signPayment("bombyx-mainnet", prepared, intent));
  assert.throws(() => s.signPayment(publicNetwork, prepared, { ...intent, amount: 1n }));
  assert.throws(() => s.signPayment(publicNetwork, prepared, { ...intent, maxFee: intent.maxFee - 1n }));
  const other = toHex(encodeOutput({ value: coins[0]!.amount, lock: { type: "timed", address: to, unlock: "1" } }));
  assert.throws(() => s.signPayment(publicNetwork, { ...prepared, spent_hex: [other, prepared.spent_hex[1]!] }, intent));
  const wrongChange = payment({ ...payer, owner: "13".repeat(32) }, mixed, to, intent.amount, 2n);
  assert.throws(() => s.signPayment(publicNetwork, { ...wrongChange.prepared, spent_hex: prepared.spent_hex }, intent));
  const duplicate = payment(payer, [mixed[0]!, mixed[0]!], to, intent.amount, 2n);
  assert.throws(() => s.signPayment(publicNetwork, duplicate.prepared, intent));
  s.close();
  assert.throws(sign);
});

test("sweeps spend the full balance at the signed byte fee with or without registration", (t) => {
  const s = signer(randomBytes(64), 0);
  t.after(() => s.close());
  const to = "15".repeat(32);
  for (const registered of [false, true]) {
    const payer = { ...s, registered };
    const amount = sweepAmount(payer, coins, to, 2n);
    const draft = payment(payer, coins, to, amount, 2n);
    const signed = s.signPayment("bombyx-devnet", draft.prepared, draft.intent);
    const tx = checkWitnesses(draft.prepared, signed, s.policy, registered, coins.length);
    assert.equal(tx.kind, "transfer");
    assert.equal(tx.outputs.length, 1);
    assert.equal(amount + 2n * BigInt(signed.tx_hex.length / 2), 10000000n);
    assert.throws(() => payment(payer, coins, to, amount + 1n, 2n), /funds/);
  }
});

test("contract calls pay gas, deposit and bytes, then sign", () => {
  const s = signer(randomBytes(64), 2);
  const req = {
    program: "ab".repeat(32),
    accounts: [
      { id: "01".repeat(32), writable: false },
      { id: "02".repeat(32), writable: true },
    ],
    data: initAccountData("55".repeat(32)),
    deposit: { account: 1, amount: minBalance(HOLDING_LEN) },
    gasLimit: 5000000n,
  };
  const payer = { ...s, registered: false };
  for (const registered of [false, true]) {
    const draft = contractCall({ ...payer, registered }, coins, req, 2n);
    const signed = s.signCall("bombyx-devnet", draft.prepared, draft.intent);
    const checked = checkCall(signed, draft.intent);
    assert.equal(checked.locked, minBalance(HOLDING_LEN));
    assert.equal(checked.fee, draft.fee);
    assert.equal(draft.fee, req.gasLimit + 2n * BigInt(signed.tx_hex.length / 2));
    assert.equal(checked.changeAddress, s.owner);
    assert.equal(checkWitnesses(draft.prepared, signed, s.policy, registered, 2).kind, "call");
  }
  assert.throws(() => contractCall(payer, coins, { ...req, gasLimit: 0n }, 1n));
  assert.throws(() => contractCall(payer, coins, { ...req, deposit: { account: 2, amount: 1n } }, 1n));
  assert.throws(() => contractCall(payer, coins, { ...req, gasLimit: 20_000_000n }, 1n), /funds/);
  assert.equal(fitGas(1000), 11500n);
  assert.equal(fitGas(999_999_999), MAX_GAS);
  s.close();
});

test("BRC-1 accounts and instructions match the standard", () => {
  const program = "cd".repeat(32),
    mint = "ef".repeat(32),
    owner = "12".repeat(32);
  assert.equal(holdingId(program, mint, owner), pda(program, [utf8("acct"), fromHex(mint), fromHex(owner)]));
  assert.equal(transferData(1234567n), toHex(encodeInstruction(brc1, "transfer", { amount: 1234567n })));
  assert.equal(initAccountData(owner), toHex(encodeInstruction(brc1, "init_account", { owner })));
  const holding = "41" + mint + owner + "0100000000000080";
  assert.deepEqual(parseHolding(holding), { mint, holder: owner, amount: (1n << 63n) + 1n });
  assert.deepEqual(parseHolding(holding + "02000000"), { mint, holder: owner, amount: (1n << 63n) + 1n });
  assert.throws(() => parseHolding("4d" + holding.slice(2)));
  assert.deepEqual(parseMint("4d" + owner + "e803000000000000" + "06"), { authority: owner, supply: 1000n, decimals: 6 });
  assert.throws(() => parseMint("4d" + owner + "e803000000000000" + "13"));
  const decoded = decodeInstruction(brc1, toHex(encodeInstruction(brc1, "approve", { spender: owner, expected: 0n, amount: 9n })));
  assert.deepEqual(decoded, { instruction: "approve", args: [["spender", owner], ["expected", "0"], ["amount", "9"]] });
  assert.deepEqual(decodeInstruction(brc1, "ff"), { instruction: null, args: [] });
  assert.deepEqual(decodeInstruction(brc1, transferData(5n) + "00"), { instruction: "transfer", args: [] });
});

test("token units keep exact decimals", () => {
  assert.equal(formatUnits(1234567890n, 6), "1,234.56789");
  assert.equal(formatUnits(5n, 0), "5");
  assert.equal(formatUnits(5n, 18), "0.000000000000000005");
  assert.equal(parseUnits("1,234.56789", 6), 1234567890n);
  assert.equal(parseUnits(".5", 1), 5n);
  for (const bad of ["0", "1.0000001", "-1", "1e3", "", "18446744073709551616"])
    assert.throws(() => parseUnits(bad, bad === "1.0000001" ? 6 : 0), bad);
});

test("coins spent by unconfirmed transactions are held back for ten minutes", () => {
  const now = 1_000_000_000;
  const entry = (status: Sent["status"], time: number): Sent => ({
    txid: "aa".repeat(48),
    network: publicNetwork,
    rpc: defaults.rpc,
    address: "",
    time,
    status,
    kind: "payment",
    label: "",
    amount: "1",
    outpoints: ["21".repeat(48) + ":2"],
  });
  assert.equal(spendable(coins, [entry("pending", now - 1000)], now).length, 1);
  assert.equal(spendable(coins, [entry("pending", now - 11 * 60_000)], now).length, 2);
  assert.equal(spendable(coins, [entry("confirmed", now)], now).length, 2);
  const due = { ...coins[0]!, unlock: 1 };
  assert.deepEqual(spendable([due], [entry("pending", now)], now), []);
  assert.deepEqual(spendable([due], [entry("confirmed", now)], now), [due]);
});

test("signed explorer deltas retain atomic precision", () => {
  assert.equal(formatDelta("-125014734"), "−1.25014734");
  assert.equal(formatDelta("1"), "0.00000001");
  assert.throws(() => formatDelta("1e5"));
});

test("unlock rederives stored accounts whose address came from an older key scheme", async () => {
  const store: Record<string, any> = {};
  const writes: string[][] = [];
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: async () => ({ ...store }),
        set: async (v: Record<string, any>) => {
          writes.push(Object.keys(v));
          Object.assign(store, v);
        },
      },
    },
  };
  const seed = new Uint8Array(randomBytes(64));
  const vault = { next_index: 2 } as any;
  const fresh = [describeAccount(seed, 0, "Main"), describeAccount(seed, 1, "Savings")];
  assert.equal(await ensureAccounts(seed, vault, fresh, () => "x"), fresh);
  assert.equal(writes.length, 0);
  const stale: Account[] = [{ ...fresh[0]!, address: "dbx1qold", owner: "00".repeat(32) }, fresh[1]!];
  const fixed = await ensureAccounts(seed, vault, stale, () => "x");
  assert.deepEqual(fixed, fresh);
  assert.deepEqual(store.accounts, fresh);
  delete (globalThis as any).chrome;
});

test("due RPC outputs fund payments while explorer locks stay separate", () => {
  const locked = { ...coins[0]!, lock: "timed" as const, unlock_height: 90 };
  const nested = { ...coins[1]!, lock: { kind: "timed" as const, address: "owner", unlock_height: 100 } };
  const due = { ...coins[1]!, index: 1, unlock: 90 };
  const list = [...coins, due, locked, nested];
  assert.deepEqual(list.filter(isPayment), [...coins, due]);
  assert.deepEqual(spendable(list, []), [...coins, due]);
  assert.deepEqual(timedOutputs(list), [
    { amount: locked.amount, unlockHeight: 90 },
    { amount: nested.amount, unlockHeight: 100 },
  ]);
});

test("activity keeps only unspent timed outputs for the requested address and uses the transaction cursor", async (t) => {
  const output = { lock: "timed", address: "owner", value_atoms: "9007199254740993", unlock_height: 123 };
  const row = {
    txid: coins[0]!.txid, height: 20, delta_atoms: "1", contract: { program_id: SYSTEM_PROGRAMS.airdrop },
    outputs: [output, { ...output, spent_by: coins[1]!.txid }, { ...output, address: "other" }, { ...output, lock: "pay" }],
  };
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/api/transactions");
    assert.equal(url.searchParams.get("address"), "owner");
    assert.equal(url.searchParams.get("cursor"), "21-2");
    return Response.json({ address: "owner", transactions: [row], next_cursor: "20-1" });
  });
  const page = await history(defaults, "owner", "21-2");
  assert.equal(page.next_cursor, "20-1");
  assert.equal(systemProgram(page.transactions[0]!.program), "System: Airdrop");
  assert.deepEqual(page.transactions[0]!.timed, [{ amount: output.value_atoms, unlockHeight: 123 }]);
});

test("approvals identify system programs without an IDL and decode both escrow take amounts", async (t) => {
  const escrow = JSON.parse(readFileSync("../chain/contracts/standards/escrow/escrow.idl.json", "utf8"));
  let idl: unknown = null;
  t.mock.method(globalThis, "fetch", async () => Response.json({ idl }));
  for (const [key, name] of Object.entries({ brc1: "BRC-1", multisig: "Multisig", escrow: "Escrow", airdrop: "Airdrop", wbomx: "WBOMX" })) {
    const program = SYSTEM_PROGRAMS[key as keyof typeof SYSTEM_PROGRAMS];
    assert.equal((await describeCall(defaults, program, "")).name, "System: " + name);
  }
  assert.equal(systemProgram("ff".repeat(32)), undefined);
  idl = escrow;
  const data = toHex(encodeInstruction(parseIdl(JSON.stringify(escrow)), "take", { give_amount: 5n, want_amount: 8n }));
  const decoded = await describeCall(defaults, SYSTEM_PROGRAMS.escrow, data);
  assert.equal(decoded.name, "System: Escrow");
  assert.deepEqual(decoded.args, [["give_amount", "5"], ["want_amount", "8"]]);
});

test("approvals recognize loaderId natively and flag static system-program/writable risks despite benign simulation", async () => {
  const loader = loaderId();
  assert.equal(systemProgram(loader), "System: Program Loader");
  const targetProg = "ab".repeat(32);
  const newAuth = "cd".repeat(32);
  const setAuth = await describeCall(defaults, loader, "01" + targetProg + "01" + newAuth);
  assert.equal(setAuth.name, "System: Program Loader");
  assert.equal(setAuth.instruction, "set_authority");
  assert.deepEqual(setAuth.args, [["target_program", targetProg], ["new_authority", newAuth]]);

  const renounce = await describeCall(defaults, loader, "01" + targetProg + "00");
  assert.equal(renounce.instruction, "set_authority");
  assert.deepEqual(renounce.args, [["target_program", targetProg], ["new_authority", "RENOUNCE (permanent)"]]);

  const setIdl = await describeCall(defaults, loader, "00" + targetProg + "7b7d");
  assert.equal(setIdl.instruction, "set_idl");
  assert.deepEqual(setIdl.args, [["target_program", targetProg], ["idl_bytes", "2"]]);

  const owner = "11".repeat(32);
  const evilProg = "ee".repeat(32);
  const emptySim = {
    tip: "00".repeat(48),
    height: 1,
    ok: true,
    exit_code: 0,
    gas_used: 1000,
    error: null,
    return_hex: "",
    logs_hex: [],
    changed_accounts: [],
    log_programs: [],
    withdrawals: [],
    appended: [],
  };
  const risks = callRiskSummary(owner, evilProg, emptySim, [
    { id: SYSTEM_PROGRAMS.brc1, writable: false },
    { id: "22".repeat(32), writable: true },
  ]);
  assert.deepEqual(risks.cpiSystemPrograms, ["System: BRC-1"]);
  assert.equal(risks.isLoaderCall, false);
  const loaderRisks = callRiskSummary(owner, loader, emptySim, []);
  assert.equal(loaderRisks.isLoaderCall, true);

  const metaId = "33".repeat(32);
  const fakeRpc = {
    getAccount: async (id: string) => (id === metaId ? { owner: loader, balance: "1", data_hex: "", executable: false } : null),
  } as any;
  const staticRisks = await staticWritableRisks(fakeRpc, owner, evilProg, [{ id: metaId, writable: true }]);
  assert.deepEqual(staticRisks, [{ id: metaId, label: "Program metadata / authority" }]);

  // v0.8 LoaderV2 human-readable signing previews
  const bufTag = "cd".repeat(32);
  const up = await describeCall(defaults, loader, "02" + targetProg + "0061736d");
  assert.equal(up.instruction, "upgrade");
  assert.deepEqual(up.args, [["target_program", targetProg], ["bytecode_bytes", "4"]]);

  const wb = await describeCall(defaults, loader, "03" + bufTag + "10000000" + "aabbcc");
  assert.equal(wb.instruction, "write_buffer");
  assert.deepEqual(wb.args, [["buffer_tag", bufTag], ["offset", "16"], ["chunk_bytes", "3"]]);
  // Empty 0-byte write_buffer chunk must NOT decode as valid write_buffer (matches on-chain LoaderIx::decode).
  const wbEmpty = await describeCall(defaults, loader, "03" + bufTag + "00000000");
  assert.equal(wbEmpty.instruction, null);

  const upBuf = await describeCall(defaults, loader, "04" + targetProg + bufTag);
  assert.equal(upBuf.instruction, "upgrade_from_buffer");
  assert.deepEqual(upBuf.args, [["target_program", targetProg], ["buffer_tag", bufTag]]);

  const closeProg = await describeCall(defaults, loader, "05" + targetProg);
  assert.equal(closeProg.instruction, "close_program");
  assert.deepEqual(closeProg.args, [["target_program", targetProg]]);

  const closeBuf = await describeCall(defaults, loader, "06" + bufTag);
  assert.equal(closeBuf.instruction, "close_buffer");
  assert.deepEqual(closeBuf.args, [["buffer_tag", bufTag]]);

  // RBF fee bump, priority fee recommendation + hard fee ceiling, and Protected Send fail-closed behavior
  assert.equal(bumpFeeRate(1n), 2n);
  assert.equal(bumpFeeRate(10n), 12n);
  assert.equal(bumpFeeRate(100n), 115n);
  assert.throws(() => bumpFeeRate(100_000n), /feeRateLimit/);

  const mockChain = {
    rpc: {
      estimateFee: async () => ({ atoms_per_byte: 2, blocks: 3 }),
      getRecentPriorityFees: async () => ({ byte_fee_p50: 4, byte_fee_p90: 9 }),
      sendProtectedTx: async () => "aa".repeat(48),
      sendRawTx: async () => "bb".repeat(48),
    },
  } as any;
  assert.equal(await rate(mockChain, "standard"), 4n);
  assert.equal(await rate(mockChain, "fast"), 9n);
  assert.equal(await submit(mockChain, { tx_hex: "00", txid: "aa".repeat(48) }, { protected: true }), "aa".repeat(48));

  // Rogue RPC returning astronomical fee rate must be rejected rather than silently draining wallet.
  const rogueFeeChain = {
    rpc: {
      estimateFee: async () => ({ atoms_per_byte: 2, blocks: 3 }),
      getRecentPriorityFees: async () => ({ byte_fee_p50: 10_000_000_000, byte_fee_p90: 10_000_000_000 }),
    },
  } as any;
  await assert.rejects(() => rate(rogueFeeChain, "fast"), /feeRateLimit/);

  // Protected Send must FAIL CLOSED on transient/network errors (never leak to public mempool).
  const transientChain = {
    rpc: {
      sendProtectedTx: async () => { throw new Error("502 upstream"); },
      sendRawTx: async () => { throw new Error("must not be called"); },
    },
  } as any;
  await assert.rejects(() => submit(transientChain, { tx_hex: "00", txid: "bb".repeat(48) }, { protected: true, allowPublicFallback: true }), /502/);

  // Explicit opt-in fallback ONLY on RpcCode.METHOD_NOT_FOUND (-32601).
  const legacyV07Chain = {
    rpc: {
      sendProtectedTx: async () => { throw new RpcError(RpcCode.METHOD_NOT_FOUND, "method not found"); },
      sendRawTx: async () => "bb".repeat(48),
    },
  } as any;
  await assert.rejects(() => submit(legacyV07Chain, { tx_hex: "00", txid: "bb".repeat(48) }, { protected: true }));
  assert.equal(await submit(legacyV07Chain, { tx_hex: "00", txid: "bb".repeat(48) }, { protected: true, allowPublicFallback: true }), "bb".repeat(48));
});
