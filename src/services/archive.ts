import { createClient } from '@supabase/supabase-js'
import type { Media, Metadata, WardrobeItem } from '../lib/wardrobe'
import { getAuthClient } from './auth'

type StoredItem = Metadata & Pick<WardrobeItem, 'id' | 'created_at' | 'updated_at'> & { files: Media }
type ImageKey = keyof Media
type UploadGrant = { url: string }
const MAX_RECONNECT_ATTEMPTS = 6

export const archiveMode = __VERCEL_BUILD__ || import.meta.env.VITE_ARCHIVE_MODE !== 'local' ? 'cloud' : 'local'
export const cloudMode = archiveMode === 'cloud'
export const localMode = archiveMode === 'local'

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'unavailable' | 'offline'

export interface Archive {
  list(): Promise<WardrobeItem[]>
  create(id: string, metadata: Metadata, files: Media, onProgress?: (percent: number) => void, replaceId?: string): Promise<WardrobeItem>
  update(id: string, metadata: Partial<Metadata>): Promise<WardrobeItem>
  remove(id: string): Promise<void>
  cancel(id: string): Promise<void>
  subscribe(callback: () => void, onStatus?: (status: RealtimeStatus) => void): () => void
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

const channel = localMode && typeof BroadcastChannel === 'function' ? new BroadcastChannel('pranav-archive') : undefined
const notifyLocal = () => channel?.postMessage('changed')
const legacyDemoIds = new Set(Array.from({ length: 12 }, (_, index) =>
  `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
))

const local: Archive = {
  async list() {
    const records = await transaction<StoredItem[]>('readwrite', (store, complete) => {
      const request = store.getAll()
      request.onsuccess = () => {
        for (const item of request.result) if (legacyDemoIds.has(item.id)) store.delete(item.id)
        complete(request.result.filter(item => !legacyDemoIds.has(item.id)))
      }
    })
    for (const id of legacyDemoIds) releaseUrls(id)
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
  subscribe(callback, onStatus) {
    onStatus?.('connected')
    channel?.addEventListener('message', callback)
    return () => channel?.removeEventListener('message', callback)
  },
}

async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const { data: { session }, error } = await getAuthClient().auth.getSession()
  if (error) throw error
  if (!session) throw new Error('Sign in to access your private archive.')
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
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
  subscribe(callback, onStatus) {
    let disposed = false
    let connecting = false
    let disconnect: (() => void) | undefined
    let retryTimer: number | undefined
    let refreshTimer: number | undefined
    let retryCount = 0
    const clearConnectionTimers = () => {
      window.clearTimeout(retryTimer)
      window.clearTimeout(refreshTimer)
      retryTimer = undefined
      refreshTimer = undefined
    }
    const onFocus = () => {
      if (document.hidden) return
      callback()
      if (!disconnect) void connect()
    }
    const onOnline = () => { void connect() }

    async function connect() {
      if (disposed || connecting) return
      if (!navigator.onLine) {
        onStatus?.('offline')
        return
      }
      connecting = true
      onStatus?.(retryCount ? 'reconnecting' : 'connecting')
      type Realtime = { url: string; key: string; token: string; topic: string; expiresAt: string | number }
      try {
        const { realtime } = await api<{ realtime: Realtime | null }>('/realtime')
        if (!realtime) {
          onStatus?.('unavailable')
          return
        }
        if (disposed) return
        const client = createClient(realtime.url, realtime.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          accessToken: async () => realtime.token,
        })
        await client.realtime.setAuth(realtime.token)
        if (disposed) return
        const subscription = client.channel(realtime.topic, { config: { private: true } })
          .on('broadcast', { event: 'changed' }, callback)
          .subscribe(status => {
            if (disposed) return
            if (status === 'SUBSCRIBED') {
              retryCount = 0
              onStatus?.('connected')
              callback()
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              onStatus?.('reconnecting')
              disconnect?.()
              disconnect = undefined
              scheduleReconnect()
            }
          })
        disconnect = () => { void client.removeChannel(subscription) }
        const expires = typeof realtime.expiresAt === 'number' ? realtime.expiresAt * 1000 : Date.parse(realtime.expiresAt)
        if (Number.isFinite(expires)) refreshTimer = window.setTimeout(() => {
          disconnect?.()
          disconnect = undefined
          void connect()
        }, Math.max(10_000, expires - Date.now() - 30_000))
      } catch (error) {
        if (!disposed) {
          console.warn('Archive Realtime connection failed', error instanceof Error ? error.name : 'Unknown')
          onStatus?.('reconnecting')
          scheduleReconnect()
        }
      } finally {
        connecting = false
      }
    }
    function scheduleReconnect() {
      if (disposed || retryTimer !== undefined || !navigator.onLine) return
      if (retryCount >= MAX_RECONNECT_ATTEMPTS) {
        onStatus?.('unavailable')
        return
      }
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(retryCount++, 5))
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined
        void connect()
      }, delay)
    }
    void connect()
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      disposed = true
      disconnect?.()
      clearConnectionTimers()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onFocus)
    }
  },
}

export const archive = cloudMode ? cloud : local
