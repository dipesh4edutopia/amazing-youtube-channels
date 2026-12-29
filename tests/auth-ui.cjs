// No real accounts, emails or Google tokens are created by these tests.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const BASE = process.env.QA_URL || 'http://127.0.0.1:8082';
const AUTH = 'channel-atlas.auth.channel_atlas.v1';
const guestKey = 'channel-atlas.library.v1';
const userKey = id => `channel-atlas.library.user.${encodeURIComponent(id)}.v1`;
const sampleUser = { id: 'user-1', email: 'person@example.com', full_name: 'Atlas Explorer', email_verified: true, has_google: false, has_password: true };
const app = { id: 'app-1', app_key: 'channel_atlas', display_name: 'Channel Atlas', role: 'user' };
const session = (user = sampleUser) => ({ access_token: `access-${user.id}`, refresh_token: `refresh-${user.id}`, expires_in: 900, user, app });
const savedSession = user => { const value = session(user); delete value.expires_in; return { ...value, expires_at: Date.now() + 900000 }; };
const results = [];
let browser;
async function mockBackend(page, handler = () => null) {
  const calls = []; let user = { ...sampleUser }; let changedPassword = '';
  await page.route('**/api/v1/**', async route => {
    const req = route.request(); const path = new URL(req.url()).pathname;
    const body = req.postDataJSON() || {};
    calls.push({ path, body, headers: req.headers() });
    let reply = await handler({ path, body, user, calls });
    if (!reply) {
      if (path.endsWith('/login') || path.endsWith('/register')) {
        user = { ...user, ...(path.endsWith('/register') ? { full_name: body.full_name, email_verified: false } : {}), email: body.email };
        reply = { body: session(user), status: path.endsWith('/register') ? 201 : 200 };
      } else if (path.endsWith('/me')) reply = { body: { user, app } };
      else if (path.endsWith('/refresh')) reply = { body: { ...session(user), access_token: 'rotated-access', refresh_token: 'rotated-refresh' } };
      else if (path.endsWith('/change-password')) { user.has_password = true; reply = { body: { success: true } }; }
      else if (path.endsWith('/reset-password')) { changedPassword = body.new_password; reply = { body: { success: true } }; }
      else reply = { body: { success: true } };
    }
    await route.fulfill({ status: reply.status || 200, contentType: reply.html ? 'text/html' : 'application/json', body: reply.html || JSON.stringify(reply.body), headers: { 'access-control-allow-origin': '*' } });
  });
  return { calls, password: () => changedPassword };
}
async function login(page, email = 'person@example.com', password = 'Password123') {
  await page.getByRole('textbox', { name: 'Email address', exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in with email', exact: true }).click();
}
async function home(page) { await page.getByText('Find your next rabbit hole.', { exact: true }).waitFor(); }
async function scenario(name, fn, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  try { await fn(page, context); assert.deepEqual(errors, []); results.push({ name, status: 'PASS' }); }
  catch (e) { await page.screenshot({ path: `artifacts/auth/failure-${results.length + 1}.png` }).catch(() => {}); results.push({ name, status: 'FAIL', error: e.message, browserErrors: errors }); }
  finally { await context.close(); }
  console.log(`${results.at(-1).status}: ${name}`);
}
(async () => {
  fs.mkdirSync('artifacts/auth', { recursive: true });
  browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });
  await scenario('Red-and-white sign-in screen, email autofill and honest Google availability', async page => {
    await mockBackend(page); await page.goto(BASE);
    const button = page.getByRole('button', { name: 'Sign in with email', exact: true }); await button.waitFor();
    assert.equal(await button.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(194, 24, 34)');
    assert.equal(await page.getByLabel('Email address', { exact: true }).getAttribute('autocomplete'), 'email');
    assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('autocomplete'), 'current-password');
    assert.ok(await page.getByRole('button', { name: 'Continue with Google', exact: true }).isDisabled());
    await page.getByText('Google sign-in is available in the installed Android/iOS app. You can use email here.', { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: 'artifacts/auth/login-desktop.png' });
  });
  await scenario('Field validation, password visibility and zero requests for invalid inputs', async page => {
    const backend = await mockBackend(page); await page.goto(BASE); await login(page, 'not-an-email', '');
    await page.getByText('Enter a valid email address.', { exact: true }).waitFor(); await page.getByText('Enter your password.', { exact: true }).waitFor();
    assert.equal(backend.calls.length, 0);
    await page.getByRole('button', { name: 'Show password', exact: true }).click(); assert.equal(await page.getByLabel('Password', { exact: true }).evaluate(el => el.type), 'text');
    await page.getByRole('button', { name: 'Hide password', exact: true }).click(); assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'password');
  });
  await scenario('Email login persists, restores through /me and displays the real profile', async page => {
    const backend = await mockBackend(page); await page.goto(BASE); await login(page); await home(page);
    await page.reload(); await home(page); assert.ok(backend.calls.some(c => c.path.endsWith('/me')));
    await page.getByRole('button', { name: 'Account and profile', exact: true }).click();
    await page.getByText('Atlas Explorer', { exact: true }).waitFor(); await page.getByText('person@example.com', { exact: true }).waitFor();
    await page.screenshot({ path: 'artifacts/auth/profile-desktop.png' });
  });
  await scenario('Registration validates confirmation, normalizes email and signs in', async page => {
    const backend = await mockBackend(page); await page.goto(BASE); await page.getByRole('tab', { name: 'Create account', exact: true }).click();
    await page.getByLabel('Name (optional)', { exact: true }).fill('New Explorer'); await page.getByLabel('Email address', { exact: true }).fill(' NEW@example.com ');
    await page.getByLabel('Password', { exact: true }).fill('Password123'); await page.getByLabel('Confirm password', { exact: true }).fill('Wrong123');
    await page.getByRole('button', { name: 'Create account', exact: true }).click(); await page.getByText('Passwords do not match.', { exact: true }).waitFor(); assert.equal(backend.calls.length, 0);
    await page.getByLabel('Confirm password', { exact: true }).fill('Password123'); await page.getByRole('button', { name: 'Create account', exact: true }).click(); await home(page);
    const body = backend.calls[0].body; assert.equal(body.email, 'new@example.com'); assert.equal(body.app_key, 'channel_atlas'); assert.equal(body.full_name, 'New Explorer');
  });
  await scenario('Forgot/reset flow sends the OTP contract, handles bad codes and requires fresh login', async page => {
    const backend = await mockBackend(page, ({ path, body }) => path.endsWith('/reset-password') && body.otp !== '123456' ? { status: 400, body: { error: 'InvalidResetCode' } } : null);
    await page.goto(BASE); await page.getByLabel('Email address', { exact: true }).fill('person@example.com'); await page.getByRole('button', { name: 'Forgot password?', exact: true }).click();
    await page.getByRole('button', { name: 'Send reset code', exact: true }).click(); await page.getByText(/If an account exists for this email/).waitFor();
    await page.getByLabel('Reset code', { exact: true }).fill('000000'); await page.getByLabel('New password', { exact: true }).fill('ResetPassword8'); await page.getByLabel('Confirm password', { exact: true }).fill('ResetPassword8');
    await page.getByRole('button', { name: 'Update password', exact: true }).click(); await page.getByText('The code is incorrect or expired. Check it or request a new code.', { exact: true }).waitFor();
    await page.getByLabel('Reset code', { exact: true }).fill('123456'); await page.getByRole('button', { name: 'Update password', exact: true }).click();
    await page.getByText('Password updated. Sign in with your new password.', { exact: true }).waitFor(); assert.equal(backend.password(), 'ResetPassword8');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), AUTH), null);
  });
  await scenario('Wrong current password keeps the session and a correct change succeeds', async page => {
    const backend = await mockBackend(page, ({ path, body }) => path.endsWith('/change-password') && body.current_password !== 'Password123' ? { status: 401, body: { error: 'InvalidCredentials' } } : null);
    await page.goto(BASE); await login(page); await home(page); await page.getByRole('button', { name: 'Account and profile', exact: true }).click(); await page.getByRole('button', { name: 'Change password', exact: true }).click();
    await page.getByLabel('Current password', { exact: true }).fill('WrongPassword7'); await page.getByLabel('New password', { exact: true }).fill('UpdatedPassword8'); await page.getByLabel('Confirm new password', { exact: true }).fill('UpdatedPassword8');
    await page.getByRole('button', { name: 'Update password', exact: true }).click(); await page.getByText('The email or password is incorrect.', { exact: true }).waitFor();
    assert.ok(await page.evaluate(key => localStorage.getItem(key), AUTH)); assert.ok(!backend.calls.some(c => c.path.endsWith('/refresh')));
    await page.getByLabel('Current password', { exact: true }).fill('Password123'); await page.getByRole('button', { name: 'Update password', exact: true }).click(); await page.getByText('Your password has been updated.', { exact: true }).waitFor();
  });
  await scenario('Guest library survives sign-in and sign-out without leaking into the account', async page => {
    await mockBackend(page); await page.goto(BASE); await page.getByRole('button', { name: 'Explore as guest', exact: true }).click(); await home(page);
    await page.getByRole('button', { name: 'Open Doctor/Medicine/Health, 12 channels', exact: true }).click(); await page.getByRole('button', { name: 'Bookmark Doctor Mike', exact: true }).click();
    await page.waitForFunction(key => !!localStorage.getItem(key), guestKey); const guestLibrary = await page.evaluate(key => localStorage.getItem(key), guestKey);
    await page.getByRole('button', { name: 'Account and profile', exact: true }).click(); await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click(); await login(page); await home(page);
    await page.getByRole('tab', { name: /My library/ }).click(); await page.getByText('Make room for your favorites.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Account and profile', exact: true }).click(); await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('button', { name: 'Explore as guest', exact: true }).click(); await home(page); await page.getByRole('tab', { name: /My library/ }).click(); await page.getByText('Doctor Mike', { exact: true }).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), guestKey), guestLibrary); assert.equal(await page.evaluate(key => localStorage.getItem(key), AUTH), null);
  });
  await scenario('Sign out everywhere confirms intent and calls the scoped revoke endpoint', async page => {
    const backend = await mockBackend(page); await page.goto(BASE); await login(page); await home(page); await page.getByRole('button', { name: 'Account and profile', exact: true }).click(); await page.getByRole('button', { name: 'Sign out on all devices', exact: true }).click();
    await page.getByRole('button', { name: 'Keep me signed in', exact: true }).click(); assert.ok(!backend.calls.some(c => c.path.endsWith('/logout-all')));
    await page.getByRole('button', { name: 'Sign out on all devices', exact: true }).click(); await page.getByRole('button', { name: 'Confirm sign out everywhere', exact: true }).click(); await page.getByRole('button', { name: 'Sign in with email', exact: true }).waitFor();
    assert.ok(backend.calls.some(c => c.path.endsWith('/logout-all') && c.headers.authorization === 'Bearer access-user-1'));
  });
  await scenario('AppNotFound, lockout and HTML cold-start failures remain actionable', async page => {
    let attempt = 0;
    await mockBackend(page, () => { attempt++; return attempt === 1 ? { status: 404, body: { error: 'AppNotFound' } } : attempt === 2 ? { status: 429, body: { error: 'AccountLocked' } } : { status: 503, html: '<html>Unavailable</html>' }; });
    await page.goto(BASE); await login(page); await page.getByText(/has not been registered on the sign-in server/).waitFor();
    await page.getByRole('button', { name: 'Sign in with email', exact: true }).click(); await page.getByText(/Please wait 15 minutes/).waitFor();
    await page.getByRole('button', { name: 'Sign in with email', exact: true }).click(); await page.getByText(/server is waking up/).waitFor();
    await page.getByRole('button', { name: 'Explore as guest', exact: true }).click(); await home(page);
  });
  await scenario('Storage write failure prevents false successful sign-in', async page => {
    await mockBackend(page); await page.addInitScript(key => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v) { if (k === key) throw new DOMException('Quota exceeded', 'QuotaExceededError'); return original.call(this, k, v); }; }, AUTH);
    await page.goto(BASE); await login(page); await page.getByText('Your session could not be saved securely. Please try again.', { exact: true }).waitFor(); assert.equal(await page.getByText('Find your next rabbit hole.', { exact: true }).count(), 0);
  });
  await scenario('Mobile authentication, password reset and landscape profile remain scrollable', async page => {
    await mockBackend(page); await page.goto(BASE); await page.getByRole('button', { name: 'Sign in with email', exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: 'artifacts/auth/login-mobile.png', fullPage: true });
    await page.getByRole('tab', { name: 'Create account', exact: true }).click(); await page.screenshot({ path: 'artifacts/auth/register-mobile.png', fullPage: true });
    await page.getByRole('tab', { name: 'Sign in', exact: true }).click(); await login(page); await home(page);
    await page.setViewportSize({ width: 812, height: 375 }); await page.getByRole('button', { name: 'Account and profile', exact: true }).click(); const signOut = page.getByRole('button', { name: 'Sign out', exact: true }); await signOut.scrollIntoViewIfNeeded(); await signOut.click();
    await page.getByRole('button', { name: 'Sign in with email', exact: true }).waitFor();
  }, { width: 375, height: 812 });
  await browser.close();
  const report = { timestamp: new Date().toISOString(), backend: 'Mocked; no real accounts or emails created', passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length, results };
  fs.writeFileSync('artifacts/auth/ui-results.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2)); process.exitCode = report.failed ? 1 : 0;
})().catch(async error => { console.error(error); if (browser) await browser.close(); process.exitCode = 1; });
