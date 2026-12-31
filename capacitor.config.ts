import type { CapacitorConfig } from '@capacitor/cli'
import { loadEnv } from 'vite'

const capacitorServerUrl = process.env.CAPACITOR_SERVER_URL
  || loadEnv('production', process.cwd(), 'CAPACITOR_SERVER_URL').CAPACITOR_SERVER_URL

const config: CapacitorConfig = {
  appId: 'com.pranav.archive',
  appName: 'The Pranav Archive',
  webDir: 'dist',
  backgroundColor: '#F7F5F0',
  server: {
    androidScheme: 'https',
    ...(capacitorServerUrl ? { url: capacitorServerUrl, cleartext: false } : {}),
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
