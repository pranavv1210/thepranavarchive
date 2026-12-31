import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { WardrobeItem } from '../lib/wardrobe'
import { archive } from '../services/archive'
import type { RealtimeStatus } from '../services/archive'

function useArchiveState() {
  const [items, setItems] = useState<WardrobeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting')
  const revision = useRef(0)

  const reload = useCallback(async () => {
    const current = ++revision.current
    try {
      const result = await archive.list()
      if (current === revision.current) {
        setItems(result)
        setProblem('')
      }
    } catch (error) {
      if (current === revision.current) setProblem(message(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
    let refreshTimer: number | undefined
    const unsubscribe = archive.subscribe(() => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void reload() }, 80)
    }, setRealtimeStatus)
    return () => {
      unsubscribe()
      window.clearTimeout(refreshTimer)
    }
  }, [reload])

  function upsert(item: WardrobeItem) {
    revision.current++
    setItems(previous => [item, ...previous.filter(other => other.id !== item.id)])
  }

  function discard(id: string) {
    revision.current++
    setItems(previous => previous.filter(item => item.id !== id))
  }

  return { items, loading, problem, realtimeStatus, reload, upsert, discard }
}

const ArchiveContext = createContext<ReturnType<typeof useArchiveState> | null>(null)

export function ArchiveProvider({ children }: { children: ReactNode }) {
  return <ArchiveContext.Provider value={useArchiveState()}>{children}</ArchiveContext.Provider>
}

export function useArchive() {
  const state = useContext(ArchiveContext)
  if (!state) throw new Error('The archive provider is unavailable.')
  return state
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}
