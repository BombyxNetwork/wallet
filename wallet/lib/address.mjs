import { bech32m } from '@scure/base';

export function isPreviewAddress(address) {
  if (typeof address !== 'string') return false;
  if (/^[0-9a-f]{64}$/i.test(address)) return true;
  if (address.length !== 63) return false;
  const decoded = bech32m.decodeUnsafe(address);
  if (!decoded || decoded.prefix !== 'dbx' || decoded.words[0] !== 0) return false;
  return bech32m.fromWordsUnsafe(decoded.words.slice(1))?.length === 32;
}
