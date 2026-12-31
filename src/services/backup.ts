import { strFromU8, strToU8, unzip, zip, type Zippable } from 'fflate'
import { toMetadata, type Media, type Metadata, type WardrobeItem } from '../lib/wardrobe'

type Variant = 'original' | 'catalog' | 'thumbnail'
const variants: readonly Variant[] = ['original', 'catalog', 'thumbnail']
const mebibyte = 1024 * 1024
const maxBundleBytes = 256 * mebibyte
const maxStoredZipBytes = maxBundleBytes + 4 * mebibyte
const maxManifestBytes = 4 * mebibyte
const maxPieces = 4000
const manifestName = 'archive.json'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const variantLimits: Record<Variant, number> = {
  original: 20 * mebibyte,
  catalog: 2 * mebibyte,
  thumbnail: mebibyte / 2,
}

const originalExtensions: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
}

const mediaPath = /^pieces\/([^/]+)\/(original|catalog|thumbnail)\.(jpg|png|webp|avif|gif|bmp)$/

export type BackupMedia = Media

type CatalogRecord<T> = {
  id: string
  metadata: T
}

export type BackupRecord<T> = CatalogRecord<T> & {
  files: BackupMedia
}

type BackupSource<T> = CatalogRecord<T> & {
  loadFiles: () => Promise<BackupMedia>
}

type ManifestRecord<T> = CatalogRecord<T> & {
  files: Record<Variant, { path: string; type: string; size: number }>
}

function entryType(variant: Variant, type: string): string {
  const extension = Object.hasOwn(originalExtensions, type) ? originalExtensions[type] : undefined
  if (!extension || (variant !== 'original' && extension !== 'webp')) {
    throw new Error('The backup contains an unsupported image format.')
  }
  return extension
}

function reserveId(used: Set<string>, value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value) || used.has(value.toLowerCase())) {
    throw new Error('Archive piece identifiers must be unique UUIDs.')
  }
  used.add(value.toLowerCase())
  return value
}

function enforceCollectionSize(count: number) {
  if (count > maxPieces) {
    throw new Error('This snapshot exceeds the 4,000 piece backup limit.')
  }
}

function ownsBinary(source: Uint8Array, type: string): Blob {
  return new Blob([new Uint8Array(source)], { type })
}

export function createCatalogExport<T>(records: readonly CatalogRecord<T>[]): Blob {
  const items = records.map(({ id, metadata }) => ({ id, metadata }))
  return new Blob([JSON.stringify({ version: 1, exported_at: new Date().toISOString(), items }, null, 2)], {
    type: 'application/json',
  })
}

async function fetchImage(url: string): Promise<Blob> {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error('An archive photo could not be loaded for backup. Try again.')
  return response.blob()
}

export function wardrobeBackupSources(items: readonly WardrobeItem[]): BackupSource<Metadata>[] {
  return items.map(item => ({
    id: item.id,
    metadata: toMetadata(item),
    async loadFiles() {
      const [original, catalog, thumbnail] = await Promise.all([
        fetchImage(item.original_image_url),
        fetchImage(item.clean_image_url),
        fetchImage(item.thumbnail_image_url),
      ])
      return { original, catalog, thumbnail }
    },
  }))
}

export async function createArchiveBackup<T>(records: readonly BackupSource<T>[]): Promise<Blob> {
  enforceCollectionSize(records.length)

  const files: Zippable = {}
  const used = new Set<string>()
  const items: ManifestRecord<T>[] = []
  let totalBytes = 0

  for (const record of records) {
    const id = reserveId(used, record.id)
    const media = await record.loadFiles()
    const descriptors = {} as ManifestRecord<T>['files']
    for (const variant of variants) {
      const blob = media[variant]
      const extension = entryType(variant, blob.type)
      if (blob.size < 1 || blob.size > variantLimits[variant]) {
        throw new Error('An image exceeds its supported backup size.')
      }

      totalBytes += blob.size
      if (totalBytes > maxBundleBytes) {
        throw new Error('This archive exceeds the 256 MiB portable backup limit. You can still export its catalog.')
      }

      const path = `pieces/${id}/${variant}.${extension}`
      descriptors[variant] = { path, type: blob.type, size: blob.size }
      files[path] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
    }
    items.push({ id, metadata: record.metadata, files: descriptors })
  }

  const manifest = strToU8(JSON.stringify({ version: 1, exported_at: new Date().toISOString(), items }))
  if (manifest.byteLength > maxManifestBytes || totalBytes + manifest.byteLength > maxBundleBytes) {
    throw new Error('This archive exceeds the portable backup limit.')
  }
  files[manifestName] = manifest
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 6 }, (error, zipped) => {
      if (error) reject(error)
      else resolve(zipped)
    })
  })
  return ownsBinary(bytes, 'application/zip')
}

