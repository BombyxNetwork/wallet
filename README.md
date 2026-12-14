# Bombyx wallet

| Directory | Contents |
| --- | --- |
| [extension](extension/) | Bombyx Wallet browser extension |
| [wallet](wallet/) | Wallet interface served by `bombyxd wallet serve` and the extension preview |
| `sdk` | Submodule: the [Bombyx SDK](https://github.com/BombyxNetwork/sdk) |

```sh
git clone --recurse-submodules https://github.com/BombyxNetwork/wallet.git
cd wallet
npm --prefix sdk/ts ci
npm --prefix extension ci && npm --prefix extension run build
```

Read the [wallet guide](https://docs.bombyx.network/guides/wallet).

## License

Licensed under the [Apache License 2.0](LICENSE).
