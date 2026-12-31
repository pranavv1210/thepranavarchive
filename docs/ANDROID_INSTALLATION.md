# Android installation

## Prerequisites

- Node.js 22 and Android Studio/Android SDK installed.
- A deployed HTTPS archive origin protected by the configured Cloudflare Access owner policy.
- Server-side Supabase service-role and Access settings deployed to the API host. The APK contains no database password or privileged Supabase key.

Set `CAPACITOR_SERVER_URL` in the ignored `.env.local` to the same Access-protected HTTPS origin configured as `ARCHIVE_ORIGIN`. Capacitor loads the hosted app inside a native WebView, so it has no browser address bar and the API remains same-origin behind Access. Sign in through the configured Access identity provider when prompted. Do not use the Supabase project URL as this value.

## Build a debug APK

From the repository root in PowerShell:

```powershell
npm ci
npm run android:debug
```

The APK is generated at `android\app\build\outputs\apk\debug\app-debug.apk`. Connect an Android phone with USB debugging enabled and install it with:

```powershell
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```

Alternatively, copy the APK to the phone, open it from the Files app, and allow installation from that source when Android asks. A debug APK is signed with the debug key and is for development.

The optional local clothing cutout model is not bundled in the APK. Enabling it downloads about 176 MiB once; model inference stays on-device. See [image recognition and cutout limitations](./IMAGE_RECOGNITION.md) before using it on a lower-memory phone.

## Build a signed personal release APK

Create a private signing key once and keep a secure backup. Never commit or share the keystore:

```powershell
keytool -genkeypair -v -keystore "$HOME\archive-release.jks" -keyalg RSA -keysize 2048 -validity 10000 -alias archive-release
```

In the same PowerShell session, set the values (enter passwords interactively rather than saving them in `.env` or the repository), then build:

```powershell
$env:ARCHIVE_RELEASE_KEYSTORE = "$HOME\archive-release.jks"
$env:ARCHIVE_RELEASE_STORE_PASSWORD = "<keystore-password>"
$env:ARCHIVE_RELEASE_KEY_ALIAS = "archive-release"
$env:ARCHIVE_RELEASE_KEY_PASSWORD = "<key-password>"
npm run android:release
```

The signed APK is generated at `android\app\build\outputs\apk\release\app-release.apk`. Transfer and install it using the same phone steps as the debug APK. Keep the application ID `com.pranav.archive` and the same keystore for all future releases; increment `versionCode` in `android\app\build.gradle` for every update. A release signed with a different key cannot update an existing installation. Wardrobe items and photos remain in the protected Supabase project, not in the APK.

## Current verification boundary

An APK build only verifies packaging. Before personal use, configure the real protected archive origin and server-side secrets, apply the reviewed database migration, and test sign-in, CRUD, image upload, Realtime, and updates on a physical device. Emulators and devices must be authorized by Cloudflare Access. Never treat a successful local build as evidence that the live Supabase project is ready.
