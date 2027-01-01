# Deployment

## Local application

Use Node 22, run `npm ci`, then `npm run dev`. The checked-in `.env.example` is a template. Local cloud sign-in requires `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; API requests also require the server-side settings below. Do not place wardrobe data or privileged credentials in the browser environment. For isolated UI tests only, set `VITE_ARCHIVE_MODE=local`; that adapter is empty by default, stays in IndexedDB, and never syncs to Supabase.

## Cloud application

The repository contains the cloud deployment configuration. Configure Supabase Auth and Vercel as follows; the backend fails closed unless the owner ID and server credentials are set.

1. Confirm the intended Supabase project and existing Auth user. Keep using that user; retrieve its UUID from the Supabase Auth users page for `SUPABASE_OWNER_ID`. Enable email/password sign-in and disable **Allow new users to sign up**. No app signup flow exists, and the API separately rejects every user ID except the configured owner.
2. Inspect the live schema, migration history, and Storage objects before applying anything. Link the intended project, review `supabase migration list`, and run `supabase db push --dry-run`; resolve conflicts before applying migrations. The existing migrations keep wardrobe tables and the `wardrobe-images` bucket private. Do not reset or drop existing data.
3. Import the repository into Vercel as a Vite project, use `npm run build` with `dist` as its output, and set the following project variables for the required deployment environments:
   - `VITE_SUPABASE_URL` — the Supabase project URL.
   - `VITE_SUPABASE_ANON_KEY` — the Supabase publishable key (or existing legacy anon key); this is public and enables Auth only.
   - `SUPABASE_URL` — the same project URL, for server functions.
   - `SUPABASE_SERVICE_ROLE_KEY` — the Supabase service-role secret; server-side only, never a `VITE_` variable.
   - `SUPABASE_OWNER_ID` — the existing Auth user's UUID.
   - `CRON_SECRET` — a strong random secret used by the scheduled cleanup endpoint.
   - `VITE_ARCHIVE_MODE=cloud`.

   Remove any obsolete gateway settings from Vercel. The app and API use Supabase Auth directly and need no external identity gateway.
4. Deploy and verify the login with the existing account, then confirm `/api/status` returns `{"mode":"cloud"}` when sent that user's Supabase access token. Confirm missing, invalid, and non-owner tokens are rejected, and that direct access to the Vercel URL does not bypass API authorization.
5. Check Vercel cron history and confirm expired upload tickets and deleted objects clear from private Storage.
6. Optional private Realtime requires `SUPABASE_PUBLISHABLE_KEY` (the same public project key) and `SUPABASE_REALTIME_JWT_SECRET` (the signing secret) on the server only. The signing secret is required to mint the owner-scoped `archive_watch` JWT; never put it in a `VITE_` variable or browser bundle. If either setting is omitted, Realtime is intentionally disabled without a connection-failure warning; the app still refreshes on reconnect/foreground and ordinary CRUD remains available. When enabled, verify add, edit, delete, and favorite changes across two signed-in sessions, including token refresh and reconnect after network loss.

## Backups

Use Settings to export the archive with its media. Keep the resulting file in private storage. For infrastructure backups, export the database with the Supabase backup or dump workflow and separately copy the private Storage objects, preserving their full paths. Restore both into a fresh private project, verify the references and counts, then switch cloud environment variables.

[Supabase database backups](https://supabase.com/docs/guides/platform/backups)
[Vercel function limits](https://vercel.com/docs/functions/limitations)
