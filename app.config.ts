import type { ConfigContext, ExpoConfig } from 'expo/config';
/** Google needs no Firebase configuration. Its Expo plugin only changes iOS URL schemes. */
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = [...(config.plugins || [])];
  if (iosClientId) {
    const reversed = iosClientId.split('.').reverse().join('.');
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: reversed }]);
  }
  return { ...config, name: 'Channel Atlas', slug: 'channel-atlas', scheme: 'channelatlas', plugins };
};
