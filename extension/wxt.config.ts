import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  zip: { artifactTemplate: "bombyx-wallet-{{version}}-{{browser}}.zip" },
  manifest: {
    name: "Bombyx Wallet",
    description: "Post-quantum wallet for Bombyx. Send and receive BOMX and tokens, and connect to Bombyx apps.",
    permissions: ["storage", "alarms"],
    host_permissions: [
      "https://rpc.devnet.bombyx.network/*",
      "https://explorer-api.devnet.bombyx.network/*",
    ],
    optional_host_permissions: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'",
    },
    action: { default_title: "Bombyx Wallet" },
  },
});
