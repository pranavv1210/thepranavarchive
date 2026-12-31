# Screen implementation matrix

Routes, components, and states below map the implemented application to the audited Stitch export. See the implementation progress log for verification and deployment status.

| Stitch screen | Route and component | Shared UI and data | Actions, desktop and mobile | Loading, empty, error | Implementation |
| --- | --- | --- | --- | --- | --- |
| Desktop splash | `/` · Splash | Wordmark, entry pill, desktop campaign image | Enter or open shopping check. Full-bleed landscape composition above tablet breakpoint. | Maintain a solid dark background during image load or failure. | Implemented |
| Mobile splash | `/` · Splash | Wordmark, entry pill, portrait campaign image | Enter or open shopping check. Portrait artwork and safe-area lower actions. | Maintain a solid dark background during image load or failure. | Implemented |
| Home | `/home` · Home | Shell, hero, search, chips, card grid. Recent items, favorites and collection links. | Browse, search, add, favorite, view and check. Feature and editorial sections stack and grid becomes two columns on phones. | Editorial hero and grid skeleton, first-piece prompt, retry. | Implemented |
| All categories | `/categories` · Categories | Shell, campaign masthead, visual collection tiles. Taxonomy, art and collection counts. | Open collection. Three desktop and two phone columns. | Loading counts or placeholders, zero count preserved, retry. | Implemented |
| Category detail | `/category/:slug` · Category | Shell, masthead, list toolbar, card grid. Taxonomy, items and query refinements. | Select collection filters and sort, open or favorite items. Wide grid and touch-friendly mobile controls. | Stable grid skeleton, add-to-category prompt, unknown collection or retry. | Implemented |
| Search results | `/search` · SearchResults | Search form, filter and sort controls, item cards. Query and metadata matches. | Refine, clear, open or favorite items. Desktop search stack, mobile two-column grid. | Query skeleton, start typing or no matches, retry. | Implemented |
| Item detail | `/item/:id` · ItemDetail | Gallery, segmented toggle, metadata and actions. Authorized item and available media. | View, switch photos, favorite, edit or delete. Desktop split layout, mobile media-first stack. | Detail skeleton, missing/deleted item, image fallback and retry. | Implemented |
| Add clothes | `/add` · AddClothes | File picker, photo panel, item form. Selected files, taxonomy and metadata. | Drag files, pick from gallery, capture, review, save or retry. Columns on desktop and stacked form on mobile. | Per-file processing, no photos prompt, validation and upload errors. | Implemented |
| Bulk review | `/add/review` · BulkReview | Queue card, form fields and progress. Per-file upload state and metadata. | Edit, save, remove or retry. Two desktop columns and one mobile column. | Progressive per-file status, return-to-add prompt, individual failed items. | Implemented |
| Edit item | `/item/:id/edit` · EditItem | Item form, photo pane and actions. Persisted item, taxonomy and optional replacement file. | Save, cancel, or replace the photo. Desktop split, mobile stack. | Prefill loading, missing item, preserve drafts and show save errors. | Implemented |
| Favorites | `/favorites` · Favorites | Shell and card grid. Favorited items. | Open, unfavorite and browse. Wide desktop grid, two mobile columns. | Stable grid skeleton, browse prompt, retry. | Implemented |
| Shopping Check | `/shopping-check` · ShoppingCheck | Hero query form, result summary and comparison cards. Query, attributes and match reasons. | Enter or refine criteria, inspect match or add a piece. Horizontal desktop controls and stacked mobile rows. | Pending matches, initial and no-match states, retry. | Implemented |
| Image viewer | Item detail overlay · Viewer | Dialog, gallery controls and media variants. Current item and media loading state. | Close, zoom, switch variant. Centered contained photo and responsive toolbar. | Pending image, fallback and retry for a photo that fails to load. | Implemented |
| Filters | Collection/search overlays · FilterDialog | Dialog or sheet, grouped chips and actions. Taxonomy, available metadata and active filters. | Apply or clear, dismiss through standard dialog interactions. Desktop dialog and mobile bottom sheet. | Options may load, unavailable choices omitted, host page handles query failure. | Implemented |
| Sort | Collection/search overlays · CollectionControls | Dialog or sheet and single-select rows. Active sort value and supported options. | Select order or close. Desktop dialog and mobile bottom sheet. | Local interaction. Host page handles pending, empty and failed results. | Implemented |
| Delete confirmation | Item detail overlay · DeleteDialog | Dialog, photo preview, cancel and destructive button. Current item and mutation state. | Cancel or confirm. Centered responsive card. | Disable concurrent submit, missing item handled by route, inline retry on failure. | Implemented |
| Empty states | Shared route state · Empty | Icon, restrained heading and CTA. Owning route and reason. | Open picker, browse, clear or add. Compose one state at the point of recovery. | Used after successful empty resolution. Error and pending states are owned by the route. | Implemented |
| Loading states | Shared route state · Skeleton and upload progress | Skeleton blocks and status text. Pending requests and per-file processing progress. | Preserve geometry and allow continued navigation. Reduce columns with host layout. | Transition to results, empty or an actionable error. | Implemented |
| Settings | `/settings` · Settings | Shell, preference rows and download/restore controls. Saved defaults, metadata and images. | Change preferences, back up, export or restore. Narrow desktop column and mobile stack. | Busy status, empty export where valid, retry import/export failures. | Implemented |

## Implementation sequence

1. Establish routing, shared wardrobe data contracts, build, lint and test entry points.
2. Build tokens, typography, shell, responsive grids and accessible overlays.
3. Implement visual browsing, detail, favorites, filters, search and Shopping Check over shared item state.
4. Implement metadata forms and the progressive image processing and upload queue.
5. Integrate private cloud storage, persisted data, archive utilities, and gateway protection.
6. Validate full flows, all requested widths and visual parity. Apply production configuration only behind a verified boundary.
