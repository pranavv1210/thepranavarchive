# Architecture

The React SPA shares a wardrobe service across the collection, item, favorite, search, and upload routes. It uses the protected Vercel API by default and in production. An empty IndexedDB adapter is available only when `VITE_ARCHIVE_MODE=local` is explicitly selected for isolated browser tests; it never seeds records or synchronizes with cloud data. Vercel delegates cloud persistence to Supabase Postgres and private Storage.

| Layer | Responsibility |
| --- | --- |
| React Router and shared layout | Page navigation, deep links, mobile and desktop controls |
| Wardrobe adapter | Inventory reads, metadata mutations, image access, client state |
| Browser image processing | Local previews, orientation-aware resizing, catalog and thumbnail WebP |
| Vercel API | Owner authorization, request validation, signing, upload verification, database access |
| Supabase Postgres | Taxonomy, item metadata, upload lifecycle, durable storage cleanup |
| Supabase Storage | Private original, catalog, and thumbnail objects |
| Supabase Realtime | Private invalidation channel with authenticated reconnect and foreground refresh |

## Image lifecycle

The queue can process files independently. When an item is submitted, the browser sends proposed metadata and declared file sizes to the API. The API records an upload ticket, allocates three immutable object paths, and grants temporary signed upload URLs. Browser PUT requests go directly to private Supabase Storage. On finalize, the server verifies the stored bytes and declared sizes, then commits the item and upload status in a database transaction. The browser retries individual files using the same ticket and keeps the queue available after partial failure.

Cloud inventory returns temporary signed read URLs. The browser downloads files directly while building an export. JSON API requests remain small, including on Vercel's default function payload limit. Expired, canceled, and deleted objects are removed by durable cleanup jobs through the Storage API. Second cleanup passes account for uploads that finish before an issued URL expires.

## Synchronization

Client mutations update the shared inventory snapshot. Realtime messages contain an invalidation event only; clients refetch through the protected API and replace their snapshot. Subscription reconnects use bounded backoff, and focus/online events trigger refreshes. The client does not poll.

## Mobile packaging

The web build includes an auto-updating PWA manifest and service worker. The `android/` directory is a Capacitor project using the stable `com.pranav.archive` application ID. Android can load the same-origin app from its HTTPS Cloudflare Access-protected host in a native WebView; its UI has no browser address bar and all wardrobe data remains in Supabase. Release builds use a user-owned signing key supplied through local environment variables.

## Implementation order

The checked-in Supabase migration and protected API require live-project review and deployment before real cloud operation. Run lint, strict type checks, unit and API tests, browser tests, and the production build; separately verify Access, Supabase CRUD/Storage, Realtime, and Android installation against the provisioned project.
