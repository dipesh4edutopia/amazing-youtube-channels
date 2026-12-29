import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config';
type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let moduleCache: GoogleModule | undefined;
export function nativeGoogle() {
  if (Platform.OS === 'web' || Constants.appOwnership === 'expo') return null;
  try { return moduleCache ?? (moduleCache = require('@react-native-google-signin/google-signin')); } catch { return null; }
}
export function googleUnavailableReason() {
  if (Platform.OS === 'web') return 'Google sign-in is available in the installed Android/iOS app. You can use email here.';
  if (Platform.OS === 'ios' && !GOOGLE_IOS_CLIENT_ID) return 'Google sign-in needs the iOS app configuration. You can use email or continue as a guest.';
  return nativeGoogle() ? null : 'Google sign-in needs an installed app build. In Expo Go, use email or continue as a guest.';
}
export async function googleIdToken(): Promise<string | null> {
  const lib = nativeGoogle();
  if (!lib) throw new Error(googleUnavailableReason() || 'Google sign-in is unavailable.');
  lib.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, ...(GOOGLE_IOS_CLIENT_ID ? { iosClientId: GOOGLE_IOS_CLIENT_ID } : {}), offlineAccess: false });
  try {
    if (Platform.OS === 'android') await lib.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await lib.GoogleSignin.signIn();
    if (response.type === 'cancelled') return null;
    if (!response.data.idToken) throw new Error('Google did not return a sign-in token. Please try email sign-in.');
    return response.data.idToken;
  } catch (error) {
    if ((error as { code?: string }).code === lib.statusCodes.SIGN_IN_CANCELLED) return null;
    if (String((error as { code?: string | number }).code) === '10') throw new Error('Google sign-in needs the app signing key registered. Please use email sign-in.');
    throw error;
  }
}
export async function signOutGoogle() { const lib = nativeGoogle(); if (lib) await lib.GoogleSignin.signOut().catch(() => {}); }
