import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createArchiveData } from "../../server/archive";
import { authorizeOwner } from "../../server/authorization";
import { ArchiveError } from "../../server/errors";
import { createArchiveHandler } from "../../server/handler";
import { categories } from "../../shared/categories";

const itemId = "42139a96-1ddd-4952-a86c-ca3427a417b3";
const replacementId = "42139a96-1ddd-4952-a86c-ca3427a417b4";
const origin = "https://archive.example.test";
const teamIssuer = "https://wardrobe.cloudflareaccess.com";
const metadata = {
  name: "Navy Polo",
  category: "tops",
  subcategory: "Polo Shirts",
  primary_color: "Navy",
  secondary_colors: [],
  is_favorite: false,
};
const jpeg = Uint8Array.of(255, 216, 255, 224, 12);
const webp = new TextEncoder().encode("RIFF0000WEBPVP8 ");
const files = {
  original: { type: "image/jpeg", size: jpeg.byteLength },
  catalog: { type: "image/webp", size: webp.byteLength },
  thumbnail: { type: "image/webp", size: webp.byteLength },
};

const env = {
  ARCHIVE_ORIGIN: origin,
  ARCHIVE_ACCESS_ISSUER: teamIssuer,
  ARCHIVE_ACCESS_AUDIENCE: "test-archive",
  ARCHIVE_OWNER_EMAIL: "owner@example.test",
  SUPABASE_URL: "https://supabase.example.test",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
};