function readEntries(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  let totalBytes = 0
  let malformed = false
  const seen = new Set<string>()

  return new Promise((resolve, reject) => {
    unzip(bytes, {
      filter(entry) {
        const match = mediaPath.exec(entry.name)
        const rawVariant = match?.[2]
        const variant = variants.find((candidate) => candidate === rawVariant)
        const maxBytes = entry.name === manifestName
          ? maxManifestBytes
          : variant && match && uuid.test(match[1])
            ? variantLimits[variant]
            : 0
        totalBytes += entry.originalSize

        const valid = !malformed && maxBytes > 0 && entry.originalSize > 0
          && entry.originalSize <= maxBytes && totalBytes <= maxBundleBytes
          && seen.size < maxPieces * variants.length + 1 && !seen.has(entry.name)
        malformed ||= !valid
        if (valid) seen.add(entry.name)
        return valid
      },
    }, (error, entries) => {
      if (error || malformed) reject(new Error('The ZIP is damaged or exceeds supported backup limits.'))
      else resolve(entries)
    })
  })
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The backup manifest is invalid.')
  }
  return value as Record<string, unknown>
}

export async function readArchiveBackup<T>(
  backup: File,
  parseMetadata: (value: unknown) => T,
): Promise<BackupRecord<T>[]> {
  if (backup.size < 1 || backup.size > maxStoredZipBytes) {
    throw new Error('Choose a portable archive backup within the 256 MiB limit.')
  }

  const entries = await readEntries(new Uint8Array(await backup.arrayBuffer()))
  if (!Object.hasOwn(entries, manifestName)) {
    throw new Error('This ZIP does not contain a Pranav Archive backup manifest.')
  }

  let manifest: Record<string, unknown>
  try {
    manifest = asRecord(JSON.parse(strFromU8(entries[manifestName])))
  } catch {
    throw new Error('The backup manifest is unreadable.')
  }
  if (manifest.version !== 1 || !Array.isArray(manifest.items)) {
    throw new Error('This backup version is unsupported.')
  }
  enforceCollectionSize(manifest.items.length)
  const used = new Set<string>()
  const remainingEntries = new Set(Object.keys(entries))
  remainingEntries.delete(manifestName)

  const records = (manifest.items as unknown[]).map((value) => {
    const record = asRecord(value)
    const id = reserveId(used, record.id)
    const metadata = parseMetadata(record.metadata)
    const descriptors = asRecord(record.files)
    const files = {} as BackupMedia

    for (const variant of variants) {
      const { path, type, size } = asRecord(descriptors[variant])
      if (typeof type !== 'string') {
        throw new Error('The backup contains an invalid image descriptor.')
      }
      const extension = entryType(variant, type)
      if (path !== `pieces/${id}/${variant}.${extension}`
        || typeof path !== 'string' || !remainingEntries.delete(path)
        || entries[path].byteLength !== size || entries[path].byteLength < 1
        || entries[path].byteLength > variantLimits[variant]) {
        throw new Error('A backup image is missing or has invalid metadata.')
      }
      files[variant] = ownsBinary(entries[path], type)
    }
    return { id, metadata, files }
  })

  if (remainingEntries.size > 0) {
    throw new Error('The backup contains unreferenced image entries.')
  }
  return records
}

export function downloadBackup(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
