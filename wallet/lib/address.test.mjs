import test from 'node:test';
import assert from 'node:assert/strict';
import { bech32m } from '@scure/base';
import { isPreviewAddress } from './address.mjs';

test('preview accepts only 32-byte IDs or a matching checksummed address', () => {
  const words = [0, ...bech32m.toWords(new Uint8Array(32).fill(7))];
  const address = bech32m.encode('dbx', words);
  assert.ok(isPreviewAddress(address));
  assert.ok(isPreviewAddress('aa'.repeat(32)));
  for (const value of [address.slice(0,-1) + (address.endsWith('q') ? 'p' : 'q'), 'ff'.repeat(48),
    bech32m.encode('bx', words), bech32m.encode('tbx', words), '', undefined]) {
    assert.equal(isPreviewAddress(value), false);
  }
});
