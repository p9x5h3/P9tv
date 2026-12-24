import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.p9tv.app',
  appName: 'P9TV',
  webDir: 'dist',
  backgroundColor: '#09090B',
  android: {
    backgroundColor: '#09090B',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
