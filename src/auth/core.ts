export type AuthUser = { id: string; email: string; full_name?: string; avatar_url?: string | null; email_verified?: boolean; has_google?: boolean; has_password?: boolean };
export type AuthApp = { id: string; app_key: string; display_name?: string; role?: string };
export type Session = { access_token: string; refresh_token: string; expires_at: number; user: AuthUser; app: AuthApp };
export type SessionStore = { read(): Promise<string | null>; write(value: string): Promise<void>; clear(): Promise<void> };
export class AuthError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = 'NetworkError') { super(message); this.name = 'AuthError'; this.status = status; this.code = code; }
}
const messages: Record<string, string> = {
  InvalidCredentials: 'The email or password is incorrect.', PasswordNotSet: 'This account uses Google. Continue with Google, or use Forgot password to set a password.',
  EmailAlreadyRegistered: 'An account already uses this email. Sign in, continue with Google, or reset your password.',
  AccountLocked: 'Too many attempts. Please wait 15 minutes before trying again.', WeakPassword: 'Use 8–128 characters, including a letter and a number.',
  InvalidResetCode: 'The code is incorrect or expired. Check it or request a new code.', EmailDeliveryFailed: 'The email could not be sent. Please try again shortly.',
  AppNotFound: 'Channel Atlas has not been registered on the sign-in server yet. You can still continue as a guest.',
  AppInactive: 'Sign-in for Channel Atlas is temporarily unavailable.', AppAccessDenied: 'This account does not have access to Channel Atlas.',
  UserDeactivated: 'This account has been deactivated. Please contact support.', InvalidAudience: 'Google sign-in configuration needs updating. Please use email sign-in.',
  SessionRevoked: 'Your session has ended. Please sign in again.', SessionExpired: 'Your session has expired. Please sign in again.', InvalidSession: 'Please sign in again.',
};
export function emailError(email: string): string | null { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : 'Enter a valid email address.'; }
export function passwordError(password: string): string | null {
  const length = Array.from(password).length;
  return length >= 8 && length <= 128 && /[A-Za-z]/.test(password) && /[0-9]/.test(password) ? null : 'Use 8–128 characters, including a letter and a number.';
}
export function libraryStorageKey(userId?: string) { return userId ? `channel-atlas.library.user.${encodeURIComponent(userId)}.v1` : 'channel-atlas.library.v1'; }

