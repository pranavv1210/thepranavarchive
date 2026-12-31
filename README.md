# The Pranav Archive

A private, visual wardrobe for cataloging clothes, footwear, and accessories. Browse collections, save favorites, compare a possible purchase with the pieces you own, and keep the original and catalog versions of each photo.

## Run locally

Requires Node.js 22.12 or newer in the Node 22 release line.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. The app defaults to the protected cloud API; the supplied publishable key is public configuration only and does not authorize access to the private wardrobe. The owner-protected API also requires server-side Supabase credentials and Cloudflare Access settings. Use the configured protected archive origin for live data. `VITE_ARCHIVE_MODE=local` is reserved for isolated browser tests and stores only items added in that browser; it never seeds demo records or syncs with the cloud.

## Install as an app

The production web build is a PWA: open it in Chrome or Edge and use **Install app**. The repository also includes an Android Capacitor project. See [Android installation](docs/ANDROID_INSTALLATION.md) for the secure hosted-origin setup, signed release workflow, APK path, and installation steps.

```sh
npm run android:sync
npm run android:debug
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Release builds require a private signing keystore and the environment variables documented in [Android installation](docs/ANDROID_INSTALLATION.md):

```sh
npm run android:open
npm run android:release
```

Live use requires the Supabase migration and server-side secrets plus the Cloudflare Access owner gateway. The Android WebView must point at the same HTTPS Access-protected origin; a publishable key alone is not sufficient.

The native shell provides safe-area/status-bar handling, Android back navigation, keyboard behavior, connectivity reporting, splash assets, an installable launcher identity, and HTML5 gallery/camera image selection.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite uses a separate local Vite server and isolated browser profiles.

## Deploy the private archive

The cloud build uses Vercel, a dedicated Supabase database and private Storage bucket, and a Cloudflare Access owner policy. Follow [Deployment](docs/DEPLOYMENT.md) and [Security](docs/SECURITY.md) before using the cloud archive. The API requires verified owner access. The repository's cloud integration has local test coverage and still requires live production verification.

## Back up and move your collection

In **Settings**, choose **Back Up Now** for a ZIP containing metadata and all image variants, or **Export Catalog** for JSON metadata. **Restore** adds pieces from a ZIP and skips existing IDs. Portable ZIPs support up to 4,000 pieces and 256 MiB of uncompressed contents. Use the infrastructure backup procedure for larger cloud archives. A restored item receives new archive timestamps.

## Project references

Install Git LFS and run `git lfs pull` to download the large source reference files if they are missing from your checkout.

- [Stitch design audit](docs/DESIGN_REFERENCE_AUDIT.md)
- [Screen implementation matrix](docs/SCREEN_IMPLEMENTATION_MATRIX.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [API contracts](docs/API_CONTRACTS.md)
- [Test plan](docs/TEST_PLAN.md)
- [Implementation progress](docs/IMPLEMENTATION_PROGRESS.md)
