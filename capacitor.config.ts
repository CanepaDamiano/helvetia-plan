import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ch.helvetiaplan.app',
  appName: 'HelvetiaPlan',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_helvetia',
      iconColor: '#D52B1E',
    },
  },
};

export default config;
