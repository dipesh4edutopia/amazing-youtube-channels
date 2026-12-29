import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, Pressable, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth, authClient } from './AuthContext';
import { emailError, passwordError } from './core';
import { googleUnavailableReason } from './google';
import { C } from '../theme';
import { a, Action, AuthIcon, Banner, Field, GoogleSignInButton, TextAction } from './ui';
type Mode = 'login' | 'register' | 'forgot' | 'reset';
export default function LoginScreen() {
  const auth = useAuth();
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | 'guest' | 'resend' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const googleReason = googleUnavailableReason();
  const isReset = mode === 'reset';
  const isForgot = mode === 'forgot';
  const signing = mode === 'login' || mode === 'register';
  const title = mode === 'register' ? 'Make yourself at home.' : isForgot ? 'Forgot your password?' : isReset ? 'Check your inbox.' : 'A world worth exploring.';
  function changeMode(value: Mode) { setMode(value); setErrors({}); setError(''); setNotice(''); setPassword(''); setConfirm(''); setOtp(''); }
  async function perform(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (busy) return;
    setBusy(kind); setError('');
    try { await action(); } catch (e) { setError((e as Error).message || 'Something went wrong. Please try again.'); }
    finally { setBusy(null); }
  }
  async function submit() {
    const problems: Record<string, string> = {};
    const emailProblem = emailError(email); if (emailProblem) problems.email = emailProblem;
    if (!isForgot) {
      const passwordProblem = mode === 'login' ? (!password ? 'Enter your password.' : null) : passwordError(password);
      if (passwordProblem) problems.password = passwordProblem;
    }
    if ((mode === 'register' || isReset) && password !== confirm) problems.confirm = 'Passwords do not match.';
    if (isReset && !/^\d{6}$/.test(otp)) problems.otp = 'Enter the 6-digit code from your email.';
    setErrors(problems); if (Object.keys(problems).length) return;
    await perform('email', async () => {
      if (mode === 'login') await auth.login(email, password);
      else if (mode === 'register') await auth.register(email, password, name);
      else if (isForgot) {
        await authClient.forgot(email); setMode('reset'); setSentAt(Date.now());
        setNotice('If an account exists for this email, a reset code is on its way. The code expires in 15 minutes.');
      } else {
        await authClient.reset(email, otp, password); changeMode('login'); setNotice('Password updated. Sign in with your new password.');
      }
    });
  }
  return <SafeAreaView style={s.safe}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
      <View style={s.top}><View style={s.brand}><View style={s.brandIcon}><AuthIcon name="compass" color={C.paper} size={24} /></View><Text style={s.brandName}>Channel Atlas</Text></View><TextAction label="Explore as guest" disabled={!!busy} onPress={() => void perform('guest', auth.enterGuest)} /></View>
      <View style={[s.layout, width >= 1000 && { flexDirection: 'row', alignItems: 'center', gap: 80 }]}>
        <View style={s.story}><Text style={s.kicker}>FOLLOW YOUR CURIOSITY</Text><Text style={[s.title, width < 600 && { fontSize: 34, lineHeight: 41 }]}>{title}</Text><Text style={s.description}>{signing ? 'Discover remarkable channels. Build a little library of everything you love.' : isForgot ? 'We’ll send a code to help you get back into your account.' : `Enter the code sent to ${email.trim()}, then choose a new password.`}</Text>
          {width >= 1000 && <View style={s.benefits}>{[['compass', '29,798 channels, one thoughtful map', 'Browse every topic in its original mindmap folders.'], ['bookmark', 'Keep the channels you love', 'Organize favorites into personal folders on this device.'], ['shield', 'Your account, your choice', 'Sign in with email or Google, or explore as a guest.']].map(([icon, heading, detail]) => <View key={heading} style={s.benefit}><View style={s.benefitIcon}><AuthIcon name={icon as 'compass'} color={C.accent} /></View><View style={{ flex: 1 }}><Text style={s.benefitHeading}>{heading}</Text><Text style={a.body}>{detail}</Text></View></View>)}</View>}
        </View>
        <View style={s.card}>
          {signing && <View style={s.tabs}>{(['login', 'register'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value, disabled: !!busy }} disabled={!!busy} onPress={() => changeMode(value)} style={[s.tab, mode === value && s.activeTab]}><Text style={[s.tabLabel, mode === value && { color: C.accent }]}>{value === 'login' ? 'Sign in' : 'Create account'}</Text></Pressable>)}</View>}
          {!signing && <TextAction label="Back to sign in" disabled={!!busy} onPress={() => changeMode('login')} />}
          <Text accessibilityRole="header" style={s.cardTitle}>{mode === 'register' ? 'Start your next rabbit hole.' : isForgot ? 'Reset your password' : isReset ? 'Choose a new password' : 'Welcome back.'}</Text>
          <Text style={[a.body, { marginBottom: 24 }]}>{mode === 'register' ? 'One account for all your explorations.' : signing ? 'Sign in to your Channel Atlas account.' : 'Your library will be here when you return.'}</Text>
          <Banner text={error} error /><Banner text={notice || auth.notice} />
          {!!auth.notice && !!authClient.current() && <TextAction label="Retry saved session" disabled={!!busy} onPress={() => void auth.retryRestore()} />}
          {mode === 'register' && <Field label="Name (optional)" value={name} onChangeText={setName} maxLength={100} autoComplete="name" autoCapitalize="words" editable={!busy} />}
          {!isReset && <Field label="Email address" value={email} onChangeText={setEmail} error={errors.email} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" maxLength={254} editable={!busy} />}
          {isReset && <Field label="Reset code" value={otp} onChangeText={v => setOtp(v.replace(/\D/g, '').slice(0, 6))} error={errors.otp} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} editable={!busy} />}
          {!isForgot && <Field label={isReset ? 'New password' : 'Password'} value={password} onChangeText={setPassword} password error={errors.password} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} textContentType={mode === 'login' ? 'password' : 'newPassword'} maxLength={128} editable={!busy} onSubmitEditing={() => void submit()} />}
          {(mode === 'register' || isReset) && <><Text style={[a.small, { marginTop: -8, marginBottom: 16 }]}>8–128 characters, including a letter and a number.</Text><Field label="Confirm password" value={confirm} onChangeText={setConfirm} password error={errors.confirm} autoComplete="new-password" textContentType="newPassword" maxLength={128} editable={!busy} onSubmitEditing={() => void submit()} /></>}
          {mode === 'login' && <View style={s.forgot}><TextAction label="Forgot password?" disabled={!!busy} onPress={() => changeMode('forgot')} /></View>}
          <Action label={mode === 'register' ? 'Create account' : isForgot ? 'Send reset code' : isReset ? 'Update password' : 'Sign in with email'} onPress={() => void submit()} loading={busy === 'email'} disabled={!!busy} />
          {isReset && <><TextAction label={busy === 'resend' ? 'Sending code…' : 'Resend code'} disabled={!!busy} onPress={() => void perform('resend', async () => { if (Date.now() - sentAt < 60000) { setNotice('Please wait a minute before requesting another code.'); return; } await authClient.forgot(email); setSentAt(Date.now()); setNotice('If an account exists, a new code is on its way.'); })} /><TextAction label="Use a different email" disabled={!!busy} onPress={() => changeMode('forgot')} /></>}
          {signing && <><View style={s.divider}><View style={s.line} /><Text style={a.small}>or</Text><View style={s.line} /></View><GoogleSignInButton onPress={() => void perform('google', auth.google)} loading={busy === 'google'} disabled={!!busy || !!googleReason} />{!!googleReason && <Text style={[a.small, { marginTop: 10 }]}>{googleReason}</Text>}</>}
          <Text style={[a.small, { marginTop: 24, textAlign: 'center' }]}>Your bookmarks stay on this device. Guest and signed-in libraries are kept separate.</Text>
        </View>
      </View>
      <Text style={[a.small, { textAlign: 'center', marginTop: 24 }]}>A hand-organized corner of YouTube. Always room for one more discovery.</Text>
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg }, scroll: { flexGrow: 1, padding: 24, maxWidth: 1240, width: '100%', alignSelf: 'center' }, top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 32 }, brand: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, brandName: { color: C.ink, fontSize: 22, fontWeight: '700', letterSpacing: -0.6 },
  layout: { width: '100%', alignSelf: 'center', justifyContent: 'center', flex: 1 }, story: { flex: 1, marginBottom: 24, maxWidth: 600 }, kicker: { fontSize: 11, color: C.accent, fontWeight: '700', letterSpacing: 1.6, marginBottom: 16 }, title: { fontSize: 48, lineHeight: 55, letterSpacing: -1.8, fontWeight: '600', color: C.ink, marginBottom: 16 }, description: { fontSize: 17, lineHeight: 27, color: C.muted }, benefits: { marginTop: 40, gap: 24 }, benefit: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 }, benefitIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.pale, justifyContent: 'center', alignItems: 'center' }, benefitHeading: { fontSize: 16, color: C.ink, fontWeight: '600', marginBottom: 4 },
  card: { width: '100%', maxWidth: 460, alignSelf: 'center', borderWidth: 1, borderColor: C.line, padding: 24, borderRadius: 20, backgroundColor: C.paper }, tabs: { flexDirection: 'row', padding: 4, backgroundColor: '#F3F4F6', borderRadius: 12, marginBottom: 24 }, tab: { flex: 1, minHeight: 48, padding: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 9 }, activeTab: { backgroundColor: C.paper }, tabLabel: { color: C.muted, fontWeight: '600', fontSize: 14 }, cardTitle: { color: C.ink, fontSize: 24, lineHeight: 32, fontWeight: '600', marginBottom: 8 }, forgot: { alignItems: 'flex-end', marginTop: -12, marginBottom: 8 }, divider: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 24 }, line: { flex: 1, height: 1, backgroundColor: C.line },
});
