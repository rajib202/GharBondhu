import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

// Optional live-reload dev server URL strictly via environment variable.
// Never hardcode localhost/LAN dev URLs into committed config or production builds.
const liveReloadServerUrl = process.env.CAPACITOR_SERVER_URL?.trim() || undefined;

const config: CapacitorConfig = {
  appId: 'com.gharbondhu.app',
  appName: 'GharBondhu',
  webDir: 'dist',
  backgroundColor: '#0F2342',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    ...(liveReloadServerUrl
      ? {
          url: liveReloadServerUrl,
          cleartext: liveReloadServerUrl.startsWith('http://'),
        }
      : {}),
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: process.env.CAPACITOR_DEBUG === 'true',
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2500,
      launchAutoHide: false,
      backgroundColor: '#0F2342',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0F2342',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: KeyboardResize.Body,
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
