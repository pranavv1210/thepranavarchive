import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { createArchiveBackup, createCatalogExport, readArchiveBackup } from '../../src/services/backup'

const id = 'ed649be9-01fe-4bd8-825d-32c8233ad49b'
const metadata = { name: 'Navy polo', is_favorite: true }
const files = {
  original: new Blob([Uint8Array.of(1, 2, 3)], { type: 'image/jpeg' }),
  catalog: new Blob([Uint8Array.of(4, 5)], { type: 'image/webp' }),
  thumbnail: new Blob([Uint8Array.of(6)], { type: 'image/webp' }),
}

const parseMetadata = (value: unknown) => {
  expect(value).toEqual(metadata)
  return metadata
}

describe('archive backups', () => {
  it('preserves piece metadata and every image variant', async () => {
    const zip = await createArchiveBackup([{ id, metadata, loadFiles: async () => files }])
    const [restored] = await readArchiveBackup(new File([zip], 'archive.zip'), parseMetadata)

    expect(restored.id).toBe(id)
    expect(restored.metadata).toEqual(metadata)
    for (const variant of ['original', 'catalog', 'thumbnail'] as const) {
      expect(restored.files[variant].type).toBe(files[variant].type)
      expect(await restored.files[variant].arrayBuffer()).toEqual(await files[variant].arrayBuffer())
    }
  })

  it('rejects ZIPs that contain unexpected paths', async () => {
    const zip = zipSync({
      'archive.json': strToU8(JSON.stringify({ version: 1, items: [] })),
      '../private.txt': strToU8('unexpected entry'),
    })
    await expect(readArchiveBackup(new File([new Uint8Array(zip)], 'invalid.zip'), parseMetadata))
      .rejects.toThrow(/damaged or exceeds supported backup limits/)
  })

  it('exports a readable metadata snapshot', async () => {
    const exportFile = createCatalogExport([{ id, metadata }])
    expect(JSON.parse(await exportFile.text())).toMatchObject({
      version: 1,
      items: [{ id, metadata }],
    })
  })
})
