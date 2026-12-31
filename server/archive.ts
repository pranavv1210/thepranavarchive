import { createClient } from "@supabase/supabase-js";
import { ArchiveError } from "./errors.js";
import {
  filesSchema,
  filterFields,
  hasImageSignature,
  type FileDescriptors,
  type ListOptions,
  type Metadata,
  type Variant,
  variants,
} from "./validation.js";
import type { Category } from "../shared/categories.js";

const PAGE_SIZE = 80;
const IMAGE_URL_SECONDS = 900;
const STORAGE_BUCKET = "wardrobe-images";
const originalExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/bmp": "bmp",
} as const;

type Paths = Record<Variant, string>;
type Grants = Partial<Record<Variant, { path: string; token: string; url: string }>>;
type ItemRow = Metadata & {
  id: string;
  created_at: string;
  updated_at: string;
  original_image_path: string;
  clean_image_path: string;
  thumbnail_image_path: string;
  search_document?: string;
};
export type CloudItem = Omit<ItemRow,
  "original_image_path" | "clean_image_path" | "thumbnail_image_path" | "search_document"
> & {
  original_image_url: string;
  clean_image_url: string;
  thumbnail_image_url: string;
};
type UploadRow = {
  id: string;
  state: "pending" | "saved" | "cancelled";
  replace_id: string | null;
  expires_at: string;
  metadata: Metadata;
  paths: Paths;
  files: FileDescriptors;
};
export type UploadInput = {
  id: string;
  replaceId?: string | undefined;
  metadata: Metadata;
  files: FileDescriptors;
};
type ListResult = { items: CloudItem[]; nextCursor?: string };
type BackupResult = ListResult & { format: "the-pranav-archive"; version: 1; categories: Category[] };

export interface ArchiveData {
  list(options: ListOptions): Promise<ListResult>;
  backup(options: ListOptions): Promise<BackupResult>;
  categories(): Promise<Category[]>;
  item(id: string): Promise<CloudItem>;
  update(id: string, patch: Partial<Metadata>): Promise<CloudItem>;
  delete(id: string): Promise<void>;
  begin(input: UploadInput): Promise<{ id: string; uploads: Grants; uploaded: Variant[] }>;
  finalize(id: string): Promise<CloudItem>;
  cancel(id: string): Promise<void>;
  cleanup(): Promise<{ expired: number; removed: number; failed: number }>;
}

function databaseError(error: { code: string }) {
  switch (error.code) {
    case "PGRST116":
    case "P0002":
      return new ArchiveError(404, "not_found", "This archive entry could not be found.");
    case "23503":
      return new ArchiveError(422, "invalid_category", "Choose a subcategory in the selected category.");
    case "22023":
      return new ArchiveError(409, "upload_expired", "Start a new upload for this photo.");
    case "23505":
      return new ArchiveError(409, "conflict", "The archive changed while saving. Retry this action.");
    default:
      console.error("Archive database error", error.code);
      return new ArchiveError(502, "database_unavailable", "The archive database could not complete this action.");
  }
}

