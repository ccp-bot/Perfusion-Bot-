import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.corperfusion.app',
  appName: 'COR Perfusion AI',
  webDir: 'www',
  server: {
    url: 'https://perfusion-bot.vercel.app',
    cleartext: false,
    androidScheme: 'https',
    iosScheme: 'https',
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#080b12',
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: '#080b12',
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Light status/navigation bar icons on COR's dark background
      style: 'DARK',
      insetsHandling: 'css',
    },
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#000000',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#080b12',
    },
    Keyboard: {
      resize: 'native',
      style: 'DARK',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
