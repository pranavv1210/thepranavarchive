# Test plan

Run `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build` before merging. Install Chromium with `npx playwright install chromium` and run `npm run test:e2e` for browser coverage. Keep browser reports and screenshots in the test output directories.

## Browser journeys

| Journey | Expected behavior |
| --- | --- |
| Splash, home, categories, detail, back | The splash entry opens the wardrobe directly. Navigation identifies the active section, deep links reload, and Back restores the previous view. |
| Search, filter, sort | Search matches garment metadata. Combined filters affect the same results, active filters are visible and clearable, and sorting changes their order. |
| Item detail, favorite, edit, delete | Items display populated metadata, original and catalog images open correctly, edits and favorites persist on refresh, and deletion requires confirmation. |
| Single and bulk upload | Selected photos preview independently, valid photos save, invalid and oversized photos fail with a message, and retry preserves the affected item's metadata. |
| Upload delivery failures | A partial batch still saves valid items. Repeated submit does not create duplicate rows. Failed metadata creation rolls back newly uploaded objects or leaves a durable cleanup record. |
| Shopping Check | Exact, similar, and related shade matches show the metadata behind the result. Unmatched queries show a clear empty state. |
| Settings and export | Export downloads the intended archive and presents errors if the server cannot produce it. |
| Keyboard and accessibility | Navigation, forms, and dialogs use accessible names. Focus stays visible, moves into dialogs, and returns afterward. Escape closes dismissible dialogs. Check landmarks, photo descriptions, contrast, and reduced motion. |

## Responsive and visual review

Check 1440, 1280, 1024, 768, 390, and 360 CSS pixels in Chromium. Review navigation, grid columns, photo proportions, tap targets, labels, input focus, and horizontal overflow. Capture the corresponding routes and open overlays as test artifacts where practical. Compare against the Stitch reference for typography, spacing, images, color, and glass treatment. Automated layout assertions supplement visual review.

## Integration and production

Use synthetic photos and disposable data in repeatable tests. Run destructive scenarios only on the local service or a dedicated test Supabase project. Exercise private bucket access, server validation, upload compensation, image signing, and cross-session data refresh in the configured environment. After setting up production access protection, confirm the archive rejects unauthenticated access and verify authorized read, upload, edit, export, and delete. Record local, mocked, and live verification separately in the implementation progress log.

## Executed verification

| Check | Result |
| --- | --- |
| Vitest | 19 passed across wardrobe logic, archive backup, and mocked API integration. |
| Chromium | 12 passed, including wardrobe navigation, persistent CRUD, cross-tab favorites, filter and sort, Shopping Check, photo variants and replacement, backup restore, and partial bulk upload with retry and duplicate-submit protection. |
| Responsive | Ten route captures at each of 1440, 1280, 1024, 768, 390, and 360 pixels. All passed overflow and browser console checks. |
| Accessibility | Axe WCAG 2.0 and 2.1 A/AA smoke checks passed on home, categories, and upload. Keyboard checks covered dialog Escape and focus return. |
| Visual comparison | Compared representative desktop and mobile routes and populated item/dialog states against Stitch. Focused reruns confirmed the mobile filter footer remains visible and the viewer shows the complete photo at 1×. |

Live Supabase migrations, Storage and Realtime delivery, and hosted access protection require a configured environment for verification. The browser suite uses the local IndexedDB archive and the API suite uses test doubles.
