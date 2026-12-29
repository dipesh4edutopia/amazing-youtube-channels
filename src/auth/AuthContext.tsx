import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthClient, AuthError, type Session } from './core';
import { API_BASE_URL, APP_KEY } from './config';
import { sessionStore } from './storage';
import { googleIdToken, signOutGoogle } from './google';
export const authClient = new AuthClient({ baseUrl: API_BASE_URL, appKey: APP_KEY, store: sessionStore, deviceLabel: `${Platform.OS} Channel Atlas` });
type AuthContextValue = {
  session: Session | null; loading: boolean; guest: boolean; notice: string;
  enterGuest(): Promise<void>; showLogin(): void; retryRestore(): Promise<void>;
  login(email: string, password: string): Promise<void>; register(email: string, password: string, name: string): Promise<void>;
  google(): Promise<void>; signOut(all?: boolean): Promise<void>;
};
const Context = createContext<AuthContextValue | null>(null);
const GUEST_KEY = 'channel-atlas.auth.guest.v1';
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState(false);
  const [notice, setNotice] = useState('');
  async function retryRestore() {
    setLoading(true); setNotice('');
    try { const restored = await authClient.restore(); if (!restored && !authClient.current()) setGuest((await AsyncStorage.getItem(GUEST_KEY)) === '1'); }
    catch (error) { setNotice((error as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { const off = authClient.subscribe(value => { setSession(value); if (value) { setGuest(false); void AsyncStorage.removeItem(GUEST_KEY).catch(() => {}); } }); void retryRestore(); return off; }, []);
  async function enterGuest() { await authClient.clear(); await AsyncStorage.setItem(GUEST_KEY, '1'); setGuest(true); setLoading(false); setNotice(''); }
  return <Context.Provider value={{ session, loading, guest, notice, retryRestore, enterGuest,
    showLogin: () => { setGuest(false); setNotice(''); void AsyncStorage.removeItem(GUEST_KEY).catch(() => {}); },
    login: async (email, password) => { setNotice(''); await authClient.login(email, password); },
    register: async (email, password, name) => { setNotice(''); await authClient.register(email, password, name); },
    google: async () => { const token = await googleIdToken(); if (token) { setNotice(''); await authClient.google(token); } },
    signOut: async (all = false) => {
      await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
      try { await authClient.logout(all); setNotice(all ? 'Signed out on all devices.' : 'You have been signed out.'); }
      catch (error) {
        if (all || (error instanceof AuthError && error.code === 'StorageError')) { setNotice((error as Error).message); throw error; }
        setNotice('Signed out on this device. The server could not be reached to revoke the session.');
      }
      await signOutGoogle(); setGuest(false);
    },
  }}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw Error('AuthProvider is required'); return value; }
