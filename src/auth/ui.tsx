import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import createIconSet from '@expo/vector-icons/createIconSet';
import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json';
import { C } from '../theme';
const Feather = createIconSet(glyphs, 'atlas-feather', require('../../assets/Feather.ttf'));
export function AuthIcon({ name, size = 20, color = C.muted }: { name: keyof typeof glyphs; size?: number; color?: string }) { return <Feather name={name} size={size} color={color} accessible={false} />; }
export function Action({ label, onPress, loading = false, disabled = false, secondary = false }: { label: string; onPress: () => void; loading?: boolean; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading} onPress={onPress} style={({ pressed }) => [a.action, secondary && a.secondary, (disabled || loading) && { opacity: 0.6 }, pressed && { opacity: 0.7 }]}>{loading && <ActivityIndicator color={secondary ? C.accent : C.paper} />}<Text style={[a.actionText, { color: secondary ? C.accent : C.paper }]}>{label}</Text></Pressable>;
}
export function TextAction({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }} onPress={onPress} style={({ pressed }) => [a.textAction, pressed && { opacity: 0.6 }, disabled && { opacity: 0.5 }]}><Text style={a.textActionLabel}>{label}</Text></Pressable>; }
export function Field({ label, error, password = false, ...props }: TextInputProps & { label: string; error?: string; password?: boolean }) {
  const [show, setShow] = useState(false);
  return <View style={a.field}><Text style={a.label}>{label}</Text><View style={[a.inputWrap, !!error && { borderColor: C.red }]}><TextInput {...props} accessibilityLabel={label} accessibilityHint={error} secureTextEntry={password && !show} autoCapitalize={props.autoCapitalize ?? 'none'} autoCorrect={false} placeholderTextColor={C.muted} style={[a.input, props.style]} />{password && <Pressable accessibilityRole="button" accessibilityLabel={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onPress={() => setShow(v => !v)} style={a.eye}><AuthIcon name={show ? 'eye-off' : 'eye'} /></Pressable>}</View>{!!error && <Text accessibilityRole="alert" style={a.fieldError}>{error}</Text>}</View>;
}
export function Banner({ text, error = false }: { text: string; error?: boolean }) { return text ? <View style={a.banner}><Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[a.bannerText, error && { color: C.red }]}>{text}</Text></View> : null; }
export function GoogleSignInButton({ onPress, loading, disabled }: { onPress: () => void; loading: boolean; disabled: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Continue with Google" accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading} onPress={onPress} style={({ pressed }) => [a.google, disabled && { opacity: 0.55 }, pressed && { opacity: 0.7 }]}>{loading ? <ActivityIndicator color={C.accent} /> : <Image source={require('../../assets/google-g.png')} style={{ width: 20, height: 20 }} accessible={false} />}<Text style={a.googleText}>{loading ? 'Connecting to Google…' : 'Continue with Google'}</Text></Pressable>;
}
export const a = StyleSheet.create({
  action: { minHeight: 52, backgroundColor: C.accent, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, secondary: { backgroundColor: C.pale }, actionText: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  textAction: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 10 }, textActionLabel: { color: C.accent, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  field: { marginBottom: 18 }, label: { color: C.ink, fontSize: 14, fontWeight: '600', marginBottom: 8 }, inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#A8AEB8', borderRadius: 10, backgroundColor: C.paper }, input: { flex: 1, minWidth: 0, minHeight: 52, padding: 14, color: C.ink, fontSize: 16 }, eye: { minWidth: 48, minHeight: 52, justifyContent: 'center', alignItems: 'center' }, fieldError: { marginTop: 6, color: C.red, fontSize: 13, lineHeight: 19 },
  banner: { padding: 14, backgroundColor: C.pale, borderRadius: 10, marginBottom: 18 }, bannerText: { color: C.ink, fontSize: 14, lineHeight: 21 }, body: { color: C.muted, fontSize: 15, lineHeight: 23 }, small: { color: C.muted, fontSize: 12, lineHeight: 19 },
  google: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', minHeight: 52, borderWidth: 1, borderColor: '#747775', borderRadius: 12, padding: 14, backgroundColor: C.paper }, googleText: { color: '#1F1F1F', fontSize: 15, fontWeight: '600' },
});
