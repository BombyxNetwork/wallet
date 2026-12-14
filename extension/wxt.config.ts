import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  manifest: {
    name: "Bombyx Wallet",
    description: "Manage BOMX, receive payments and approve requests from connected sites.",
    permissions: ["storage"],
    host_permissions: ["https://rpc.devnet.bombyx.network/*", "https://explorer.devnet.bombyx.network/*"],
    optional_host_permissions: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'",
    },
    action: { default_title: "Bombyx Wallet" },
  },
});
