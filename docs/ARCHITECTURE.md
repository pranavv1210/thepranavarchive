# Architecture

The React SPA shares a wardrobe service across the collection, item, favorite, search, and upload routes. It uses IndexedDB during local development and the Vercel API when built in cloud mode. Both adapters use the same item and upload contracts. IndexedDB stores image blobs locally. Vercel delegates cloud persistence to Supabase Postgres and private Storage.

| Layer | Responsibility |
| --- | --- |
| React Router and shared layout | Page navigation, deep links, mobile and desktop controls |
| Wardrobe adapter | Inventory reads, metadata mutations, image access, client state |
| Browser image processing | Local previews, orientation-aware resizing, catalog and thumbnail WebP |
| Vercel API | Owner authorization, request validation, signing, upload verification, database access |
| Supabase Postgres | Taxonomy, item metadata, upload lifecycle, durable storage cleanup |
| Supabase Storage | Private original, catalog, and thumbnail objects |
| Supabase Realtime | Optional private invalidation channel with an authenticated polling fallback |

## Image lifecycle

The queue can process files independently. When an item is submitted, the browser sends proposed metadata and declared file sizes to the API. The API records an upload ticket, allocates three immutable object paths, and grants temporary signed upload URLs. Browser PUT requests go directly to private Supabase Storage. On finalize, the server verifies the stored bytes and declared sizes, then commits the item and upload status in a database transaction. The browser retries individual files using the same ticket and keeps the queue available after partial failure.

Cloud inventory returns temporary signed read URLs. The browser downloads files directly while building an export. JSON API requests remain small, including on Vercel's default function payload limit. Expired, canceled, and deleted objects are removed by durable cleanup jobs through the Storage API. Second cleanup passes account for uploads that finish before an issued URL expires.

## Synchronization

Client mutations invalidate the shared inventory snapshot. Optional Realtime messages contain an invalidation event only. Clients refetch through the protected API and replace their snapshot by item ID. Refresh on focus and polling maintain synchronization when Realtime is unavailable.

## Demo mode and mobile packaging

Without `VITE_ARCHIVE_MODE=cloud`, the app uses the local IndexedDB adapter and a centralized seed list from `src/data/demoWardrobe.ts`. Demo records are inserted once, receive UUIDs, and use local placeholder WebP assets. They never overwrite existing IndexedDB records and are separate from cloud inventory. Switching to cloud mode uses the existing protected Vercel/Supabase adapter.

The web build includes an auto-updating PWA manifest and service worker. The `android/` directory is a Capacitor project generated from the same Vite bundle. It adds status-bar, app lifecycle/back navigation, keyboard, network, and splash integration. Gallery and camera capture use native WebView file inputs; a dedicated Capacitor Camera plugin is intentionally omitted until JDK 21 is available for that plugin release.

## Implementation order

Finish the Stitch audit and screen map, establish the shared UI and service contracts, wire the local wardrobe and upload flows, then integrate the cloud adapter and verify the same user journeys against the deployment. Run lint, strict type checks, unit and API tests, browser tests, and the production build before pushing.
