# The Pranav Archive

A private, visual wardrobe for cataloging clothes, footwear, and accessories. Browse collections, save favorites, compare a possible purchase with the pieces you own, and keep the original and catalog versions of each photo.

## Run locally

Requires Node.js 22.12 or newer in the Node 22 release line.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Choose **Enter Archive** and add a photo to start your collection. The local app starts with an empty wardrobe. Its editorial photography comes from the Stitch reference. Local pieces and photos stay in IndexedDB in the current browser profile. The in-progress upload queue stays available while navigating within the app.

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
