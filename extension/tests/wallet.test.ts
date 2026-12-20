import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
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
  decodeTx,
} from "@bombyx/sdk";
import { action, allowed } from "../lib/provider";
import { endpoint, formatDelta, publicNetwork, normalize, defaults, rpcClient } from "../lib/network";
import { payment, contractCall, fitFuel, MAX_FUEL } from "../lib/build";
import { seal, reveal, reseal, unlockSeed, signer } from "../lib/vault";
import { spendable, type Sent } from "../lib/keyring";
import { holdingId, parseHolding, parseMint, formatUnits, parseUnits, transferData, initAccountData, tokenTransfer, HOLDING_LEN } from "../lib/tokens";
import { decodeInstruction, quotePayment } from "../lib/ops";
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
    { ...call, fuelLimit: "1000000001" },
    { ...call, network: "Bombyx Devnet" },
    { method: "export" },
  ])
    assert.throws(() => action(m), JSON.stringify(m).slice(0, 60));
  assert.deepEqual(action({ ...call, deposit: { account: 0, amountAtoms: "5" }, network: publicNetwork }), {
    ...call,
    deposit: { account: 0, amountAtoms: "5" },
    fuelLimit: null,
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
  const chain = { rpc, network: publicNetwork, height: 1 };
  const token = { program: "16".repeat(32), mint: "17".repeat(32) };
  const account = { id, owner: token.program, balance: "0", data_hex: "", executable: false };
  const pay = () => quotePayment(chain, s, [], address, 50000n);
  const transfer = () => tokenTransfer(rpc, token, s.owner, address, 1n);
  rpc.getUtxos = async () => coins;
  rpc.estimateFee = async () => ({ atoms_per_byte: 1, blocks: 6 });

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
    assert.equal((await pay()).intent.to, id);
  });
  await t.test("failed RPC lookups block both transfers", async () => {
    rpc.getAccount = async () => { throw Error("offline"); };
    await assert.rejects(pay, { message: "rpc" });
    await assert.rejects(transfer, { message: "rpc" });
  });
});

test("payments converge on the byte fee and return change to the signer", () => {
  const s = signer(randomBytes(64), 0);
  const draft = payment(s, coins, "15".repeat(32), 50000n, 3n);
  const signed = s.signPayment("bombyx-devnet", draft.prepared, draft.intent);
  assert.equal(checkPayment(signed, draft.intent).changeAddress, s.owner);
  assert.equal(draft.fee, 3n * BigInt(signed.tx_hex.length / 2));
  assert.deepEqual(draft.outpoints, ["21".repeat(48) + ":2"]);
  assert.equal(payment(s, coins, "15".repeat(32), 5000000n, 1n).prepared.spent_hex.length, 2);
  assert.throws(() => payment(s, coins, s.address, 1n, 1n));
  assert.throws(() => payment(s, coins, "15".repeat(32), 10000000n, 1n), /funds/);
  assert.throws(() => payment(s, coins, "15".repeat(32), 50000n, 0n));
  s.close();
});

test("contract calls pay fuel, deposit and bytes, then sign", () => {
  const s = signer(randomBytes(64), 2);
  const req = {
    program: "ab".repeat(32),
    accounts: [
      { id: "01".repeat(32), writable: false },
      { id: "02".repeat(32), writable: true },
    ],
    data: initAccountData("55".repeat(32)),
    deposit: { account: 1, amount: minBalance(HOLDING_LEN) },
    fuelLimit: 40000n,
  };
  const draft = contractCall(s, coins, req, 2n);
  const signed = s.signCall("bombyx-devnet", draft.prepared, draft.intent);
  const checked = checkCall(signed, draft.intent);
  assert.equal(checked.locked, minBalance(HOLDING_LEN));
  assert.equal(checked.fee, draft.fee);
  assert.equal(draft.fee, 40000n + 2n * BigInt(signed.tx_hex.length / 2));
  assert.equal(checked.changeAddress, s.owner);
  assert.equal(decodeTx(signed.tx_hex).kind, "call");
  assert.throws(() => contractCall(s, coins, { ...req, fuelLimit: 0n }, 1n));
  assert.throws(() => contractCall(s, coins, { ...req, deposit: { account: 2, amount: 1n } }, 1n));
  assert.throws(() => contractCall(s, coins, { ...req, fuelLimit: 20_000_000n }, 1n), /funds/);
  assert.equal(fitFuel(1000), 11500n);
  assert.equal(fitFuel(999_999_999), MAX_FUEL);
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
});

test("signed explorer deltas retain atomic precision", () => {
  assert.equal(formatDelta("-125014734"), "−1.25014734");
  assert.equal(formatDelta("1"), "0.00000001");
  assert.throws(() => formatDelta("1e5"));
});
