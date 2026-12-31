import { createHash, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { ArchiveError } from "./errors.js";

const remoteKeySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const realtimeTopic = "wardrobe:changes";

function readGatewaySettings(env: NodeJS.ProcessEnv) {
  const origin = env.ARCHIVE_ORIGIN;
  const issuer = env.ARCHIVE_ACCESS_ISSUER?.replace(/\/$/, "");
  const audience = env.ARCHIVE_ACCESS_AUDIENCE;
  const owner = env.ARCHIVE_OWNER_EMAIL?.trim().toLowerCase();
  if (!origin || !issuer || !audience || !owner) {
    throw new ArchiveError(503, "not_configured", "The private archive gateway is not configured.");
  }
  return { origin: new URL(origin).origin, issuer, audience, owner };
}

export async function authorizeOwner(request: Request, env = process.env) {
  const { origin, issuer, audience, owner } = readGatewaySettings(env);
  const assertion = request.headers.get("cf-access-jwt-assertion");
  if (!assertion) {
    throw new ArchiveError(401, "access_required", "Open the archive through its private address.");
  }
  let keySet = remoteKeySets.get(issuer);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    remoteKeySets.set(issuer, keySet);
  }
  try {
    const { payload } = await jwtVerify(assertion, keySet, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub"],
    });
    if (typeof payload.email !== "string" || payload.email.toLowerCase() !== owner) {
      throw new ArchiveError(403, "owner_required", "This archive is private.");
    }
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError(401, "invalid_access", "Your archive access expired. Open its private address again.");
  }

  const requestOrigin = request.headers.get("origin");
  if (request.method !== "GET" && requestOrigin !== origin) {
    throw new ArchiveError(403, "wrong_origin", "Open this action from the private archive.");
  }
}

export function authorizeCron(request: Request, env = process.env) {
  const secret = env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    throw new ArchiveError(401, "access_required", "Scheduled worker authorization is required.");
  }
}

export async function createRealtimeSession(env = process.env) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_REALTIME_JWT_SECRET: secret } = env;
  if (!url || !key || !secret) return null;
  const expiration = Math.floor(Date.now() / 1000) + 900;
  const token = await new SignJWT({ role: "authenticated", archive_watch: true })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setAudience("authenticated")
    .setSubject("7e616999-a500-4e18-9c9f-29dd6f139972")
    .setIssuedAt()
    .setExpirationTime(expiration)
    .sign(new TextEncoder().encode(secret));
  return { url, key, token, topic: realtimeTopic, expiresAt: new Date(expiration * 1000).toISOString() };
}
