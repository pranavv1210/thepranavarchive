# Deployment

## Local application

Use Node 22, run `npm ci`, then `npm run dev`. The local adapter stores clothes and pictures in IndexedDB in the current browser. Export local edits before changing browsers or clearing site data.

## Cloud application

The repository contains the cloud deployment configuration. The dedicated Supabase project, production Vercel environment, and Cloudflare Access application still need to be provisioned and verified.

1. Provision Supabase, configure Storage to permit the 20 MiB application limit, and apply the migrations with `supabase link` and `supabase db push` in the intended project.
2. Import the repository into Vercel as a Vite project. Use `npm run build` with `dist` as its output. Set the variables in [.env.example](../.env.example) for the intended environment.
3. Route the deployment through a proxied Cloudflare custom hostname. In Cloudflare Zero Trust, create a self-hosted Access application for the whole archive host. Allow only the archive owner's identity. Copy its audience and the team's Access issuer to Vercel, and set `ARCHIVE_ORIGIN` to the public HTTPS origin. Use Vercel Deployment Protection for preview deployment URLs where available.
4. Deploy with `VITE_ARCHIVE_MODE=cloud` and verify `GET /api/status` returns `{"mode":"cloud"}` when authenticated through the archive host. Verify the direct deployment API rejects requests that have no verified Access assertion. Test with a second identity and a private browsing session.
5. Enable the daily cleanup route with `CRON_SECRET`. Check the Vercel cron run history and confirm expired tickets and deleted objects clear from Storage.
6. To enable optional private Supabase Realtime, configure the supplied publishable key and JWT signing settings. Verify a change in one window appears in another. Polling is available when the channel is not configured.

## Backups

Use Settings to export the archive with its media. Keep the resulting file in private storage. For infrastructure backups, export the database with the Supabase backup or dump workflow and separately copy the private Storage objects, preserving their full paths. Restore both into a fresh private project, verify the references and counts, then switch cloud environment variables.

[Supabase database backups](https://supabase.com/docs/guides/platform/backups)
[Vercel function limits](https://vercel.com/docs/functions/limitations)
[Cloudflare Access setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-apps/)
