import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { Keyboard } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { PushNotifications } from '@capacitor/push-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export const APP_VERSION = '1.0.0';

const PUSH_TOKEN_STORAGE_KEY = 'gb_native_push_token';
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'tel:', 'mailto:', 'sms:']);
let pushListenersAttached = false;
let onFreshPushTokenCallback: ((token: string) => void) | null = null;

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

function getConfiguredApiBase(): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!envBase) return '';
  if (!/^https?:\/\//i.test(envBase)) return '';
  return envBase;
}

/**
 * Resolves relative `/api/...` paths against `VITE_API_BASE_URL` when running
 * inside the Capacitor native shell (or when explicitly configured).
 * On standard web/Hostinger deployments, returns the relative path unchanged.
 */
export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  const base = getConfiguredApiBase();
  if (!base) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Resolves uploaded media paths (`/uploads/...` or `/api/uploads/...`) for native WebViews.
 */
export function resolveAssetUrl(src: string): string {
  if (!src) return src;
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  if (src.startsWith('/uploads/') || src.startsWith('/api/')) {
    return resolveApiUrl(src);
  }
  return src;
}

export function getStoredPushToken(): string | null {
  try {
    return window.localStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function hideNativeSplashScreen(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 200 });
  } catch {
    // Splash plugin unavailable or already hidden
  }
}

/**
 * Opens external links (WhatsApp, payment guides, documents) safely inside the
 * native in-app browser sheet on Android/iOS, or standard navigation on web.
 */
export async function openExternalUrl(rawUrl: string): Promise<void> {
  const target = rawUrl.trim();
  if (!target) return;
  try {
    const parsed = new URL(target, window.location.origin);
    if (!EXTERNAL_PROTOCOLS.has(parsed.protocol)) return;

    if (isNativeApp()) {
      if (parsed.protocol === 'tel:' || parsed.protocol === 'mailto:' || parsed.protocol === 'sms:') {
        window.location.href = parsed.href;
        return;
      }
      await Browser.open({ url: parsed.href, presentationStyle: 'popover' });
      return;
    }

    if (parsed.protocol === 'tel:' || parsed.protocol === 'mailto:' || parsed.protocol === 'sms:') {
      window.location.href = parsed.href;
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = parsed.href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  } catch {
    // Ignore malformed external URLs
  }
}

/**
 * Captures a photo from the native camera or photo library and returns a `File`
 * ready for the existing `/api/upload-photo` multipart endpoint.
 */
export async function pickNativePhoto(source: 'camera' | 'gallery' | 'prompt' = 'prompt'): Promise<File | null> {
  if (!isNativeApp()) return null;
  try {
    const perm = await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
    if (source === 'camera' && perm.camera === 'denied') return null;
    if (source === 'gallery' && perm.photos === 'denied') return null;

    const cameraSource =
      source === 'camera'
        ? CameraSource.Camera
        : source === 'gallery'
          ? CameraSource.Photos
          : CameraSource.Prompt;

    const photo = await Camera.getPhoto({
      source: cameraSource,
      resultType: CameraResultType.Base64,
      quality: 82,
      correctOrientation: true,
      allowEditing: false,
      saveToGallery: false,
    });

    if (!photo.base64String) return null;
    const format = (photo.format || 'jpeg').toLowerCase();
    const mime =
      format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    const binary = window.atob(photo.base64String);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    return new File([bytes], `gharbondhu-${Date.now()}.${ext}`, { type: mime });
  } catch {
    // User cancelled or permission denied
    return null;
  }
}

/**
 * Retrieves device coordinates using Capacitor Geolocation on native apps,
 * with clean fallback to the standard browser Geolocation API on web.
 */
export async function getCurrentPositionNative(): Promise<{ latitude: number; longitude: number } | null> {
  if (isNativeApp()) {
    try {
      const currentPerm = await Geolocation.checkPermissions();
      if (currentPerm.location !== 'granted' && currentPerm.coarseLocation !== 'granted') {
        const reqPerm = await Geolocation.requestPermissions({ permissions: ['location'] });
        if (reqPerm.location !== 'granted' && reqPerm.coarseLocation !== 'granted') {
          return null;
        }
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: false,
        timeout: 7000,
        maximumAge: 600_000,
      });
      return {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
    } catch {
      return null;
    }
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return null;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 600_000 }
    );
  });
}

