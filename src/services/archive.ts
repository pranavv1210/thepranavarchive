import type { Media, Metadata, WardrobeItem } from '../lib/wardrobe'
import { demoWardrobeSeeds } from '../data/demoWardrobe'

type StoredItem = Metadata & Pick<WardrobeItem, 'id' | 'created_at' | 'updated_at'> & { files: Media }
type ImageKey = keyof Media
type UploadGrant = { url: string }

export const archiveMode = __VERCEL_BUILD__ ? 'cloud' : (import.meta.env.VITE_ARCHIVE_MODE || 'demo')
export const cloudMode = archiveMode === 'cloud'
export const demoMode = !cloudMode

export interface Archive {
  list(): Promise<WardrobeItem[]>
  create(id: string, metadata: Metadata, files: Media, onProgress?: (percent: number) => void, replaceId?: string): Promise<WardrobeItem>
  update(id: string, metadata: Partial<Metadata>): Promise<WardrobeItem>
  remove(id: string): Promise<void>
  cancel(id: string): Promise<void>
  subscribe(callback: () => void): () => void
}

const objectUrls = new Map<string, { updated: string; original: string; catalog: string; thumbnail: string }>()

function releaseUrls(id: string) {
  const entry = objectUrls.get(id)
  if (!entry) return
  URL.revokeObjectURL(entry.original)
  URL.revokeObjectURL(entry.catalog)
  URL.revokeObjectURL(entry.thumbnail)
  objectUrls.delete(id)
}

function present(record: StoredItem): WardrobeItem {
  const { files, ...metadata } = record
  let urls = objectUrls.get(record.id)
  if (!urls || urls.updated !== record.updated_at) {
    releaseUrls(record.id)
    urls = {
      updated: record.updated_at,
      original: URL.createObjectURL(files.original),
      catalog: URL.createObjectURL(files.catalog),
      thumbnail: URL.createObjectURL(files.thumbnail),
    }
    objectUrls.set(record.id, urls)
  }
  return { ...metadata, original_image_url: urls.original, clean_image_url: urls.catalog, thumbnail_image_url: urls.thumbnail }
}

let connection: Promise<IDBDatabase> | undefined
function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('pranav-archive', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('items', { keyPath: 'id' })
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        connection = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    connection = undefined
    throw error
  })
  return connection
}

async function transaction<T>(
  mode: IDBTransactionMode,
  execute: (store: IDBObjectStore, complete: (value: T) => void, abort: (error: Error) => void) => void,
) {
  const db = await database()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('items', mode)
    let value: T
    let failure: Error | undefined
    tx.oncomplete = () => resolve(value)
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('The local archive could not be saved.'))
    execute(tx.objectStore('items'), result => { value = result }, error => {
      failure = error
      tx.abort()
    })
  })
}

const channel = !cloudMode && typeof BroadcastChannel === 'function' ? new BroadcastChannel('pranav-archive') : undefined
const notifyLocal = () => channel?.postMessage('changed')

let demoSeedPromise: Promise<void> | undefined

async function seedDemoWardrobe() {
  if (cloudMode) return
  if (demoSeedPromise) return demoSeedPromise
  demoSeedPromise = (async () => {
    const records = await transaction<StoredItem[]>('readonly', (store, complete) => {
      const request = store.getAll()
      request.onsuccess = () => complete(request.result)
    })
    if (records.length > 0 || localStorage.getItem('pranav-archive-demo-seeded-v1') === 'true') return

    const seeded: StoredItem[] = []
    for (const seed of demoWardrobeSeeds) {
      try {
        const response = await fetch(seed.image)
        if (!response.ok) continue
        const blob = await response.blob()
        const { id, image, createdAt, ...metadata } = seed
        void image
        seeded.push({
          id,
          ...metadata,
          files: { original: blob, catalog: blob, thumbnail: blob },
          created_at: createdAt,
          updated_at: createdAt,
        })
      } catch {
        // A missing placeholder image must not prevent the remaining demo records from loading.
      }
    }
    if (!seeded.length) return
    await transaction<void>('readwrite', (store, complete) => {
      for (const record of seeded) store.add(record)
      complete()
    })
    localStorage.setItem('pranav-archive-demo-seeded-v1', 'true')
  })().finally(() => { demoSeedPromise = undefined })
  return demoSeedPromise
}