export function createArchiveData(env = process.env): ArchiveData {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new ArchiveError(503, "not_configured", "Cloud storage is not configured.");
  }
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const bucket = supabase.storage.from(STORAGE_BUCKET);

  async function withImageUrls(rows: ItemRow[]): Promise<CloudItem[]> {
    if (rows.length === 0) return [];
    const paths = rows.flatMap((row) =>
      [row.original_image_path, row.clean_image_path, row.thumbnail_image_path]);
    const { data, error } = await bucket.createSignedUrls(paths, IMAGE_URL_SECONDS);
    if (error) throw new ArchiveError(502, "storage_unavailable", "Archive images are unavailable.");
    const links = new Map(data.map(({ path, signedUrl }) => [path, signedUrl]));
    function imageUrl(path: string) {
      const url = links.get(path);
      if (!url) throw new ArchiveError(502, "storage_unavailable", "Archive images are unavailable.");
      return url;
    }
    return rows.map(({
      original_image_path, clean_image_path, thumbnail_image_path, search_document, ...item
    }) => {
      void search_document;
      return {
        ...item,
        original_image_url: imageUrl(original_image_path),
        clean_image_url: imageUrl(clean_image_path),
        thumbnail_image_url: imageUrl(thumbnail_image_path),
      };
    });
  }

  async function withImageUrl(row: ItemRow) {
    const [item] = await withImageUrls([row]);
    return item!;
  }

  async function readCategories(): Promise<Category[]> {
    const [groups, labels] = await Promise.all([
      supabase.from("wardrobe_categories").select("slug,name").order("display_order"),
      supabase.from("wardrobe_subcategories").select("category,name").order("display_order"),
    ]);
    if (groups.error) throw databaseError(groups.error);
    if (labels.error) throw databaseError(labels.error);
    return groups.data.map(({ slug, name }) => ({
      slug,
      name,
      subcategories: labels.data.filter(({ category }) => category === slug).map((label) => label.name),
    }));
  }

  async function listItems(options: ListOptions): Promise<ListResult> {
    let query = supabase.from("wardrobe_items").select("*");
    if (options.q) query = query.textSearch("search_document", options.q, { type: "websearch", config: "simple" });
    for (const field of filterFields) {
      const value = options[field];
      if (value) query = query.eq(field, value);
    }
    const sortField = options.sort.startsWith("name") ? "name" : "created_at";
    const ascending = options.sort === "oldest" || options.sort === "name-asc";
    const { data, error } = await query.order(sortField, { ascending })
      .order("id", { ascending }).range(options.cursor, options.cursor + PAGE_SIZE)
      .overrideTypes<ItemRow[], { merge: false }>();
    if (error) throw databaseError(error);
    const items = await withImageUrls(data.slice(0, PAGE_SIZE));
    if (data.length <= PAGE_SIZE) return { items };
    return { items, nextCursor: String(options.cursor + PAGE_SIZE) };
  }

  async function removeDueObjects(limit: number) {
    const { data, error } = await supabase.from("wardrobe_cleanup").select("id,paths")
      .lte("run_after", new Date().toISOString()).order("run_after").order("id").limit(limit);
    if (error) throw databaseError(error);
    if (!data.length) return { removed: 0, failed: 0 };
    const paths = [...new Set(data.flatMap((job) => job.paths as string[]))];
    const result = await bucket.remove(paths);
    if (result.error) {
      console.error("Archive object cleanup failed", result.error.name);
      return { removed: 0, failed: data.length };
    }
    const completion = await supabase.from("wardrobe_cleanup").delete().in("id", data.map(({ id }) => id));
    if (completion.error) {
      console.error("Archive cleanup acknowledgement failed", completion.error.code);
      return { removed: 0, failed: data.length };
    }
    return { removed: data.length, failed: 0 };
  }

  async function attemptCleanup() {
    try {
      await removeDueObjects(3);
    } catch (error) {
      console.error("Archive cleanup deferred", error instanceof Error ? error.name : "Unknown");
    }
  }

  async function verifyUpload(file: FileDescriptors[Variant], path: string) {
    const { data, error } = await bucket.download(path);
    if (error) {
      if (error.status !== 400 && error.status !== 404) {
        throw new ArchiveError(502, "storage_unavailable", "The uploaded photo could not be checked. Retry the upload.");
      }
      throw new ArchiveError(409, "upload_incomplete", "One photo version is missing. Retry the upload.");
    }
    const signature = new Uint8Array(await data.slice(0, 64).arrayBuffer());
    if (data.size !== file.size || data.type !== file.type || !hasImageSignature(signature, file.type)) {
      throw new ArchiveError(422, "invalid_image", "A saved photo does not match the selected image. Start a new upload.");
    }
  }

  return {
    list: listItems,
    categories: readCategories,
    async backup(options) {
      const [inventory, taxonomy] = await Promise.all([
        listItems({ cursor: options.cursor, sort: "oldest" }),
        readCategories(),
      ]);
      return { ...inventory, format: "the-pranav-archive", version: 1, categories: taxonomy };
    },
    async item(id) {
      const { data, error } = await supabase.from("wardrobe_items").select("*").eq("id", id)
        .single<ItemRow>();
      if (error) throw databaseError(error);
      return withImageUrl(data);
    },
    async update(id, patch) {
      const { data, error } = await supabase.from("wardrobe_items").update(patch).eq("id", id)
        .select("*").single<ItemRow>();
      if (error) throw databaseError(error);
      return withImageUrl(data);
    },
    async delete(id) {
      const { error } = await supabase.rpc("wardrobe_delete_item", { item_id: id });
      if (error) throw databaseError(error);
      await attemptCleanup();
    },
    async begin(input) {
      const { id, files, metadata, replaceId } = input;
      // Each ticket owns immutable paths. An item can reference successive tickets after a photo replacement.
      const paths: Paths = {
        original: `originals/${id}.${originalExtensions[files.original.type]}`,
        catalog: `catalog/${id}.webp`,
        thumbnail: `thumbnails/${id}.webp`,
      };
      const { data, error } = await supabase.rpc("wardrobe_open_upload", {
        ticket_id: id,
        replacement: replaceId ?? null,
        details: metadata,
        descriptors: files,
        object_paths: paths,
      });
      if (error) throw databaseError(error);
      const ticket = data as UploadRow;
      if (ticket.state === "saved") return { id, uploads: {}, uploaded: [...variants] };
      const result = await Promise.all(variants.map(async (variant) => {
        const path = ticket.paths[variant];
        const existing = await bucket.info(path);
        if (!existing.error) return { variant };
        const grant = await bucket.createSignedUploadUrl(path);
        if (grant.error) {
          // The browser may have completed a PUT after the object check.
          const raced = await bucket.info(path);
          if (!raced.error) return { variant };
          throw new ArchiveError(502, "storage_unavailable", "Could not prepare private photo storage.");
        }
        return { variant, grant: { path, token: grant.data.token, url: grant.data.signedUrl } };
      }));
      const uploads: Grants = {};
      const uploaded: Variant[] = [];
      for (const { variant, grant } of result) {
        if (grant) uploads[variant] = grant;
        else uploaded.push(variant);
      }
      return { id, uploads, uploaded };
    },
    async finalize(id) {
      const { data, error } = await supabase.from("wardrobe_uploads").select("*").eq("id", id)
        .single<UploadRow>();
      if (error) throw databaseError(error);
      if (data.state === "cancelled" ||
          (data.state === "pending" && Date.parse(data.expires_at) <= Date.now())) {
        throw new ArchiveError(409, "upload_expired", "Start a new upload for this photo.");
      }
      if (data.state === "pending") {
        const files = filesSchema.parse(data.files);
        await Promise.all(variants.map((variant) => verifyUpload(files[variant], data.paths[variant])));
      }
      const saved = await supabase.rpc("wardrobe_finalize_upload", {
        ticket_id: id,
        verified_metadata: data.metadata,
      });
      if (saved.error) throw databaseError(saved.error);
      if (data.replace_id) await attemptCleanup();
      return withImageUrl(saved.data as ItemRow);
    },
    async cancel(id) {
      const { error } = await supabase.rpc("wardrobe_cancel_upload", { ticket_id: id });
      if (error) throw databaseError(error);
      await attemptCleanup();
    },
    async cleanup() {
      const { data, error } = await supabase.rpc("wardrobe_expire_uploads");
      if (error) throw databaseError(error);
      return { expired: Number(data), ...await removeDueObjects(100) };
    },
  };
}
