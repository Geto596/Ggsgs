// Capacitor configuration for building a standalone Android APK from the Vite dist bundle
export default {
  appId: 'com.lastsurvivors.game',
  appName: 'آخر الناجين',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: true,
    backgroundColor: '#151713',
  },
  server: {
    androidScheme: 'https',
  },
};
