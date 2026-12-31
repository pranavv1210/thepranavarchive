# Security and access

Cloudflare Access protects the custom host before the SPA loads. The API independently verifies an RS256 Access assertion against the configured team's JWKS, expected audience and issuer, expiry, and owner's email. Requests to an unprotected deployment URL still require the verified gateway assertion. The Vercel protection screen or Cloudflare's identity provider handles authentication outside the SPA.

Browser mutations require the configured archive Origin header. The API grants no cross-origin browser access to metadata. It validates UUIDs, fields and category pairs, media descriptors, byte size, and supported media signatures. Upload grants are restricted to server-generated immutable paths. Signed read URLs expire after 15 minutes and must be treated as bearer capabilities.

The actual service-role key belongs in server-side configuration only; a Supabase publishable key must never be substituted for it. The migration keeps the `wardrobe-images` Storage bucket private; the app accesses it through server-issued signed upload grants and expiring read URLs. Archive tables and privileged routines are restricted to the server role. The optional Realtime token is minted server-side and can subscribe only to the private invalidation channel; it grants no access to wardrobe tables or Storage. Keep the JWT signing secret on the server.

The API fails closed unless its owner boundary and cloud credentials are configured. Production readiness requires inspecting the actual remote schema and Storage configuration, applying reviewed migrations without resetting existing data, then live-testing the protected domain, direct Vercel origin, foreign account, signed media links, CRUD, Realtime, and cleanup schedule. Store deployment secrets in the host secret manager and rotate them there. Never paste a database password or privileged key into frontend configuration or source control.

[Cloudflare Access assertion verification](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
[Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
[Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)
