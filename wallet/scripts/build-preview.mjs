import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const popup = '../extension/entrypoints/popup';
const assets = '../extension/public';
await mkdir('public/preview', { recursive: true });
for (const name of ['bombyx.svg', 'silk.svg', 'fonts']) {
  await cp(assets + '/' + name, 'public/' + name, { recursive: true });
}
await build({
  entryPoints: ['scripts/preview.jsx', popup + '/tokens.css', popup + '/popup.css'],
  outdir: 'public/preview',
  entryNames: '[name]',
  jsx: 'automatic',
  bundle: true,
  minify: true,
  legalComments: 'none',
  external: ['/silk.svg', '/fonts/*'],
  alias: {
    '@bombyx/sdk': resolve('../sdk/ts/src/http.ts'),
    ...Object.fromEntries(['react', 'react-dom', 'react-i18next', 'i18next', 'i18next-browser-languagedetector', 'uqr', '@noble/hashes']
      .map(name => [name, resolve('node_modules', name)])),
  },
});
