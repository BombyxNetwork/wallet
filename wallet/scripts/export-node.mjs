import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
const node = new URL('../../chain/crates/bombyxd/', import.meta.url);
if (existsSync(node)) {
  const destination = new URL('wallet-ui/', node);
  mkdirSync(destination, { recursive: true });
  copyFileSync(new URL('../public/wallet.html', import.meta.url), new URL('index.html', destination));
}