function request(path: string, method = "GET", body?: unknown) {
  return new Request(origin + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("archive gateway", () => {
  let ownerToken: string;
  let wrongIdentityToken: string;
  let wrongAudienceToken: string;
  let jwks: Awaited<ReturnType<typeof exportJWK>>;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    jwks = { ...await exportJWK(publicKey), kid: "archive-test" };
    function token(email: string, audience = env.ARCHIVE_ACCESS_AUDIENCE) {
      return new SignJWT({ email })
        .setProtectedHeader({ alg: "RS256", kid: "archive-test" })
        .setSubject("fixture-account")
        .setIssuer(teamIssuer)
        .setAudience(audience)
        .setExpirationTime("5m")
        .sign(privateKey);
    }
    [ownerToken, wrongIdentityToken, wrongAudienceToken] = await Promise.all([
      token(env.ARCHIVE_OWNER_EMAIL), token("visitor@example.test"), token(env.ARCHIVE_OWNER_EMAIL, "other-app"),
    ]);
  });

  it("validates the gateway audience, owner identity, and mutation origin", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ keys: [jwks] }));
    const owner = new Request(origin, { headers: { "Cf-Access-Jwt-Assertion": ownerToken } });
    await expect(authorizeOwner(owner, env)).resolves.toBeUndefined();
    for (const [token, status] of [[wrongIdentityToken, 403], [wrongAudienceToken, 401]] as const) {
      const visitor = new Request(origin, { headers: { "Cf-Access-Jwt-Assertion": token } });
      await expect(authorizeOwner(visitor, env)).rejects.toMatchObject({ status });
    }
    const foreignMutation = new Request(origin, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": ownerToken, Origin: "https://unrelated.example.test" },
    });
    await expect(authorizeOwner(foreignMutation, env)).rejects.toMatchObject({ code: "wrong_origin" });
  });

  it("denies a direct visit before creating a service-role client", async () => {
    const data = vi.fn();
    const handle = createArchiveHandler({
      data, owner: (input) => authorizeOwner(input, env), cron: vi.fn(), realtime: vi.fn(),
    });
    const response = await handle(request("/api/items"));
    expect(response.status).toBe(401);
    expect(data).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("Vercel archive API", () => {
  const setup = () => {
    const item = { ...metadata, id: itemId };
    const data = {
      list: vi.fn(async () => ({ items: [item], nextCursor: "80" })),
      backup: vi.fn(async () => ({ format: "the-pranav-archive", version: 1, categories, items: [item] })),
      categories: vi.fn(async () => categories),
      item: vi.fn(async () => item),
      update: vi.fn(async () => ({ ...item, is_favorite: true })),
      delete: vi.fn(),
      begin: vi.fn(async () => ({ id: replacementId, uploads: {}, uploaded: ["original"] })),
      finalize: vi.fn(async () => item),
      cancel: vi.fn(),
      cleanup: vi.fn(async () => ({ expired: 1, removed: 2, failed: 0 })),
    };
    const handle = createArchiveHandler({
      data: () => data as unknown as ReturnType<typeof createArchiveData>,
      owner: vi.fn(), realtime: async () => null,
      cron: (input) => {
        if (input.headers.get("authorization") !== "Bearer test-cron") {
          throw new ArchiveError(401, "access_required", "Worker credentials required");
        }
      },
    });
    return { data, handle };
  };

  it("dispatches both direct and Vercel-rewritten requests and validates list filters", async () => {
    const { data, handle } = setup();
    const loginStatus = await handle(request("/api/status"));
    expect(await loginStatus.json()).toEqual({ mode: "cloud" });
    const items = await handle(request("/api/archive?archivePath=items&currency=unused&q=polo&cursor=80&sort=oldest"));
    expect(await items.json()).toMatchObject({ items: [{ id: itemId }] });
    expect(data.list).toHaveBeenCalledWith({ q: "polo", cursor: 80, sort: "oldest" });
    const list = await handle(request("/api/categories"));
    expect(await list.json()).toEqual({ categories });
    const backup = await handle(request("/api/backup"));
    expect(await backup.json()).toMatchObject({ format: "the-pranav-archive", items: [{ id: itemId }] });
    const invalid = await handle(request("/api/items?cursor=negative"));
    expect(invalid.status).toBe(422);
  });

  it("supports item reads and mutations while rejecting unknown fields", async () => {
    const { data, handle } = setup();
    expect((await handle(request(`/api/items/${itemId}`))).status).toBe(200);
    const invalid = await handle(request(`/api/items/${itemId}`, "PATCH", { service_role: true }));
    expect(invalid.status).toBe(422);
    expect(data.update).not.toHaveBeenCalled();
    const patched = await handle(request(`/api/items/${itemId}`, "PATCH", { is_favorite: true }));
    expect(await patched.json()).toMatchObject({ item: { is_favorite: true } });
    expect((await handle(request(`/api/items/${itemId}`, "DELETE"))).status).toBe(204);
  });

  it("validates upload files and wires replacement, finalization, and cancellation", async () => {
    const { data, handle } = setup();
    const begin = { id: replacementId, replaceId: itemId, metadata, files };
    const invalid = await handle(request("/api/uploads", "POST", {
      ...begin, files: { ...files, catalog: { ...files.catalog, type: "image/svg+xml" } },
    }));
    expect(invalid.status).toBe(422);
    expect(data.begin).not.toHaveBeenCalled();
    const valid = await handle(request("/api/uploads", "POST", begin));
    expect(valid.status).toBe(201);
    expect(data.begin).toHaveBeenCalledWith(begin);
    const saved = await handle(request(`/api/uploads/${replacementId}/finalize`, "POST"));
    expect(await saved.json()).toMatchObject({ item: { id: itemId } });
    const cancelled = await handle(request(`/api/uploads/${replacementId}`, "DELETE"));
    expect(cancelled.status).toBe(204);
  });

  it("requires scheduled-worker authorization for cleanup", async () => {
    const { data, handle } = setup();
    expect((await handle(request("/api/cleanup"))).status).toBe(401);
    expect(data.cleanup).not.toHaveBeenCalled();
    const authorized = new Request(origin + "/api/cleanup", { headers: { Authorization: "Bearer test-cron" } });
    expect((await handle(authorized)).status).toBe(200);
    expect(data.cleanup).toHaveBeenCalledOnce();
  });
});

describe("private Supabase image verification", () => {
  const paths = { original: "originals/item.jpg", catalog: "catalog/item.webp", thumbnail: "thumbnails/item.webp" };

  function mockCloud(missingThumbnail = false, incorrectJpeg = false) {
    const calls = vi.fn(async (input: URL | Request | string, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname === "/rest/v1/wardrobe_uploads") {
        return Response.json({
          id: itemId, state: "pending", replace_id: null, metadata, paths, files,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        });
      }
      if (url.pathname === "/rest/v1/rpc/wardrobe_finalize_upload") {
        return Response.json({
          ...metadata, id: itemId, original_image_path: paths.original,
          clean_image_path: paths.catalog, thumbnail_image_path: paths.thumbnail,
        });
      }
      if (url.pathname === "/storage/v1/object/sign/wardrobe-images") {
        if (init?.method !== "POST") throw new Error("Expected read URL signing request");
        return Response.json(Object.values(paths).map((path) => ({
          path, signedURL: `/object/sign/wardrobe-images/${path}?token=fixture`,
        })));
      }
      if (url.pathname.startsWith("/storage/v1/object/wardrobe-images/")) {
        const isOriginal = url.pathname.endsWith(".jpg");
        if (missingThumbnail && url.pathname.endsWith(paths.thumbnail)) {
          return Response.json({ message: "Object missing" }, { status: 404 });
        }
        const bytes = isOriginal ? (incorrectJpeg ? new Uint8Array(jpeg.length) : jpeg) : webp;
        return new Response(bytes, { headers: { "Content-Type": isOriginal ? "image/jpeg" : "image/webp" } });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });
    vi.stubGlobal("fetch", calls);
    return calls;
  }

  it("commits only after verifying all three variants and returns signed image URLs", async () => {
    const calls = mockCloud();
    const item = await createArchiveData(env).finalize(itemId);
    expect(item).toMatchObject({ id: itemId, original_image_url: expect.stringContaining("?token=fixture") });
    expect(item).not.toHaveProperty("original_image_path");
    const requested = calls.mock.calls.map(([url]) => String(url));
    const finalize = requested.findIndex((url) => url.endsWith("/rpc/wardrobe_finalize_upload"));
    expect(requested.slice(0, finalize).filter((url) =>
      url.includes("/storage/v1/object/wardrobe-images/"))).toHaveLength(3);
    expect(requested.some((url) =>
      url.includes("/storage/v1/object/sign/wardrobe-images"))).toBe(true);
  });

  it.each([
    [true, false, "upload_incomplete"],
    [false, true, "invalid_image"],
  ])("keeps a ticket pending after an invalid or partial upload", async (missing, invalid, code) => {
    const calls = mockCloud(missing, invalid);
    await expect(createArchiveData(env).finalize(itemId)).rejects.toMatchObject({ code });
    expect(calls.mock.calls.some(([url]) => String(url).includes("/rpc/wardrobe_finalize_upload"))).toBe(false);
  });
});
