import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import { ArchiveError } from "./errors.js";

const realtimeTopic = "wardrobe:changes";

function readSupabaseSettings(env: NodeJS.ProcessEnv) {
  const url = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerId = env.SUPABASE_OWNER_ID;
  if (!url || !serviceRoleKey || !ownerId) {
    throw new ArchiveError(503, "not_configured", "Private archive authentication is not configured.");
  }
  return { url, serviceRoleKey, ownerId };
}

export async function authorizeOwner(request: Request, env = process.env) {
  const { url, serviceRoleKey, ownerId } = readSupabaseSettings(env);
  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1];
  if (!accessToken) {
    throw new ArchiveError(401, "access_required", "Sign in to access your private archive.");
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let user;
  try {
    const result = await supabase.auth.getUser(accessToken);
    if (result.error) {
      if (result.error.status === 401 || result.error.status === 403) {
        throw new ArchiveError(401, "invalid_access", "Your sign-in has expired. Sign in again.");
      }
      throw new ArchiveError(503, "auth_unavailable", "Supabase could not verify your sign-in.");
    }
    user = result.data.user;
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError(503, "auth_unavailable", "Supabase could not verify your sign-in.");
  }

  if (user.id !== ownerId) {
    throw new ArchiveError(403, "owner_required", "This archive is private.");
  }

  const requestOrigin = request.headers.get("origin");
  if (request.method !== "GET" && requestOrigin !== new URL(request.url).origin) {
    throw new ArchiveError(403, "wrong_origin", "Open this action from the private archive.");
  }
  return user.id;
}

export function authorizeCron(request: Request, env = process.env) {
  const secret = env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    throw new ArchiveError(401, "access_required", "Scheduled worker authorization is required.");
  }
}

export async function createRealtimeSession(ownerId: string, env = process.env) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_REALTIME_JWT_SECRET: secret } = env;
  if (!url || !key || !secret) return null;
  const expiration = Math.floor(Date.now() / 1000) + 900;
  const token = await new SignJWT({ role: "authenticated", archive_watch: true })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setAudience("authenticated")
    .setSubject(ownerId)
    .setIssuedAt()
    .setExpirationTime(expiration)
    .sign(new TextEncoder().encode(secret));
  return { url, key, token, topic: realtimeTopic, expiresAt: new Date(expiration * 1000).toISOString() };
}
