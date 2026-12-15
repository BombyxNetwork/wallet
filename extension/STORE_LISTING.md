# Bombyx Wallet — Chrome Web Store listing

## Store listing

**Name:** Bombyx Wallet

**Summary (132 characters max):**
Post-quantum wallet for Bombyx. Send and receive BOMX and tokens, review contract calls and connect to Bombyx apps.

**Category:** Tools

**Language:** English (the extension itself is available in eight languages)

**Description:**

Bombyx Wallet keeps your BOMX and Bombyx tokens in your browser and connects you to apps built on Bombyx.

Create a wallet or restore one with your 24 recovery words. Keys use ML-DSA-87 post-quantum signatures, and the recovery words are encrypted on your device with your password.

What you can do:
• See your BOMX balance, BRC-1 token holdings and recent activity.
• Send BOMX and tokens. Every transfer shows the full recipient address, the exact amount and the network fee before you confirm. If the recipient has no account for a token yet, the wallet creates it for you.
• Receive with a QR code.
• Add several accounts from the same recovery words and give them names.
• Connect to Bombyx apps. Each site sees only the account you choose, and you can disconnect it at any time.
• Review contract calls before you sign. The wallet simulates each call, shows the program, the decoded instruction and how your token balances change, and blocks calls that would fail.
• Sign messages for sign-in, with the requesting site shown on every request.
• Set the auto-lock time, change your password, view your recovery words and choose your own node.

Available in English, Simplified Chinese, Traditional Chinese, Japanese, Korean, Spanish, Portuguese and French.

**Screenshots (1280 × 800):** `store/1-home.png`, `store/2-review.png`, `store/3-contract.png`, `store/4-connect.png`, `store/5-activity.png`

**Small promo tile (440 × 280):** `store/promo-440x280.png`

**Icon (128 × 128):** `public/icon/128.png`

**Website:** https://bombyx.network

**Support:** https://docs.bombyx.network/guides/wallet

## Privacy practices

**Single purpose:**
Bombyx Wallet is a cryptocurrency wallet for the Bombyx network. It manages the user's keys, shows balances and activity, signs and submits transactions, and lets websites request the user's approval for Bombyx signatures.

**Permission justification:**

| Permission | Justification |
| --- | --- |
| `storage` | Stores the password-encrypted wallet, account names, network settings, connected sites and recent transaction references on the device. While unlocked, the decrypted seed is kept in session storage, which is held in memory and cleared when the browser closes. |
| `alarms` | Locks the wallet automatically after the inactivity period the user selects. |
| Host permission `https://rpc.devnet.bombyx.network/*` | The default Bombyx node. Reads balances and fees and submits signed transactions. |
| Host permission `https://explorer-api.devnet.bombyx.network/*` | The default Bombyx explorer API. Reads transaction history and token holdings. |
| Optional host permissions (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`) | Requested at runtime only when the user enters a custom node or explorer, and only for those hosts. |
| Content scripts on `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` | Adds the `window.bombyx` interface so Bombyx apps can ask the user to connect or sign. The scripts read no page content. Nothing is shared with a site until the user approves it in the wallet window. |

**Remote code:** No. All code is included in the package.

**Data usage (select):**
- Financial and payment information: public addresses, transaction IDs and signed transactions are sent to the node and explorer the user selects in order to show balances and submit transfers.

Do not select personally identifiable information, health, authentication information, personal communications, location, web history, user activity or website content. The password and recovery words never leave the device.

**Certifications:** check all three — data is not sold to third parties, not used or transferred for purposes unrelated to the single purpose, and not used to determine creditworthiness or for lending.

**Privacy policy URL:** https://bombyx.network/privacy

## Distribution

**Visibility:** Public. **Regions:** All regions.

## Package

Build from the repository root:

```sh
npm --prefix sdk/ts ci
npm --prefix extension ci
npm --prefix extension run zip
```

Upload `extension/.output/bombyx-wallet-<version>-chrome.zip`.
