import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C } from '../theme';
import { authClient, useAuth } from './AuthContext';
import { passwordError } from './core';
import { a, Action, AuthIcon, Banner, Field, TextAction } from './ui';
export default function AccountButton() {
  const auth = useAuth();
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState<'profile' | 'password' | 'logout-all'>('profile');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const user = auth.session?.user;
  useEffect(() => { if (!visible) { setPage('profile'); setError(''); setNotice(''); setCurrent(''); setPassword(''); setConfirm(''); } }, [visible]);
  async function act(fn: () => Promise<void>) { if (busy) return; setBusy(true); setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function savePassword() {
    const problem = passwordError(password);
    if (problem) { setError(problem); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    if (user?.has_password !== false && !current) { setError('Enter your current password.'); return; }
    await act(async () => { await authClient.changePassword(user?.has_password === false ? '' : current, password); setCurrent(''); setPassword(''); setConfirm(''); setPage('profile'); setNotice('Your password has been updated.'); });
  }
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Account and profile" onPress={() => setVisible(true)} style={({ pressed }) => [s.account, pressed && { opacity: 0.6 }]}><AuthIcon name="user" color={C.accent} /><Text style={s.accountText}>{user ? 'Account' : 'Guest'}</Text></Pressable>
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => { if (!busy) setVisible(false); }}><View style={s.scrim}><View accessibilityViewIsModal style={s.modal}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={s.heading}><Text accessibilityRole="header" style={s.title}>{page === 'password' ? user?.has_password === false ? 'Add a password' : 'Change password' : page === 'logout-all' ? 'Sign out everywhere?' : 'Account & profile'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close account" disabled={busy} onPress={() => setVisible(false)} style={s.close}><AuthIcon name="x" /></Pressable></View>
      <Banner text={error} error /><Banner text={notice} />
      {page === 'profile' && <>{user ? <><View style={s.identity}>{user.avatar_url?.startsWith('https://') ? <Image source={{ uri: user.avatar_url }} style={s.avatar} accessibilityLabel={`${user.full_name || user.email}'s profile photo`} /> : <View style={s.avatar}><Text style={s.initials}>{(user.full_name || user.email).slice(0, 2).toUpperCase()}</Text></View>}<Text style={s.userName}>{user.full_name || 'Explorer'}</Text><Text style={[a.body, { textAlign: 'center' }]}>{user.email}</Text></View><View style={s.details}><Text style={a.small}>ACCOUNT ACCESS</Text><Text style={a.body}>{auth.session?.app.display_name || 'Channel Atlas'} · {auth.session?.app.role || 'user'}</Text><Text style={a.small}>{user.email_verified ? 'Email verified' : 'Email not yet verified'}{user.has_google ? ' · Google linked' : ''}</Text></View><Action label={user.has_password === false ? 'Add password' : 'Change password'} secondary onPress={() => { setPage('password'); setNotice(''); setError(''); }} disabled={busy} /><TextAction label="Sign out" disabled={busy} onPress={() => void act(async () => { await auth.signOut(); setVisible(false); })} /><TextAction label="Sign out on all devices" disabled={busy} onPress={() => { setPage('logout-all'); setError(''); setNotice(''); }} /></> : <><View style={s.identity}><View style={s.avatar}><AuthIcon name="user" size={28} color={C.accent} /></View><Text style={s.userName}>Exploring as a guest</Text><Text style={[a.body, { textAlign: 'center' }]}>Sign in with email or Google to use your account.</Text></View><Action label="Sign in or create account" onPress={() => { setVisible(false); auth.showLogin(); }} /></>}<Text style={[a.small, { marginTop: 16, textAlign: 'center' }]}>Bookmarks and folders are stored on this device. They are not synced to the sign-in server.</Text></>}
      {page === 'password' && <>{user?.has_password !== false && <Field label="Current password" value={current} onChangeText={setCurrent} password autoComplete="current-password" editable={!busy} />}<Field label="New password" value={password} onChangeText={setPassword} password autoComplete="new-password" maxLength={128} editable={!busy} /><Text style={[a.small, { marginBottom: 16 }]}>8–128 characters, including a letter and a number.</Text><Field label="Confirm new password" value={confirm} onChangeText={setConfirm} password autoComplete="new-password" maxLength={128} editable={!busy} onSubmitEditing={() => void savePassword()} /><Action label="Update password" onPress={() => void savePassword()} loading={busy} /><TextAction label="Back to profile" disabled={busy} onPress={() => { setPage('profile'); setError(''); setCurrent(''); setPassword(''); setConfirm(''); }} /></>}
      {page === 'logout-all' && <><Text style={[a.body, { marginBottom: 24 }]}>This ends all active Channel Atlas sessions for your account. Your local bookmarks will remain on this device.</Text><Action label="Confirm sign out everywhere" loading={busy} onPress={() => void act(async () => { await auth.signOut(true); setVisible(false); })} /><TextAction label="Keep me signed in" disabled={busy} onPress={() => setPage('profile')} /></>}
    </ScrollView></View></View></Modal>
  </>;
}
const s = StyleSheet.create({
  account: { minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 12, padding: 10, backgroundColor: C.pale }, accountText: { color: C.accent, fontSize: 13, fontWeight: '600' }, scrim: { flex: 1, backgroundColor: 'rgba(25,20,20,0.5)', padding: 20, justifyContent: 'center', alignItems: 'center' }, modal: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 20, backgroundColor: C.paper, overflow: 'hidden' }, content: { padding: 24 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 }, title: { color: C.ink, fontSize: 22, lineHeight: 30, flex: 1, fontWeight: '600' }, close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }, identity: { alignItems: 'center', gap: 8, marginBottom: 24 }, avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: C.pale, justifyContent: 'center', alignItems: 'center', marginBottom: 8 }, initials: { color: C.accent, fontWeight: '700', fontSize: 24 }, userName: { color: C.ink, fontSize: 21, lineHeight: 28, fontWeight: '600', textAlign: 'center' }, details: { padding: 16, borderRadius: 12, backgroundColor: '#F7F7F8', gap: 6, marginBottom: 24 },
});
