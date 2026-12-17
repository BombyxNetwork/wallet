import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const popup = '../extension/entrypoints/popup';
const assets = '../extension/public';
await mkdir('public/preview', { recursive: true });
for (const name of ['bombyx.svg', 'silk.svg', 'fonts']) {
  await cp(assets + '/' + name, 'public/' + name, { recursive: true });
}
const result = await build({
  entryPoints: ['scripts/preview.jsx', popup + '/tokens.css', popup + '/popup.css'],
  outdir: 'public/preview',
  entryNames: '[name]',
  jsx: 'automatic',
  bundle: true,
  minify: true,
  metafile: true,
  legalComments: 'none',
  external: ['/silk.svg', '/fonts/*'],
  alias: {
    '@bombyx/sdk': resolve('scripts/preview-sdk.mjs'),
    ...Object.fromEntries(['react', 'react-dom', 'react-i18next', 'i18next', 'uqr', '@noble/hashes']
      .map(name => [name, resolve('node_modules', name)])),
  },
  plugins: [{
    name: 'preview-only',
    setup(builder) {
      builder.onResolve({ filter: /^\.\.\/(App|wallet)$|^\.\.\/\.\.\/\.\.\/lib\/(network|keyring)$/ },
        () => ({ path: resolve('scripts/preview-state.jsx') }));
      builder.onResolve({ filter: /^\.\/network$|^\.\.\/\.\.\/\.\.\/lib\/(build|ops|i18n)$/ },
        ({ path }) => ({ path, external: true, sideEffects: false }));
    },
  }],
});
if (result.metafile.outputs['public/preview/preview.js'].imports.length) {
  throw Error('The preview must not depend on external wallet modules.');
}
