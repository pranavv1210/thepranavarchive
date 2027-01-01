# Android installation

## Prerequisites

- Node.js 22 and Android Studio/Android SDK installed.
- A deployed HTTPS archive origin with Supabase Auth and the server-side owner settings configured.
- The existing Supabase Auth email/password account. The APK contains no database password or privileged Supabase key.

Set `CAPACITOR_SERVER_URL` in the ignored `.env.local` to the deployed app's HTTPS origin. Capacitor loads the hosted app inside a native WebView; sign in with the same Supabase email/password account used on the web. The app sends its Supabase access token to same-origin API routes. Do not use the Supabase project URL as this value.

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

The optional AI model weights and WebAssembly runtimes are excluded from the APK. The hosted app downloads the selected model/runtime only when its optional feature is enabled; cutouts require WebGPU and never fall back to CPU inference. Set `CAPACITOR_SERVER_URL` to the deployed HTTPS app origin for sign-in, archive access, and optional model downloads. See [image recognition and cutout limitations](./IMAGE_RECOGNITION.md) before enabling local AI on a lower-memory phone.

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

An APK build only verifies packaging. Before personal use, configure the hosted app origin and server-side secrets, disable public Supabase signups, apply reviewed migrations without resetting data, and test sign-in, CRUD, image upload, Realtime, and updates on a physical device. Never treat a successful local build as evidence that the live Supabase project is ready.
