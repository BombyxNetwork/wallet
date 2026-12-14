import test from 'node:test';
import assert from 'node:assert/strict';
import { issuePreview, session } from './preview.ts';

test('only live server-issued preview sessions are accepted', (t) => {
  const request = (token) => new Request('http://localhost', { headers: { authorization: 'Bearer ' + token } });
  const start = Date.now();
  t.mock.method(Date, 'now', () => start);
  assert.equal(session(request('design-preview-' + crypto.randomUUID())), null);
  const first = request(issuePreview('client'));
  assert.ok(session(first));
  for (let i = 0; i < 11; i++) assert.ok(issuePreview('client'));
  assert.equal(issuePreview('client'), null);
  for (let i = 0; i < 244; i++) assert.ok(issuePreview(String(i)));
  assert.equal(issuePreview('visitor'), null);
  assert.ok(session(first));
  t.mock.method(Date, 'now', () => start + 15 * 60_000);
  assert.equal(session(first), null);
  assert.ok(issuePreview('client'));
});
