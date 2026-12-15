# Bombyx Wallet

Browser wallet for Bombyx: accounts, BOMX and BRC-1 tokens, activity, and the `window.bombyx` interface for apps.

## Build and load

Use Node.js 22.13 or later. From the repository root:

```sh
npm --prefix sdk/ts ci
npm --prefix extension ci
npm --prefix extension run build
```

In Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select `extension/.output/chrome-mv3`. The setup page opens on first install.

## Website interface

Pages served over HTTPS, `http://localhost` and `http://127.0.0.1` can use `window.bombyx`. Every method returns a promise. The wallet answers one request per page at a time; a request waiting for approval expires after five minutes.

| Method | Approval | Result |
| --- | --- | --- |
| `connect()` | First time per site | Address of the account the user chose for this site |
| `getAddress()` | No | Connected address, or an error before `connect` |
| `getNetwork()` | No | Network name, for example `bombyx-devnet-pouw` |
| `disconnect()` | No | `true` if the site was connected |
| `signMessage(text)` | Yes | `{network, origin, address, policy, signature}` |
| `signTransaction({to, amountAtoms, network?})` | Yes | `{network, address, tx_hex, txid, spent_hex}` |
| `sendTransaction({to, amountAtoms, network?})` | Yes | `{network, address, txid}` after the wallet submits it |
| `signContractCall(call)` | Yes | `{network, address, tx_hex, txid, spent_hex}` |
| `sendContractCall(call)` | Yes | `{network, address, txid}` after the wallet submits it |
| `on("disconnect", fn)`, `off("disconnect", fn)` | — | Called when the user disconnects the site, resets the wallet or removes the account |

`amountAtoms` is a positive decimal string in atoms (1 BOMX = 100 000 000 atoms). `network`, when given, must equal the wallet's network or the request is refused.

A contract call is `{program, accounts: [{id, writable}], data, deposit?, fuelLimit?, network?}`. `program` and account IDs are 64 lowercase hex digits, `data` is lowercase hex instruction data, `deposit` is `{account, amountAtoms}` with `account` an index into `accounts`, and `fuelLimit` is a decimal string. Without `fuelLimit`, the wallet simulates the call and uses 1.5 × the fuel used plus 10 000. The connected account is the only signer and receives the change. The user sees the program, the instruction decoded from the program's published IDL, the simulation result and the change in their own BRC-1 balances. Calls that fail in simulation cannot be approved.

Messages are plain UTF-8 text up to 4096 bytes, without control or bidirectional formatting characters. Verify a message proof with `verifyMessage(expectedNetwork, expectedOrigin, exactText, expectedAddress, proof)` from `@bombyx/sdk/signing`, using your own expected values rather than those in the proof. Include a fresh, single-use nonce in sign-in messages.

```js
const address = await window.bombyx.connect();
const { txid } = await window.bombyx.sendTransaction({ to: "dbx1…", amountAtoms: "125000000" });
window.bombyx.on("disconnect", () => location.reload());
```

## Keys and storage

The wallet uses `@bombyx/sdk/signing` for recovery words, key derivation and ML-DSA-87 signatures. Account *n* is derived at account 0, index *n*. The keystore is the same version 1 format as the `bombyxd wallet` command line: Argon2id (256 MiB, three passes, one lane) and XChaCha20-Poly1305. Its `next_index` follows the number of accounts, so `bombyxd wallet list` shows the same addresses.

Local storage holds the encrypted keystore, account names and addresses, network settings, connected sites and recent transaction references. While the wallet is unlocked, the seed is kept in session storage, which is in memory and cleared when the browser closes or the wallet locks. Coins spent by a submitted transaction are held back from new transfers until it confirms or ten minutes pass.

## Tests

```sh
npm --prefix extension run typecheck
npm --prefix extension test
```
