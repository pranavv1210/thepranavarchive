# Security and access

The app signs in through Supabase Auth using the owner's existing email/password account; it provides no signup flow. Disable new user signups in Supabase Auth. Each API request carries the Supabase access token as a bearer token. The server verifies it with Supabase Auth and compares the verified user ID with server-only `SUPABASE_OWNER_ID`. Missing, invalid, expired, and non-owner tokens are rejected before archive data is accessed. This check applies equally to the normal hostname and direct Vercel deployment URLs.

Browser mutations must have an Origin matching the API request origin. The API grants no cross-origin browser access to metadata. It validates UUIDs, fields and category pairs, media descriptors, byte size, and supported media signatures. Upload grants are restricted to server-generated immutable paths. Signed read URLs expire after 15 minutes and must be treated as bearer capabilities.

The actual service-role key belongs in server-side configuration only; a Supabase publishable/anon key must never be substituted for it. The migrations keep the `wardrobe-images` Storage bucket private; the app accesses it through server-issued signed upload grants and expiring read URLs. Archive tables and privileged routines are restricted to the server role. The optional Realtime token is minted server-side for the verified owner and can subscribe only to the private invalidation channel; it grants no access to wardrobe tables or Storage. Keep its JWT signing secret on the server.

The API fails closed unless its owner boundary and cloud credentials are configured. Production readiness requires inspecting the actual remote schema and Storage configuration, applying reviewed migrations without resetting existing data, and live-testing sign-in, direct Vercel API access, a non-owner account, signed media links, CRUD, Realtime (if enabled), and cleanup. Store deployment secrets in the host secret manager and rotate them there. Never paste a database password or privileged key into frontend configuration or source control.

[Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
[Supabase password authentication](https://supabase.com/docs/guides/auth/passwords)
[Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)
