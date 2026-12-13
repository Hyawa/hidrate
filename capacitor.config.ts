import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.hidrate.app',
  appName: 'Hidrate',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_hidrate',
      iconColor: '#0ea5e9',
      sound: 'alarm.wav',
    },
  },
};

export default config;
