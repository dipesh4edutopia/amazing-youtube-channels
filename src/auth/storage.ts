import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { APP_KEY } from './config';
import type { SessionStore } from './core';
const key = `channel-atlas.auth.${APP_KEY}.v1`;
/** Native sessions use the OS keystore. Web storage is scoped to this app's origin. */
export const sessionStore: SessionStore = Platform.OS === 'web' ? {
  read: () => AsyncStorage.getItem(key), write: value => AsyncStorage.setItem(key, value), clear: () => AsyncStorage.removeItem(key),
} : {
  read: () => SecureStore.getItemAsync(key),
  write: value => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(key),
};