const local: Archive = {
  async list() {
    await seedDemoWardrobe()
    const records = await transaction<StoredItem[]>('readonly', (store, complete) => {
      const request = store.getAll()
      request.onsuccess = () => complete(request.result)
    })
    const live = new Set(records.map(record => record.id))
    for (const id of objectUrls.keys()) if (!live.has(id)) releaseUrls(id)
    return records.map(present)
  },
  async create(id, metadata, files, onProgress, replaceId) {
    const now = new Date().toISOString()
    const record = await transaction<StoredItem>('readwrite', (store, complete, abort) => {
      const read = store.get(replaceId ?? id)
      read.onsuccess = () => {
        if (replaceId) {
          if (!read.result) return abort(new Error('This piece could not be found.'))
          const next: StoredItem = { ...read.result, ...metadata, is_favorite: read.result.is_favorite, files, updated_at: now }
          store.put(next)
          complete(next)
          return
        }
        const item: StoredItem = read.result ?? { ...metadata, id, files, created_at: now, updated_at: now }
        if (!read.result) store.add(item)
        complete(item)
      }
    })
    onProgress?.(100)
    notifyLocal()
    return present(record)
  },
  async update(id, metadata) {
    const record = await transaction<StoredItem>('readwrite', (store, complete, abort) => {
      const read = store.get(id)
      read.onsuccess = () => {
        if (!read.result) return abort(new Error('This piece could not be found.'))
        const next: StoredItem = {
          ...read.result, ...metadata,
          is_favorite: metadata.is_favorite ?? read.result.is_favorite,
          updated_at: new Date().toISOString(),
        }
        store.put(next)
        complete(next)
      }
    })
    notifyLocal()
    return present(record)
  },
  async remove(id) {
    await transaction<void>('readwrite', (store, complete) => {
      store.delete(id)
      complete()
    })
    releaseUrls(id)
    notifyLocal()
  },
  cancel: async () => {},
  subscribe(callback) {
    channel?.addEventListener('message', callback)
    return () => channel?.removeEventListener('message', callback)
  },
}

async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    ...(data === undefined ? {} : { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => undefined)
    throw new Error(problem?.error?.message ?? 'The archive is unavailable. Try again.')
  }
  return response.status === 204 ? undefined as T : response.json()
}

const cloud: Archive = {
  async list() {
    let cursor: string | undefined
    const items: WardrobeItem[] = []
    do {
      const page = await api<{ items: WardrobeItem[]; nextCursor?: string }>('/items' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))
      items.push(...page.items)
      cursor = page.nextCursor
    } while (cursor)
    return items
  },
  async create(id, metadata, files, onProgress, replaceId) {
    const keys = Object.keys(files) as ImageKey[]
    const declared = Object.fromEntries(keys.map(key => [key, { type: files[key].type, size: files[key].size }]))
    const ticket = await api<{ uploads: Partial<Record<ImageKey, UploadGrant>> }>('/uploads', 'POST', { id, metadata, files: declared, replaceId })
    onProgress?.(10)
    for (const [index, key] of keys.entries()) {
      const grant = ticket.uploads[key]
      if (grant) {
        const result = await fetch(grant.url, { method: 'PUT', headers: { 'Content-Type': files[key].type }, body: files[key] })
        if (!result.ok) {
          const problem = await result.json().catch(() => undefined)
          if (result.status !== 409 && problem?.statusCode !== '409' && problem?.statusCode !== 409) {
            throw new Error('A photo could not be uploaded. Retry the piece.')
          }
        }
      }
      onProgress?.(30 + index * 25)
    }
    const { item } = await api<{ item: WardrobeItem }>('/uploads/' + id + '/finalize', 'POST')
    onProgress?.(100)
    return item
  },
  async update(id, metadata) {
    return (await api<{ item: WardrobeItem }>('/items/' + id, 'PATCH', metadata)).item
  },
  remove: id => api('/items/' + id, 'DELETE'),
  cancel: id => api('/uploads/' + id, 'DELETE'),
  subscribe(callback) {
    let disposed = false
    let disconnect: (() => void) | undefined
    let reconnect: number | undefined
    const onFocus = () => { if (!document.hidden) callback() }
    const interval = window.setInterval(onFocus, 60_000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)

    async function connect() {
      type Realtime = { url: string; key: string; token: string; topic: string; expiresAt: string | number }
      try {
        const { realtime } = await api<{ realtime: Realtime | null }>('/realtime')
        if (!realtime || disposed) return
        const { createClient } = await import('@supabase/supabase-js')
        if (disposed) return
        const client = createClient(realtime.url, realtime.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          accessToken: async () => realtime.token,
        })
        await client.realtime.setAuth(realtime.token)
        if (disposed) return
        const subscription = client.channel(realtime.topic, { config: { private: true } })
          .on('broadcast', { event: 'changed' }, callback)
          .subscribe(status => { if (status === 'SUBSCRIBED') callback() })
        disconnect = () => { void client.removeChannel(subscription) }
        const expires = typeof realtime.expiresAt === 'number' ? realtime.expiresAt * 1000 : Date.parse(realtime.expiresAt)
        if (Number.isFinite(expires)) reconnect = window.setTimeout(() => {
          disconnect?.()
          void connect()
        }, Math.max(10_000, expires - Date.now() - 30_000))
      } catch {
        // Focus and periodic refresh keep updates available when Realtime is unavailable.
      }
    }
    void connect()
    return () => {
      disposed = true
      disconnect?.()
      window.clearInterval(interval)
      window.clearTimeout(reconnect)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  },
}

export const archive = cloudMode ? cloud : local
