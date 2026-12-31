import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.pranav.archive',
  appName: 'The Pranav Archive',
  webDir: 'dist',
  backgroundColor: '#F7F5F0',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#F7F5F0',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
}

export default config
