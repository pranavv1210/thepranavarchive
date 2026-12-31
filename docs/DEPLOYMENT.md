# Deployment

## Local application

Use Node 22, run `npm ci`, then `npm run dev`. The checked-in `.env.example` is a template; `.env.local` contains only public project settings. Local cloud requests use the protected API and will fail closed until the server credentials and Access gateway are configured. Do not place wardrobe data or privileged credentials in the browser environment. For isolated UI tests only, set `VITE_ARCHIVE_MODE=local`; that adapter is empty by default, stays in IndexedDB, and never syncs to Supabase.

## Cloud application

The repository contains the cloud deployment configuration. The dedicated Supabase project, production Vercel environment, and Cloudflare Access application still need to be provisioned and verified.

1. Confirm the Supabase project URL and inspect its live schema, existing migrations, and Storage objects before applying anything. Link the intended project, review `supabase migration list` and run `supabase db push --dry-run`; resolve schema conflicts before applying anything. The additive migration configures the private `wardrobe-images` bucket for originals, catalog images, and thumbnails; it does not copy or delete objects in any older bucket. Do not reset or drop existing data.
2. In Supabase, obtain the actual service-role secret separately. The publishable key is not a service-role credential. Import the repository into Vercel as a Vite project, use `npm run build` with `dist` as its output, and set server-side values from [.env.example](../.env.example) in Vercel's encrypted environment settings. Never define the service-role key under a `VITE_` name.
3. Route the deployment through a proxied Cloudflare custom hostname. In Cloudflare Zero Trust, create a self-hosted Access application for the whole archive host. Allow only the archive owner's identity. Copy its audience and the team's Access issuer to Vercel, and set `ARCHIVE_ORIGIN` to the public HTTPS origin. Use Vercel Deployment Protection for preview deployment URLs where available.
4. Deploy with `VITE_ARCHIVE_MODE=cloud` and verify `GET /api/status` returns `{"mode":"cloud"}` when authenticated through the archive host. Verify the direct deployment API rejects requests that have no verified Access assertion. Test with a second identity and a private browsing session.
5. Enable the daily cleanup route with `CRON_SECRET`. Check the Vercel cron run history and confirm expired tickets and deleted objects clear from Storage.
6. To enable private Supabase Realtime, configure the publishable key and the Supabase JWT signing secret server-side, then confirm the migration's private broadcast policy exists. Verify add, edit, delete, and favorite changes in two authorized sessions, including reconnect after network loss. The app does not poll; while Realtime is unavailable it refreshes when a session reconnects or returns to the foreground.

## Backups

Use Settings to export the archive with its media. Keep the resulting file in private storage. For infrastructure backups, export the database with the Supabase backup or dump workflow and separately copy the private Storage objects, preserving their full paths. Restore both into a fresh private project, verify the references and counts, then switch cloud environment variables.

[Supabase database backups](https://supabase.com/docs/guides/platform/backups)
[Vercel function limits](https://vercel.com/docs/functions/limitations)
[Cloudflare Access setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-apps/)
