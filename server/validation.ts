import { z } from "zod";

const requiredText = (length: number) => z.string().trim().min(1).max(length);
const optionalText = (length: number) =>
  z.string().trim().max(length).transform((value) => value || null).nullable().optional();

const metadataFields = z.strictObject({
  name: requiredText(120),
  category: requiredText(64),
  subcategory: requiredText(100),
  primary_color: requiredText(80),
  secondary_colors: z.array(requiredText(80)).max(10),
  brand: optionalText(120),
  pattern: optionalText(120),
  fit: optionalText(120),
  style: optionalText(120),
  occasion: optionalText(120),
  season: optionalText(120),
  material: optionalText(120),
  description: optionalText(2000),
  is_favorite: z.boolean(),
});

export const metadataSchema = metadataFields.extend({
  secondary_colors: metadataFields.shape.secondary_colors.default([]),
  is_favorite: metadataFields.shape.is_favorite.default(false),
});

export const metadataPatchSchema = metadataFields.partial().refine(
  (patch) => Object.keys(patch).length > 0,
  "Include at least one item field.",
);
export type Metadata = z.output<typeof metadataSchema>;

export const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 512 * 1024;
export const ORIGINAL_TYPES = [
  "image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "image/bmp",
] as const;

const sizeSchema = z.number().int().positive();
export const variants = ["original", "catalog", "thumbnail"] as const;
export type Variant = (typeof variants)[number];

export const filesSchema = z.strictObject({
  original: z.strictObject({ type: z.enum(ORIGINAL_TYPES), size: sizeSchema.max(MAX_ORIGINAL_BYTES) }),
  catalog: z.strictObject({ type: z.literal("image/webp"), size: sizeSchema.max(MAX_CATALOG_BYTES) }),
  thumbnail: z.strictObject({
    type: z.literal("image/webp"),
    size: sizeSchema.max(MAX_THUMBNAIL_BYTES),
  }),
});

export type FileDescriptors = z.output<typeof filesSchema>;
export const uuidSchema = z.uuid();
export const uploadRequestSchema = z.strictObject({
  id: uuidSchema,
  replaceId: uuidSchema.optional(),
  metadata: metadataSchema,
  files: filesSchema,
});

export const filterFields = [
  "category", "subcategory", "primary_color", "brand", "style", "pattern", "fit", "occasion",
  "season", "material",
] as const;
export const listQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  cursor: z.string().regex(/^\d{1,7}$/).transform(Number).default(0),
  sort: z.enum(["newest", "oldest", "name-asc", "name-desc"]).default("newest"),
  ...Object.fromEntries(filterFields.map((field) => [field, requiredText(120).optional()])),
}) as z.ZodType<ListOptions>;

export type ListOptions = Partial<Record<(typeof filterFields)[number], string>> & {
  q?: string;
  cursor: number;
  sort: "newest" | "oldest" | "name-asc" | "name-desc";
};

export function hasImageSignature(bytes: Uint8Array, type: (typeof ORIGINAL_TYPES)[number]) {
  const matches = (prefix: number[]) => prefix.every((byte, index) => bytes[index] === byte);
  const textAt = (offset: number, value: string) =>
    [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  switch (type) {
    case "image/jpeg":
      return matches([0xff, 0xd8, 0xff]);
    case "image/png":
      return matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return textAt(0, "RIFF") && textAt(8, "WEBP")
        && (textAt(12, "VP8 ") || textAt(12, "VP8L") || textAt(12, "VP8X"));
    case "image/avif":
      if (!textAt(4, "ftyp")) return false;
      if (textAt(8, "avif") || textAt(8, "avis")) return true;
      for (let offset = 16; offset + 4 <= bytes.length; offset += 4) {
        if (textAt(offset, "avif") || textAt(offset, "avis")) return true;
      }
      return false;
    case "image/gif":
      return textAt(0, "GIF87a") || textAt(0, "GIF89a");
    case "image/bmp":
      return textAt(0, "BM") && bytes.length >= 14;
  }
}
