type Pairing = {
  id: string;
  address: string;
  index: number;
  gateway: string;
  cap: string;
  spent: string;
  expires_in_secs: number;
  orders: number;
};
type Preview = {
  locked: boolean;
  newAddress: boolean;
  payment?: { id: string; expires: number };
  action?: { id: string; path: string; expires: number; preview: unknown };
  pairings: Pairing[];
  pending: boolean;
};

type Entry = { peer: string; expires: number; state: Preview };
const shared = globalThis as typeof globalThis & { walletPreviews?: Map<string, Entry> };
const previews = (shared.walletPreviews ??= new Map<string, Entry>());

export function issuePreview(peer: string) {
  const now = Date.now();
  let active = 0;
  for (const [key, item] of previews) {
    if (item.expires <= now) previews.delete(key);
    else if (item.peer === peer) active++;
  }
  if (active >= 12) return null;
  while (previews.size >= 256) {
    const oldest = previews.keys().next().value;
    if (oldest === undefined) break;
    previews.delete(oldest);
  }
  const token = `design-preview-${crypto.randomUUID()}`;
  previews.set('Bearer ' + token, {
    peer,
    expires: now + 15 * 60_000,
    state: { locked: false, newAddress: false, pairings: [], pending: true },
  });
  return token;
}

export function session(request: Request) {
  const token = request.headers.get('authorization');
  if (!token) return null;
  const item = previews.get(token);
  if (!item) return null;
  if (item.expires <= Date.now()) {
    previews.delete(token);
    return null;
  }
  return item.state;
}
