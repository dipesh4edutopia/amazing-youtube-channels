import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthClient, AuthError, emailError, libraryStorageKey, passwordError, type SessionStore } from '../src/auth/core.ts';
const payload = (suffix = '1', expires = 900) => ({ access_token: `access-${suffix}`, refresh_token: `refresh-${suffix}`, expires_in: expires, user: { id: 'user-1', email: 'person@example.com', has_password: true }, app: { id: 'app-1', app_key: 'channel_atlas', role: 'user' } });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
function fixture(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  let raw: string | null = null;
  const store: SessionStore = { read: async () => raw, write: async value => { raw = value; }, clear: async () => { raw = null; } };
  const calls: { url: string; init: RequestInit }[] = [];
  const client = new AuthClient({ baseUrl: 'https://auth.example', appKey: 'channel_atlas', deviceLabel: 'test device', store, fetch: (async (url, init) => { calls.push({ url: String(url), init: init! }); return handler(String(url), init!); }) as typeof fetch });
  return { client, store, calls, raw: () => raw };
}
test('email/password validation accepts paste-friendly Unicode email and rejects weak credentials', () => {
  assert.equal(emailError(' person+atlas@example.com '), null); assert.ok(emailError('no-at-sign'));
  for (const value of ['short1', 'abcdefgh', '12345678', 'a1' + 'x'.repeat(127)]) assert.ok(passwordError(value));
  assert.equal(passwordError('correct-horse7'), null);
});
test('login sends app-scoped normalized identity and preserves the password exactly', async () => {
  const f = fixture(() => json(payload())); await f.client.login(' Person@Example.com ', ' Secret7 ');
  assert.deepEqual(JSON.parse(f.calls[0].init.body as string), { email: 'person@example.com', password: ' Secret7 ', app_key: 'channel_atlas', device_label: 'test device' });
  assert.equal((f.calls[0].init.headers as Record<string, string>)['X-App-Key'], 'channel_atlas');
  const saved = JSON.parse(f.raw()!); assert.equal(saved.access_token, 'access-1'); assert.equal(saved.refresh_token, 'refresh-1');
  assert.equal(saved.user.email, 'person@example.com');
});
test('registration and Google exchange use the documented body contract', async () => {
  const f = fixture(() => json(payload(), 201)); await f.client.register('PERSON@example.com', 'Test12345', ' Person ');
  assert.equal(JSON.parse(f.calls[0].init.body as string).full_name, 'Person');
  await f.client.google('google-id-token'); assert.equal(JSON.parse(f.calls[1].init.body as string).id_token, 'google-id-token');
});
test('malformed, incomplete and cross-app sessions are never accepted', async () => {
  for (const data of [{ access_token: 'one' }, { ...payload(), expires_in: '900' }, { ...payload(), app: { app_key: 'main_app' } }]) {
    const f = fixture(() => json(data)); await assert.rejects(f.client.login('a@b.com', 'secret'), AuthError); assert.equal(f.raw(), null); assert.equal(f.client.current(), null);
  }
});
test('Render HTML errors become readable errors without leaking the HTML', async () => {
  const f = fixture(() => new Response('<html>sleeping server internals</html>', { status: 503 }));
  await assert.rejects(f.client.login('a@b.com', 'secret'), (e: AuthError) => e.code === 'InvalidResponse' && !e.message.includes('<html>'));
});
test('parallel expired-token requests share one refresh and persist both rotated tokens', async () => {
  let refreshes = 0;
  const f = fixture(async (url, init) => {
    if (url.endsWith('/login')) return json(payload('1', 1));
    if (url.endsWith('/refresh')) { refreshes++; await new Promise(resolve => setTimeout(resolve, 5)); return json(payload('2')); }
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer access-2'); return json({ success: true });
  });
  await f.client.login('a@b.com', 'secret'); await Promise.all([f.client.authenticated('/api/v1/data'), f.client.authenticated('/api/v1/data'), f.client.authenticated('/api/v1/data')]);
  assert.equal(refreshes, 1); assert.equal(JSON.parse(f.raw()!).refresh_token, 'refresh-2'); assert.equal(JSON.parse(f.raw()!).access_token, 'access-2');
});
test('401 retries only once and ends an invalid session', async () => {
  let refreshes = 0; let protectedCalls = 0;
  const f = fixture(url => { if (url.endsWith('/login')) return json(payload()); if (url.endsWith('/refresh')) { refreshes++; return json(payload('2')); } protectedCalls++; return json({ error: 'TokenExpired' }, 401); });
  await f.client.login('a@b.com', 'secret'); await assert.rejects(f.client.authenticated('/api/v1/data'), AuthError);
  assert.equal(refreshes, 1); assert.equal(protectedCalls, 2); assert.equal(f.raw(), null); assert.equal(f.client.current(), null);
});
test('wrong current password does not refresh or sign the user out', async () => {
  const f = fixture(url => url.endsWith('/login') ? json(payload()) : json({ error: 'InvalidCredentials' }, 401));
  await f.client.login('a@b.com', 'secret'); await assert.rejects(f.client.changePassword('wrong', 'NewPassword8'), AuthError);
  assert.equal(f.calls.length, 2); assert.ok(f.client.current()); assert.ok(f.raw());
});
test('temporary refresh/network failure retains credentials for retry', async () => {
  const f = fixture(url => url.endsWith('/login') ? json(payload()) : Promise.reject(new Error('Offline')));
  await f.client.login('a@b.com', 'secret'); const before = f.raw(); await assert.rejects(f.client.refresh(), AuthError); assert.equal(f.raw(), before);
});
test('revoked refresh tokens clear session credentials', async () => {
  const f = fixture(url => url.endsWith('/login') ? json(payload()) : json({ error: 'SessionRevoked' }, 401));
  await f.client.login('a@b.com', 'secret'); await assert.rejects(f.client.refresh()); assert.equal(f.raw(), null);
});
test('logout cannot be undone by a late sign-in response', async () => {
  let resolve!: (r: Response) => void;
  const f = fixture(() => new Promise<Response>(r => { resolve = r; }));
  const pending = f.client.login('a@b.com', 'secret'); const rejected = assert.rejects(pending, (e: AuthError) => e.code === 'Cancelled');
  await f.client.logout(); resolve(json(payload())); await rejected; assert.equal(f.raw(), null); assert.equal(f.client.current(), null);
});
test('logout cannot be undone by a refresh already in progress', async () => {
  let resolve!: (r: Response) => void;
  const f = fixture(url => url.endsWith('/login') ? json(payload()) : url.endsWith('/refresh') ? new Promise<Response>(r => { resolve = r; }) : json({ success: true }));
  await f.client.login('a@b.com', 'secret'); const pending = f.client.refresh(); const rejected = assert.rejects(pending, (e: AuthError) => e.code === 'Cancelled');
  await f.client.logout(); resolve(json(payload('2'))); await rejected; assert.equal(f.raw(), null);
});
test('failed storage write never authenticates in memory', async () => {
  const f = fixture(() => json(payload())); f.store.write = async () => { throw Error('Disk unavailable'); };
  await assert.rejects(f.client.login('a@b.com', 'secret'), (e: AuthError) => e.code === 'StorageError'); assert.equal(f.client.current(), null);
});
test('session restore verifies /me and keeps credentials when offline', async () => {
  let offline = false;
  const f = fixture(url => offline ? Promise.reject(new Error('Offline')) : url.endsWith('/login') ? json(payload()) : json({ user: payload().user, app: payload().app }));
  await f.client.login('a@b.com', 'secret'); await f.client.restore(); assert.ok(f.client.current());
  const saved = f.raw(); offline = true; await assert.rejects(f.client.restore()); assert.equal(f.raw(), saved);
});
test('reset, change password and logout-all use the exact API contract', async () => {
  const f = fixture(url => url.endsWith('/login') ? json(payload()) : json({ success: true }));
  await f.client.forgot(' Person@Example.com '); await f.client.reset('person@example.com', '123456', 'NewPassword8');
  assert.deepEqual(JSON.parse(f.calls[1].init.body as string), { email: 'person@example.com', otp: '123456', new_password: 'NewPassword8' });
  await f.client.login('a@b.com', 'secret'); await f.client.changePassword('oldPassword7', 'NewPassword8'); assert.equal(f.client.current()!.user.has_password, true);
  await f.client.logout(true); assert.equal(f.calls.at(-1)!.url, 'https://auth.example/api/v1/auth/logout-all'); assert.equal(f.calls.at(-1)!.init.method, 'POST'); assert.equal(f.raw(), null);
});
test('per-account libraries preserve the original guest key without sharing private bookmarks', () => {
  assert.equal(libraryStorageKey(), 'channel-atlas.library.v1'); assert.notEqual(libraryStorageKey('person-a'), libraryStorageKey('person-b')); assert.notEqual(libraryStorageKey('person-a'), libraryStorageKey());
});