/** Platform-independent auth client. Injected transport/storage make refresh races testable. */
export class AuthClient {
  private session: Session | null = null;
  private generation = 0;
  private refreshFlight: Promise<Session> | null = null;
  private writes: Promise<void> = Promise.resolve();
  private listeners = new Set<(session: Session | null) => void>();
  private config: { baseUrl: string; appKey: string; deviceLabel: string; store: SessionStore; fetch?: typeof fetch; timeoutMs?: number };
  constructor(config: AuthClient['config']) { this.config = config; }
  subscribe(fn: (s: Session | null) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  current() { return this.session; }
  private emit() { this.listeners.forEach(fn => fn(this.session)); }
  private async request(path: string, body?: unknown, accessToken?: string): Promise<Record<string, any>> {
    if (!path.startsWith('/api/v1/')) throw new AuthError('Invalid API route.', 0, 'InvalidRoute');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), this.config.timeoutMs ?? 55000);
    try {
      const response = await (this.config.fetch ?? fetch)(`${this.config.baseUrl.replace(/\/+$/, '')}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-App-Key': this.config.appKey, ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: abort.signal,
      });
      let data: any;
      try { data = JSON.parse(await response.text()); } catch { throw new AuthError('The sign-in server is waking up or temporarily unavailable. Please try again.', response.status, 'InvalidResponse'); }
      if (!response.ok) {
        const code = typeof data?.error === 'string' ? data.error : 'RequestFailed';
        throw new AuthError(messages[code] || (response.status === 429 ? 'Too many requests. Please wait before retrying.' : 'The request could not be completed. Please try again.'), response.status, code);
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AuthError('The server returned an invalid response.', 0, 'InvalidResponse');
      return data;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      if ((error as Error)?.name === 'AbortError') throw new AuthError('The server took too long to respond. It may be waking up; please retry.', 0, 'Timeout');
      throw new AuthError('Could not reach the sign-in server. Check your connection and try again.');
    } finally { clearTimeout(timer); }
  }
  private normalize(data: any): Session {
    if (typeof data?.access_token !== 'string' || !data.access_token || typeof data.refresh_token !== 'string' || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0 || typeof data.user?.id !== 'string' || !data.user.id || typeof data.user.email !== 'string' || data.app?.app_key !== this.config.appKey) {
      throw new AuthError('The server returned an incomplete or mismatched sign-in session.', 0, 'InvalidSessionResponse');
    }
    return { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.now() + data.expires_in * 1000, user: data.user, app: data.app };
  }
  private async commit(value: Session, generation: number) {
    const write = this.writes.catch(() => {}).then(async () => {
      if (generation !== this.generation) throw new AuthError('This sign-in attempt was cancelled.', 0, 'Cancelled');
      try { await this.config.store.write(JSON.stringify(value)); }
      catch { throw new AuthError('Your session could not be saved securely. Please try again.', 0, 'StorageError'); }
      if (generation !== this.generation) throw new AuthError('This sign-in attempt was cancelled.', 0, 'Cancelled');
      this.session = value; this.emit();
    });
    this.writes = write; await write;
    return value;
  }
  async clear() {
    ++this.generation; this.refreshFlight = null; this.session = null; this.emit();
    const clear = this.writes.catch(() => {}).then(async () => {
      try { await this.config.store.clear(); }
      catch { throw new AuthError('The saved session could not be removed from this device. Please retry signing out.', 0, 'StorageError'); }
    });
    this.writes = clear; await clear;
  }
  async restore() {
    const generation = this.generation;
    let raw: string | null;
    try { raw = await this.config.store.read(); } catch { throw new AuthError('Your saved session could not be read. Retry, or continue as a guest.', 0, 'StorageError'); }
    if (!raw || generation !== this.generation) return null;
    try {
      const data = JSON.parse(raw);
      if (!data.access_token || !data.refresh_token || !Number.isFinite(data.expires_at) || !data.user?.id || data.app?.app_key !== this.config.appKey) throw Error('Invalid saved session');
      this.session = data;
    } catch { await this.clear(); return null; }
    try { await this.profile(); return this.session; }
    catch (error) {
      if ((error instanceof AuthError) && [401, 403].includes(error.status)) { if (generation === this.generation) await this.clear(); return null; }
      throw error;
    }
  }
  private async signIn(path: string, body: Record<string, unknown>) {
    const generation = ++this.generation;
    this.refreshFlight = null;
    const data = await this.request(path, { ...body, app_key: this.config.appKey, device_label: this.config.deviceLabel });
    return this.commit(this.normalize(data), generation);
  }
  login(email: string, password: string) { return this.signIn('/api/v1/auth/login', { email: email.trim().toLowerCase(), password }); }
  register(email: string, password: string, fullName: string) { return this.signIn('/api/v1/auth/register', { email: email.trim().toLowerCase(), password, full_name: fullName.trim() }); }
  google(idToken: string) {
    if (!idToken) throw new AuthError('Google did not return a valid sign-in token.', 0, 'InvalidToken');
    return this.signIn('/api/v1/auth/google', { id_token: idToken });
  }
  async refresh() {
    if (this.refreshFlight) return this.refreshFlight;
    const current = this.session;
    if (!current) throw new AuthError('Please sign in to continue.', 401, 'Unauthorized');
    const generation = this.generation;
    const flight = (async () => {
      try {
        const data = await this.request('/api/v1/auth/refresh', { refresh_token: current.refresh_token, device_label: this.config.deviceLabel });
        return await this.commit(this.normalize(data), generation);
      } catch (error) {
        if (error instanceof AuthError && [401, 403].includes(error.status) && generation === this.generation) await this.clear();
        throw error;
      }
    })();
    this.refreshFlight = flight;
    try { return await flight; } finally { if (this.refreshFlight === flight) this.refreshFlight = null; }
  }
  async authenticated(path: string, body?: unknown) {
    if (!this.session) throw new AuthError('Please sign in to continue.', 401, 'Unauthorized');
    if (this.session.expires_at <= Date.now() + 15000) await this.refresh();
    const token = this.session!.access_token;
    const generation = this.generation;
    try { return await this.request(path, body, token); }
    catch (error) {
      if (!(error instanceof AuthError) || error.status !== 401 || !['Unauthorized', 'TokenExpired', 'InvalidToken'].includes(error.code)) throw error;
      if (generation !== this.generation || !this.session) throw error;
      if (this.session.access_token === token) await this.refresh();
      try { return await this.request(path, body, this.session!.access_token); }
      catch (retryError) {
        if (retryError instanceof AuthError && ((retryError.status === 401 && ['Unauthorized', 'TokenExpired', 'InvalidToken'].includes(retryError.code)) || retryError.status === 403) && generation === this.generation) await this.clear();
        throw retryError;
      }
    }
  }
  async profile() {
    const generation = this.generation;
    const data = await this.authenticated('/api/v1/auth/me');
    if (!this.session || !data.user?.id || data.user.id !== this.session.user.id || data.app?.app_key !== this.config.appKey) throw new AuthError('The server returned an invalid profile.', 0, 'InvalidResponse');
    return this.commit({ ...this.session, user: data.user, app: data.app }, generation);
  }
  forgot(email: string) { return this.request('/api/v1/auth/forgot-password', { email: email.trim().toLowerCase(), app_key: this.config.appKey }); }
  reset(email: string, otp: string, newPassword: string) { return this.request('/api/v1/auth/reset-password', { email: email.trim().toLowerCase(), otp: otp.trim(), new_password: newPassword }); }
  async changePassword(currentPassword: string, newPassword: string) {
    const response = await this.authenticated('/api/v1/auth/change-password', { ...(currentPassword ? { current_password: currentPassword } : {}), new_password: newPassword });
    if (this.session) await this.commit({ ...this.session, user: { ...this.session.user, has_password: true } }, this.generation);
    return response;
  }
  async logout(all = false) {
    if (all) {
      await this.authenticated('/api/v1/auth/logout-all', {});
      await this.clear(); return;
    }
    const token = this.session?.refresh_token;
    await this.clear();
    if (token) await this.request('/api/v1/auth/logout', { refresh_token: token });
  }
}
