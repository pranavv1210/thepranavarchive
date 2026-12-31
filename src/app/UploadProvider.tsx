import { createContext, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { emptyMetadata } from '../lib/wardrobe'
import type { Media, Metadata } from '../lib/wardrobe'
import { archive } from '../services/archive'
import { processImage, validateImage } from '../services/images'
import { message, useArchive } from './ArchiveProvider'

type Stage = 'selected' | 'processing' | 'ready' | 'uploading' | 'saved' | 'failed' | 'cancelled'
export type UploadTask = {
  id: string; file: File; preview?: string; media?: Media; metadata: Metadata; stage: Stage
  progress: number; error?: string; attempted?: boolean
}

function useQueue() {
  const { upsert } = useArchive()
  const [tasks, setTasks] = useState<UploadTask[]>([])
  const current = useRef<UploadTask[]>([])
  const processing = useRef(0)
  const submission = useRef(false)
  const [saving, setSaving] = useState(false)

  function replace(next: UploadTask[]) {
    current.current = next
    setTasks(next)
  }

  function patch(id: string, changes: Partial<UploadTask>) {
    replace(current.current.map(task => task.id === id ? { ...task, ...changes } : task))
  }

  function pump() {
    while (processing.current < 2) {
      const task = current.current.find(entry => entry.stage === 'selected')
      if (!task) return
      const { id, file } = task
      processing.current++
      patch(id, { stage: 'processing', error: undefined })
      void processImage(file).then(media => patch(id, { media, stage: 'ready' }),
        error => patch(id, { stage: 'failed', error: message(error) }))
        .finally(() => { processing.current--; pump() })
    }
  }

  function enqueue(files: File[], defaults: Partial<Metadata> = {}) {
    const incoming = files.map<UploadTask>(file => {
      const id = crypto.randomUUID()
      const metadata = { ...emptyMetadata, ...defaults, name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120) }
      try {
        validateImage(file)
        const preview = URL.createObjectURL(file)
        return { id, file, metadata, preview, stage: 'selected', progress: 0 }
      } catch (error) {
        return { id, file, metadata, stage: 'failed', progress: 0, error: message(error) }
      }
    })
    const retained = current.current.filter(task => task.stage !== 'saved')
    for (const task of current.current) if (task.stage === 'saved' && task.preview) URL.revokeObjectURL(task.preview)
    replace([...retained, ...incoming])
    pump()
  }

  async function discard(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task || task.stage === 'uploading') return
    if (task.attempted && task.stage !== 'saved') {
      patch(id, { stage: 'cancelled', error: undefined })
      try { await archive.cancel(id) } catch (error) {
        patch(id, { stage: 'failed', error: message(error) })
        return
      }
    }
    if (task.preview) URL.revokeObjectURL(task.preview)
    replace(current.current.filter(entry => entry.id !== id))
  }

  function retryProcessing(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task || task.stage !== 'failed' || task.media) return
    patch(id, { stage: 'selected', error: undefined })
    pump()
  }

  async function save(entries: { id: string; metadata: Metadata }[]) {
    if (submission.current) return []
    submission.current = true
    setSaving(true)
    const completed: string[] = []
    const jobs = entries.filter(({ id }) => {
      const task = current.current.find(entry => entry.id === id)
      return task?.media && (task.stage === 'ready' || task.stage === 'failed')
    })
    for (const { id, metadata } of jobs) patch(id, { stage: 'uploading', attempted: true, metadata, error: undefined, progress: 0 })
    async function worker() {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { id, metadata } = job
        const media = current.current.find(task => task.id === id)?.media
        if (!media) continue
        try {
          const item = await archive.create(id, metadata, media, progress => patch(id, { progress }))
          upsert(item)
          patch(id, { stage: 'saved', progress: 100 })
          completed.push(item.id)
        } catch (error) {
          patch(id, { stage: 'failed', error: message(error) })
        }
      }
    }
    try {
      await Promise.all([worker(), worker()])
      return completed
    } finally {
      submission.current = false
      setSaving(false)
    }
  }

  return {
    tasks, enqueue, save, saving, discard, retryProcessing,
    author: (id: string, metadata: Metadata) => patch(id, { metadata }),
  }
}

const Context = createContext<ReturnType<typeof useQueue> | null>(null)

export function UploadProvider({ children }: { children: ReactNode }) {
  return <Context.Provider value={useQueue()}>{children}</Context.Provider>
}

export function useUploads() {
  const context = useContext(Context)
  if (!context) throw new Error('The upload provider is unavailable.')
  return context
}
