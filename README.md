<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/logo-dark.svg">
  <img src="assets/readme/logo-light.svg" width="96" height="96" alt="Bombyx logo">
</picture>

<h1>Bombyx Wallet</h1>

**A post-quantum wallet for BOMX, tokens and Bombyx apps.**

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/bpaooofancemenbpfpoelajbpoffmgip?label=chrome%20web%20store&color=4285f4)](https://chromewebstore.google.com/detail/bombyx-wallet/bpaooofancemenbpfpoelajbpoffmgip) [![Manifest V3](https://img.shields.io/badge/manifest-v3-34a853.svg)](extension/) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

[**Install from Chrome Web Store**](https://chromewebstore.google.com/detail/bombyx-wallet/bpaooofancemenbpfpoelajbpoffmgip) · [Wallet guide](https://docs.bombyx.network/guides/wallet) · [App integration](https://developers.bombyx.network/sdks)

</div>

## Why Bombyx Wallet

<table>
<tr><td width="50%" valign="top"><b>Post-quantum keys</b><br>Accounts sign with ML-DSA-87 and restore from a 24-word recovery phrase.</td><td width="50%" valign="top"><b>BOMX and tokens</b><br>Send and receive BOMX and BRC-1 tokens, and review every transaction before signing.</td></tr>
<tr><td width="50%" valign="top"><b>Built for apps</b><br>Sites talk to the wallet through <code>window.bombyx</code>; connecting and signing need your approval.</td><td width="50%" valign="top"><b>Local too</b><br>The same interface runs from <code>bombyxd wallet serve</code>, with keys kept in the local wallet process.</td></tr>
</table>

## Get started

<table>
<tr><th width="50%">Install</th><th width="50%">Connect an app</th></tr>
<tr><td valign="top">

Add [Bombyx Wallet](https://chromewebstore.google.com/detail/bombyx-wallet/bpaooofancemenbpfpoelajbpoffmgip) from the Chrome Web Store. The setup page opens on first install.

</td><td valign="top">

```js
const address = await window.bombyx.connect();
const network = await window.bombyx.getNetwork();
```

</td></tr>
</table>

## Build from source

```sh
git clone --recurse-submodules https://github.com/BombyxNetwork/wallet.git
cd wallet
npm --prefix sdk/ts ci
npm --prefix extension ci && npm --prefix extension run build
```

| Directory | Contents |
| --- | --- |
| [extension](extension/) | Bombyx Wallet browser extension |
| [wallet](wallet/) | Wallet interface served by `bombyxd wallet serve` |
| `sdk` | Submodule: the [Bombyx SDK](https://github.com/BombyxNetwork/sdk) |

## License

Licensed under the [Apache License 2.0](LICENSE).
