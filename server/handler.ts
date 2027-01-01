import { z } from "zod";
import { createArchiveData, type ArchiveData } from "./archive.js";
import { authorizeCron, authorizeOwner, createRealtimeSession } from "./authorization.js";
import { ArchiveError } from "./errors.js";
import { listQuerySchema, metadataPatchSchema, uploadRequestSchema, uuidSchema } from "./validation.js";

const noCache = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const MAX_JSON_BYTES = 32 * 1024;
type HandlerDependencies = {
  data: () => ArchiveData;
  owner: (request: Request) => Promise<string>;
  cron: (request: Request) => void;
  realtime: (ownerId: string) => ReturnType<typeof createRealtimeSession>;
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noCache });
}

async function parseBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    throw new ArchiveError(415, "invalid_content_type", "Send item fields as JSON.");
  }
  if (Number(request.headers.get("content-length")) > MAX_JSON_BYTES) {
    throw new ArchiveError(413, "payload_too_large", "Item details are too large.");
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_JSON_BYTES) {
    throw new ArchiveError(413, "payload_too_large", "Item details are too large.");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new ArchiveError(400, "invalid_json", "The item details are invalid.");
  }
  return schema.parse(body);
}

function routeSegments(url: URL) {
  const raw = url.pathname === "/api/archive"
    ? url.searchParams.get("archivePath") ?? ""
    : url.pathname.replace(/^\/api\//, "");
  return raw.replace(/\/$/, "").split("/");
}

export function createArchiveHandler(dependencies: HandlerDependencies = {
  data: createArchiveData,
  owner: authorizeOwner,
  cron: authorizeCron,
  realtime: createRealtimeSession,
}) {
  return async function handleRequest(request: Request) {
    try {
      const url = new URL(request.url);
      const [route, id, action, ...extra] = routeSegments(url);
      const method = request.method;
      const collection = id === undefined;
      const item = id !== undefined && action === undefined;
      if (route === "cleanup" && collection && method === "GET") {
        dependencies.cron(request);
        const results = await dependencies.data().cleanup();
        return json(results, results.failed ? 502 : 200);
      }

      const ownerId = await dependencies.owner(request);
      const data = dependencies.data();
      if (extra.length === 0) {
        if (collection && method === "GET") {
          if (route === "status") return json({ mode: "cloud" });
          if (route === "categories") return json({ categories: await data.categories() });
          if (route === "realtime") return json({ realtime: await dependencies.realtime(ownerId) });
          if (route === "items" || route === "backup") {
            const options = listQuerySchema.parse(Object.fromEntries(url.searchParams));
            return json(await (route === "items" ? data.list(options) : data.backup(options)));
          }
        }
        if (route === "items" && item) {
          const itemId = uuidSchema.parse(id);
          if (method === "GET") return json({ item: await data.item(itemId) });
          if (method === "PATCH") {
            const patch = await parseBody(request, metadataPatchSchema);
            return json({ item: await data.update(itemId, patch) });
          }
          if (method === "DELETE") {
            await data.delete(itemId);
            return new Response(null, { status: 204, headers: noCache });
          }
        }
        if (route === "uploads") {
          if (collection && method === "POST") {
            return json(await data.begin(await parseBody(request, uploadRequestSchema)), 201);
          }
          if (item && method === "DELETE") {
            await data.cancel(uuidSchema.parse(id));
            return new Response(null, { status: 204, headers: noCache });
          }
          if (action === "finalize" && method === "POST") {
            return json({ item: await data.finalize(uuidSchema.parse(id)) });
          }
        }
      }
      return json({ error: { code: "not_found", message: "This archive action was not found." } }, 404);
    } catch (error) {
      if (error instanceof ArchiveError) {
        return json({ error: { code: error.code, message: error.message } }, error.status);
      }
      if (error instanceof z.ZodError) {
        const issue = error.issues[0];
        const field = issue?.path.join(".");
        const message = field ? `Check the ${field.replaceAll("_", " ")} field.` : "Check the item details.";
        return json({ error: { code: "validation_failed", message } }, 422);
      }
      console.error("Unexpected archive API failure", error instanceof Error ? error.name : "Unknown");
      return json({ error: { code: "unexpected_error", message: "The archive could not complete this action." } }, 500);
    }
  };
}
