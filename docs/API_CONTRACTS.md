# API contracts

All paths are same origin. Cloud routes require a verified owner identity at the gateway. JSON errors have the shape `{ error: { code, message } }`. Cloud JSON uses `Cache-Control: private, no-store`.

| Method and path | Request | Response |
| --- | --- | --- |
| GET `/api/status` | — | `{mode: "cloud"}` |
| GET `/api/categories` | — | `{categories: [{slug, name, subcategories: string[]}]}` |
| GET `/api/items` | Optional search, category, subcategory, and sort parameters | `{items, nextCursor?}` |
| GET `/api/backup` | Optional cursor for a complete metadata and media manifest | `{format, version, categories, items, nextCursor?}` |
| GET `/api/items/:id` | — | `{item}` |
| PATCH `/api/items/:id` | Nonempty subset of editable metadata | `{item}` |
| DELETE `/api/items/:id` | — | 204 |
| POST `/api/uploads` | `{id, metadata, files: {original, catalog, thumbnail}}` | `{id, uploads, uploaded}`. `uploads` contains grants for pending variants keyed by name. `uploaded` lists variants already in Storage. |
| POST `/api/uploads/:id/finalize` | — | `{item}` |
| DELETE `/api/uploads/:id` | — | 204 |
| GET `/api/realtime` | — | `{realtime: null}` or `{realtime: {url, key, token, topic, expiresAt}}` |
| GET `/api/cleanup` | Vercel Cron bearer credential | Cleanup counters |

Item metadata uses `name`, `category`, `subcategory`, `primary_color`, `secondary_colors`, `brand`, `pattern`, `fit`, `style`, `occasion`, `season`, `material`, `description`, and `is_favorite`. Responses add `id`, `created_at`, `updated_at`, `original_image_url`, `clean_image_url`, and `thumbnail_image_url`. Category stores the slug and subcategory stores its matching label. The name limit is 120 characters, color limit is 80, and description limit is 2,000. Other optional text fields are limited to 120 characters. Secondary colors accept up to 10 values.

A descriptor contains `type` and `size` in bytes. Originals allow JPEG, PNG, WebP, AVIF, GIF, and BMP up to 20 MiB. Catalog and thumbnail inputs must be WebP and are limited to 2 MiB and 512 KiB respectively. Each upload grant includes `path`, `token`, and `url`. Send a direct PUT to the exact URL with the original Blob and its declared `Content-Type`. A repeated upload to an existing immutable object can proceed to finalize after the remaining objects are present. Finalization verifies all three objects. Cancel an invalid ticket and request a new UUID for a replacement file.

Include `replaceId`, the existing wardrobe item ID, to replace an item's photos using a fresh ticket ID. Finalization updates the same item atomically, preserves its favorite status and creation date, and schedules cleanup of the previous versions.

`GET /api/items` accepts `q`, `category`, `subcategory`, `primary_color`, `brand`, `style`, `pattern`, `fit`, `occasion`, `season`, `material`, and `sort`. Sort values are `newest`, `oldest`, `name-asc`, and `name-desc`. Use the returned `nextCursor` as the next request's `cursor` value.

Exports and portable backups use the inventory and its signed read URLs. Follow `nextCursor` when present. Private bytes travel directly from Storage to the browser.
