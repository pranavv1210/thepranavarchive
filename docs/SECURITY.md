# Security and access

Cloudflare Access protects the custom host before the SPA loads. The API independently verifies an RS256 Access assertion against the configured team's JWKS, expected audience and issuer, expiry, and owner's email. Requests to an unprotected deployment URL still require the verified gateway assertion. The Vercel protection screen or Cloudflare's identity provider handles authentication outside the SPA.

Browser mutations require the configured archive Origin header. The API grants no cross-origin browser access to metadata. It validates UUIDs, fields and category pairs, media descriptors, byte size, and supported media signatures. Upload grants are restricted to server-generated immutable paths. Signed read URLs expire after 15 minutes and must be treated as bearer capabilities.

The service key belongs in server-side configuration only. The private Storage bucket has no anonymous reads or writes. Archive tables and privileged routines are restricted to the server role. Optional Supabase Realtime credentials may subscribe to one private invalidation channel. They grant no access to wardrobe tables or Storage. Keep the signing secret on the server.

The API fails closed unless its owner boundary and cloud credentials are configured. Production readiness requires a live test of the protected domain, direct Vercel origin, foreign account, signed media links, and cleanup schedule. Store deployment secrets in the host secret manager and rotate them there.

[Cloudflare Access assertion verification](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
[Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
[Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)
