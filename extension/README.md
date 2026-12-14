# Bombyx Wallet

The WXT and React 19 popup uses the wallet frame, controls, icons, fonts and recovery grid from poolsmarkets revision e897f5d. It supports one Bombyx account and BOMX payments.

## Build and load

Use Node.js 22.13 or later. Run these commands from the repository root.

```sh
npm --prefix sdk/ts ci
npm --prefix extension ci
npm --prefix extension run build
npm --prefix extension run typecheck
npm --prefix extension test
```

In Chrome, open chrome://extensions, enable Developer mode and load the unpacked directory `extension/.output/chrome-mv3`. Pin the extension. Create a wallet and record the 24 words in order, or import a 24-word English phrase without an additional BIP39 passphrase. The local password must have at least 12 characters. The wallet uses account 0 and index 0.

Settings lets you select a language, view the recovery words after entering the password again, and configure the RPC and explorer. The default RPC is read-only. To send, select a trusted RPC that accepts `sendrawtx`. Custom endpoints must use HTTPS or loopback HTTP. Do not include credentials. Only the dev address class is enabled. Use an explorer indexing the same chain with the `/api/address/{address}` history endpoint.

## Website interface

Top-level HTTPS and loopback pages can use `window.bombyx`. All methods return promises. A connection belongs to one document. Grants and pending requests use trusted browser session storage, scoped to tab, document and origin. Restarting the worker preserves the active session. Navigation, tab closure, explicit lock, a network change or ending the browser session revokes access. A new request can be made after the previous request has finished.

| Method | Result |
| --- | --- |
| `connect()` | Requests address disclosure and returns the approved Bech32m address. |
| `getAddress()` | Returns the address for a connected page. |
| `signMessage(text)` | Requests confirmation of plain UTF-8 text up to 4096 bytes and returns network, origin, address, policy and signature. |
| `signTransaction({ to, amountAtoms })` | Requests confirmation of a BOMX transfer. Supply a dbx address and a positive decimal integer string in atoms. Returns network, address, tx_hex, txid and spent_hex. The caller handles broadcast. |

Each signature requires a separate popup, password and explicit approval. Dismissing, rejecting or exceeding two minutes cancels the request. Use `verifyMessage(expectedNetwork, expectedOrigin, exactText, expectedAddress, proof)` with independent expectations. Never take the expected network from the returned proof. Text uses exact UTF-8 bytes. Include a fresh challenge in authentication messages and consume it once. The provider does not sign arbitrary bytes.

## Storage and review

The popup calls `@bombyx/sdk/signing` for mnemonic, derivation and ML-DSA-87 operations. The extension stores a version 1 Rust-compatible keystore in trusted local storage. Argon2id uses 256 MiB, three iterations and one lane. XChaCha20-Poly1305 encrypts entropy and seed. The version 1 AAD includes the dev network number 2 as a little-endian u32. Passwords use UTF-8 without normalization. Unlock also checks that the words recover the stored seed without a passphrase. The popup closes its signer when it locks or unloads. JavaScript cannot guarantee erasure of string copies. Public endpoint settings, the last payment reference and language preference persist separately. If submission is uncertain, check the recorded transaction before sending again.

Review the keystore, SDK signing domains (including the new `bombyx/v1/dapp-message` convention) and document grants together before merging.
