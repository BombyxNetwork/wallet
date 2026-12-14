import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../public/wallet.html', import.meta.url), 'utf8');
for (const [index, match] of [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].entries()) {
  new vm.Script(match[1], { filename: `wallet-script-${index}.js` });
}
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
if (new Set(ids).size !== ids.length) throw new Error('Duplicate HTML IDs');
for (const match of html.matchAll(/\$\("([^"]+)"\)/g)) {
  if (!ids.includes(match[1])) throw new Error(`Missing HTML ID: ${match[1]}`);
}
console.log('Wallet inline scripts parse and literal DOM references resolve.');
