# GharBondhu Mobile Build Guide (Android & iOS)

GharBondhu uses **Capacitor 8** to package the existing React 19 + TypeScript + Vite web application into native **Android** (`com.gharbondhu.app`) and **iOS** (`com.gharbondhu.app`) apps without duplicating business logic or disrupting the Hostinger Node.js deployment.

## 1. Environment Configuration

Before building native bundles pointing to your live backend, set these variables:

### Native Build Environment (`.env.production` or CI secrets)
```env
VITE_API_BASE_URL=https://api.yourdomain.com
VITE_APP_URL=https://yourdomain.com
```
> Leave `VITE_API_BASE_URL` blank for standard Web / Hostinger deployments so relative `/api/...` URLs continue to work unchanged.

### Backend Server Environment (Hostinger)
```env
ALLOW_CAPACITOR_ORIGINS=true
CORS_ALLOWED_ORIGINS=https://yourdomain.com
COOKIE_SAME_SITE=none
COOKIE_SECURE=true
APP_LATEST_VERSION=1.0.0
APP_MIN_SUPPORTED_VERSION=1.0.0
```
- `ALLOW_CAPACITOR_ORIGINS=true` allows credentialed API calls from `https://localhost` (Android WebView) and `capacitor://localhost` (iOS WebView).
- When using separate domains (`https://localhost` -> `https://api.yourdomain.com`), browsers and WebViews require `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` over HTTPS.

## 2. Sync Web Build to Native Projects

```bash
npm run cap:sync
# Equivalent to: npm run build && npx cap sync
```

## 3. Android Build (Debug & Signed Release APK / AAB)

### Prerequisites
- **JDK 21** (required by Capacitor 8 / Android Gradle Plugin)
- **Android Studio** or **Android SDK Command-Line Tools** (`ANDROID_HOME` set, SDK Platform 35/36, Build-Tools installed)

### Debug APK
```bash
cd android
./gradlew assembleDebug
```
Output:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```

### Generate Release Keystore (one time, store securely OUTSIDE git)
```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore gharbondhu-release.jks \
  -alias gharbondhu \
  -keyalg RSA -keysize 2048 -validity 10000
```

### Configure Release Signing
Copy `android/keystore.properties.example` to `android/keystore.properties` (gitignored) and fill in your real values:
```properties
storeFile=/absolute/path/to/gharbondhu-release.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=gharbondhu
keyPassword=YOUR_KEY_PASSWORD
```

### Signed Release APK & Play Store AAB
```bash
cd android
./gradlew assembleRelease   # APK
./gradlew bundleRelease     # Play Store AAB
```
Outputs:
```text
android/app/build/outputs/apk/release/app-release.apk
android/app/build/outputs/bundle/release/app-release.aab
```

### Android Firebase Push Notifications (Optional)
1. Download `google-services.json` from Firebase Console for package `com.gharbondhu.app`.
2. Place it at `android/app/google-services.json` (gitignored).
3. `android/app/build.gradle` automatically enables the `com.google.gms.google-services` plugin once the file exists.

## 4. iOS Build (macOS + Xcode Required)

iOS builds **cannot** be compiled on Linux or Windows.

### Prerequisites
- **macOS** with **Xcode 16+**
- **Apple Developer Program** account (for device testing, TestFlight, APNs push, and App Store)

### Open & Archive in Xcode
```bash
npm run cap:ios
# Opens ios/App/App.xcodeproj (uses Swift Package Manager CapApp-SPM)
```
1. Select the **App** target -> **Signing & Capabilities**.
2. Choose your Apple Developer **Team** (bundle ID: `com.gharbondhu.app`, version `1.0.0`).
3. Enable **Push Notifications** and set `aps-environment` to `production` in `ios/App/App/App.entitlements` for TestFlight/App Store archives.
4. For Firebase push delivery on iOS, add `GoogleService-Info.plist` (gitignored) to `ios/App/App/` and upload your APNs Auth Key (`.p8`) in Firebase Console.
5. For Universal Links, host `/.well-known/apple-app-site-association` on your domain and uncomment `com.apple.developer.associated-domains` in `App.entitlements`.
6. Use **Product -> Archive** to upload to TestFlight / App Store Connect.

## 5. Deep Links Reference
- Custom scheme (configured): `gharbondhu://customer/bookings`, `gharbondhu://login`, `gharbondhu://provider/register`, `gharbondhu://partner`
- Verified HTTPS links (commented templates ready):
  - Android: `/.well-known/assetlinks.json` + uncomment `autoVerify="true"` intent filter in `android/app/src/main/AndroidManifest.xml`
  - iOS: `/.well-known/apple-app-site-association` + uncomment `associated-domains` in `ios/App/App/App.entitlements`
