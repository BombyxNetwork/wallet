import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { recoveryWords } from "@bombyx/sdk/signing";
import { checkPayment } from "@bombyx/sdk";
import { action, allowed } from "../lib/provider";
import { endpoint, payment, formatDelta } from "../lib/network";
import { seal, reveal, unlock } from "../lib/vault";
import { resources } from "../lib/i18n";
test("eight complete language bundles", () => {
  assert.equal(Object.keys(resources).length, 8);
  for (const v of Object.values(resources)) {
    assert.deepEqual(Object.keys(v.translation), Object.keys(resources.en.translation));
    assert.ok(Object.values(v.translation).every(Boolean));
  }
});
test("only explicit origins, plain messages and exact amount strings", () => {
  assert.ok(allowed("https://example.org"));
  for (const url of ["https://example.org/path", "http://example.org", "null", "data:,1"])
    assert.equal(allowed(url), false);
  for (const url of ["https://user:pass@example.org/", "http://example.org", "file:///test"])
    assert.throws(() => endpoint(url));
  for (const m of [
    { method: "signMessage", message: "a\u202eb" },
    { method: "signTransaction", to: "dbx1" + "q".repeat(59), amountAtoms: 1 },
    { method: "export" },
  ])
    assert.throws(() => action(m));
});
test("vault roundtrip, tampering, fee and change", async () => {
  const words = recoveryWords(),
    pw = randomBytes(20).toString("hex");
  const vault = await seal(words, pw);
  assert.equal(await reveal(vault, pw), words);
  await assert.rejects(unlock(vault, pw + "x"));
  await assert.rejects(unlock({ ...vault, kdf: { ...vault.kdf, t: 1 } }, pw));
  await assert.rejects(unlock({ ...vault, cipher: { ...vault.cipher, nonce: "00".repeat(24) } }, pw));
  const signer = await unlock(vault, pw);
  const coins = [
    { amount: "5000000", txid: "21".repeat(48), index: 2, coinbase: false, mining_height: 3 },
    { amount: "5000000", txid: "22".repeat(48), index: 0, coinbase: true, mining_height: 501 },
  ];
  const draft = payment(signer, coins, "15".repeat(32), "50000");
  const signed = signer.signPayment("bombyx-devnet", draft.prepared, draft.intent);
  assert.equal(checkPayment(signed, draft.intent).changeAddress, signer.owner);
  assert.equal(draft.fee, BigInt(signed.tx_hex.length));
  assert.equal(payment(signer, coins, "15".repeat(32), "5000000").prepared.spent_hex.length, 2);
  assert.throws(() => payment(signer, coins, signer.address, "1"));
  assert.throws(() => payment(signer, coins, "15".repeat(32), "10000000"));
  signer.close();
});

test("signed explorer deltas retain atomic precision", () => {
  assert.equal(formatDelta("-125014734"), "−1.25014734");
  assert.equal(formatDelta("1"), "0.00000001");
  assert.throws(() => formatDelta("1e5"));
});