export async function getNativeNetworkStatus(): Promise<boolean> {
  if (!isNativeApp()) {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
  try {
    const status = await Network.getStatus();
    return Boolean(status.connected);
  } catch {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
}

export function subscribeNativeNetworkStatus(callback: (connected: boolean) => void): () => void {
  if (!isNativeApp()) {
    const on = () => callback(true);
    const off = () => callback(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }

  let active = true;
  let handle: { remove: () => Promise<void> } | null = null;
  void Network.addListener('networkStatusChange', (status) => {
    if (active) callback(Boolean(status.connected));
  }).then((listener) => {
    handle = listener;
  });

  return () => {
    active = false;
    void handle?.remove();
  };
}

/**
 * Uploads the native FCM/APNs device token for the currently signed-in user.
 * User identity is derived strictly from the server session cookie.
 */
export async function syncNativePushTokenToServer(explicitToken?: string | null): Promise<boolean> {
  if (!isNativeApp()) return false;
  const token = (explicitToken || getStoredPushToken() || '').trim();
  if (token.length < 16) return false;
  const platform = getNativePlatform();
  if (platform === 'web') return false;
  try {
    const res = await fetch(resolveApiUrl('/api/notifications/devices'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'GharBondhu',
      },
      body: JSON.stringify({
        token,
        platform,
        appVersion: APP_VERSION,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Requests push notification permission, stores the device token, and triggers sync
 * whenever Firebase/APNs issues or refreshes a token.
 */
export async function registerNativePushNotifications(
  onNotificationReceived?: (payload: { title?: string; body?: string; data?: Record<string, unknown> }) => void,
  onNotificationAction?: (data: Record<string, unknown>) => void,
  onTokenRegistered?: (token: string) => void
): Promise<string | null> {
  if (!isNativeApp()) return null;
if (import.meta.env.VITE_FIREBASE_PUSH_ENABLED !== 'true') return null;
  if (onTokenRegistered) {
    onFreshPushTokenCallback = onTokenRegistered;
  }
  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') return null;

    if (!pushListenersAttached) {
      pushListenersAttached = true;
      await PushNotifications.addListener('registration', (token) => {
        try {
          window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token.value);
        } catch {
          // Ignore storage restrictions
        }
        onFreshPushTokenCallback?.(token.value);
      });
      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        onNotificationReceived?.({
          title: notification.title,
          body: notification.body,
          data: (notification.data as Record<string, unknown>) || undefined,
        });
      });
      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = (action.notification.data as Record<string, unknown>) || {};
        onNotificationAction?.(data);
      });
    }

    await PushNotifications.register();
    return getStoredPushToken();
  } catch {
    // Expected if Firebase google-services.json / APNs entitlements are not yet added
    return null;
  }
}

export interface NativeAppVersionInfo {
  appName: string;
  latestVersion: string;
  minSupportedVersion: string;
  forceUpdate: boolean;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da < db) return -1;
    if (da > db) return 1;
  }
  return 0;
}

export function extractRouteFromDeepLink(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'gharbondhu:') {
      const combined = `/${parsed.hostname}${parsed.pathname}`.replace(/\/+/g, '/');
      return combined.startsWith('/') ? combined : `/${combined}`;
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      const path = parsed.pathname || '/';
      return `${path}${parsed.search}`;
    }
    return null;
  } catch {
    return null;
  }
}

export interface InitNativeShellOptions {
  onDeepLink?: (path: string) => void;
  onAppResume?: () => void;
  onNotificationRoute?: (path: string) => void;
  onTokenRegistered?: (token: string) => void;
}

/**
 * Configures native StatusBar, Keyboard, Android back button, deep links,
 * and app lifecycle listeners when running inside Capacitor.
 */
export function initNativeShell(options: InitNativeShellOptions = {}): () => void {
  if (!isNativeApp()) {
    return () => {};
  }

  document.documentElement.classList.add('gb-native-app', `gb-platform-${getNativePlatform()}`);

  const handles: Array<{ remove: () => Promise<void> }> = [];

  void (async () => {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      if (getNativePlatform() === 'android') {
        await StatusBar.setBackgroundColor({ color: '#0F2342' });
        await StatusBar.setOverlaysWebView({ overlay: false });
      }
    } catch {
      // StatusBar unavailable
    }

    try {
      const kbShow = await Keyboard.addListener('keyboardWillShow', () => {
        document.documentElement.classList.add('gb-keyboard-open');
      });
      const kbHide = await Keyboard.addListener('keyboardWillHide', () => {
        document.documentElement.classList.remove('gb-keyboard-open');
      });
      handles.push(kbShow, kbHide);
    } catch {
      // Keyboard plugin unavailable
    }

    try {
      const backListener = await CapApp.addListener('backButton', ({ canGoBack }) => {
        const currentPath = window.location.pathname || '/';
        if (canGoBack && currentPath !== '/') {
          window.history.back();
        } else {
          void CapApp.exitApp();
        }
      });
      handles.push(backListener);
    } catch {
      // Back button handler unavailable
    }

    try {
      const urlListener = await CapApp.addListener('appUrlOpen', ({ url }) => {
        const path = extractRouteFromDeepLink(url);
        if (path) options.onDeepLink?.(path);
      });
      handles.push(urlListener);
    } catch {
      // App URL listener unavailable
    }

    try {
      const stateListener = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) options.onAppResume?.();
      });
      handles.push(stateListener);
    } catch {
      // Lifecycle listener unavailable
    }

    void registerNativePushNotifications(
      undefined,
      (data) => {
        if (typeof data.route === 'string' && data.route.startsWith('/')) {
          options.onNotificationRoute?.(data.route);
        }
      },
      (freshToken) => {
        options.onTokenRegistered?.(freshToken);
      }
    );
  })();

  return () => {
    document.documentElement.classList.remove('gb-native-app', `gb-platform-${getNativePlatform()}`, 'gb-keyboard-open');
    for (const h of handles) {
      void h.remove();
    }
  };
}
