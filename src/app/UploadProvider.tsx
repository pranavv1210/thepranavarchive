import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { emptyMetadata } from '../lib/wardrobe'
import type { Media, Metadata } from '../lib/wardrobe'
import { archive } from '../services/archive'
import { processImageForCatalog, processSegmentedImage, validateImage } from '../services/images'
import type { ExtractedColors } from '../services/images'
import { isAbortError, scheduleInference } from '../services/ai-scheduler'
import { hasRecognitionConsent, recognizeImage, saveRecognitionConsent } from '../services/recognition'
import type { RecognitionProgress, SuggestedField } from '../services/recognition'
import { hasSegmentationConsent, saveSegmentationConsent, segmentGarment, selectGarmentTarget } from '../services/segmentation'
import type { GarmentTarget, SegmentationProgress, SegmentationResult } from '../services/segmentation'
import { message, useArchive } from './ArchiveProvider'

type Stage = 'selected' | 'processing' | 'analyzing' | 'ready' | 'uploading' | 'saved' | 'failed' | 'cancelled'
type ModelState = 'idle' | 'loading' | 'ready' | 'error'
export type UploadTask = {
  id: string; file: File; preview?: string; media?: Media; metadata: Metadata; stage: Stage
  progress: number; error?: string; attempted?: boolean
  originalMedia?: Media; processedMedia?: Media; processedPreview?: string; useProcessed: boolean
  segmentationLabels?: Uint8Array; segmentationAreas?: SegmentationResult['areas']; segmentationTarget?: GarmentTarget
  segmentationStatus: 'disabled' | 'loading' | 'suggested' | 'uncertain' | 'failed' | 'cancelled'
  segmentationError?: string; segmentationProgress?: number
  recognition: 'disabled' | 'loading' | 'suggested' | 'uncertain' | 'failed'
  recognitionError?: string
  suggestedFields: SuggestedField[]
  confidence: Partial<Record<SuggestedField, number>>
  editedFields: SuggestedField[]
}

function useQueue() {
  const { upsert } = useArchive()
  const { pathname } = useLocation()
  const uploadRouteActive = pathname === '/add' || pathname === '/add/review'
  const [tasks, setTasks] = useState<UploadTask[]>([])
  const [recognitionEnabled, setRecognitionEnabled] = useState(hasRecognitionConsent)
  const [modelState, setModelState] = useState<ModelState>('idle')
  const [modelProgress, setModelProgress] = useState(0)
  const [segmentationEnabled, setSegmentationEnabled] = useState(hasSegmentationConsent)
  const [segmentationModelState, setSegmentationModelState] = useState<ModelState>('idle')
  const [segmentationWarning, setSegmentationWarning] = useState('')
  const current = useRef<UploadTask[]>([])
  const processing = useRef(0)
  const submission = useRef(false)
  const segmentationRequests = useRef(new Map<string, () => void>())
  const recognitionRequests = useRef(new Map<string, () => void>())
  const imageRequests = useRef(new Map<string, AbortController>())
  const uploadActive = useRef(false)
  const pumpRef = useRef<() => void>(() => {})
  const consent = useRef(recognitionEnabled)
  const segmentationConsent = useRef(segmentationEnabled)
  const [saving, setSaving] = useState(false)

  function replace(next: UploadTask[]) {
    current.current = next
    setTasks(next)
  }

  function patch(id: string, changes: Partial<UploadTask>) {
    replace(current.current.map(task => task.id === id ? { ...task, ...changes } : task))
  }

  function mergeSuggestion(id: string, suggested: Partial<Metadata>, fields: SuggestedField[]) {
    const task = current.current.find(entry => entry.id === id)
    if (!task) return
    const fixedCategory = task.editedFields.includes('category')
      && suggested.category !== task.metadata.category
    const accepted = fields.filter(field => !task.editedFields.includes(field)
      && !(fixedCategory && ['category', 'subcategory', 'name'].includes(field)))
    const metadata = { ...task.metadata }
    for (const field of accepted) {
      const value = suggested[field]
      if (value !== undefined) Object.assign(metadata, { [field]: value })
    }
    return metadata
  }

  async function recognizeTask(id: string, file: Blob) {
    if (recognitionRequests.current.has(id)) return
    patch(id, { stage: 'analyzing', recognition: 'loading', recognitionError: undefined })
    setModelState('loading')
    const request = scheduleInference(() => recognizeImage(file, (progress: RecognitionProgress) => {
      if (progress.status === 'ready') {
        setModelState('ready')
        setModelProgress(100)
      } else {
        setModelState('loading')
        if (progress.progress !== undefined) setModelProgress(progress.progress)
      }
    }))
    recognitionRequests.current.set(id, request.cancel)
    try {
      const result = await request
      const metadata = mergeSuggestion(id, result.metadata, result.fields)
      if (metadata) patch(id, {
        metadata,
        suggestedFields: [...new Set([...current.current.find(task => task.id === id)!.suggestedFields, ...result.fields])],
        confidence: { ...current.current.find(task => task.id === id)!.confidence, ...result.confidence },
        recognition: result.fields.length ? 'suggested' : 'uncertain',
        stage: 'ready',
      })
      setModelState('ready')
      setModelProgress(100)
    } catch (error) {
      if (isAbortError(error)) {
        patch(id, {
          stage: 'ready',
          recognition: 'failed',
          recognitionError: 'Suggestions were paused. You can still save the original photo.',
        })
        setModelState('idle')
        return
      }
      patch(id, {
        stage: 'ready',
        recognition: 'failed',
        recognitionError: message(error),
      })
      setModelState('error')
    } finally {
      recognitionRequests.current.delete(id)
    }
  }

  async function segmentTask(id: string, file: Blob) {
    if (!segmentationConsent.current || segmentationRequests.current.has(id)) return
    patch(id, { segmentationStatus: 'loading', segmentationError: undefined, segmentationProgress: undefined })
    setSegmentationModelState('loading')
    const request = scheduleInference(() => segmentGarment(file, (progress: SegmentationProgress) => {
      const task = current.current.find(entry => entry.id === id)
      if (task?.segmentationStatus !== 'loading' || task.stage !== 'ready') return
      setSegmentationModelState(progress.status === 'ready' ? 'ready' : 'loading')
      if (progress.progress !== undefined) patch(id, { segmentationProgress: progress.progress })
      if (progress.message) setSegmentationWarning(progress.message)
    }))
    segmentationRequests.current.set(id, request.cancel)
    try {
      const result: SegmentationResult = await request
      const target = selectGarmentTarget(result.areas)
      if (!target) throw new Error('No garment region was clear enough to process. Keep the original or retry with a closer photo.')
      const task = current.current.find(entry => entry.id === id)
      if (task?.segmentationStatus !== 'loading' || task.stage !== 'ready') return
      const controller = new AbortController()
      imageRequests.current.set(id, controller)
      let processed: Awaited<ReturnType<typeof processSegmentedImage>>
      try {
        processed = await processSegmentedImage(file, { labels: result.labels, target }, controller.signal)
      } finally {
        if (imageRequests.current.get(id) === controller) imageRequests.current.delete(id)
      }
      const latest = current.current.find(entry => entry.id === id)
      if (latest?.segmentationStatus !== 'loading' || latest.stage !== 'ready') return
      if (latest.processedPreview) URL.revokeObjectURL(latest.processedPreview)
      const processedPreview = URL.createObjectURL(processed.media.catalog)
      const colorFields: SuggestedField[] = processed.colors.primary
        && !latest.editedFields.includes('primary_color') ? ['primary_color', 'secondary_colors'] : []
      patch(id, {
        processedMedia: processed.media,
        processedPreview,
        segmentationLabels: result.labels,
        segmentationAreas: result.areas,
        segmentationTarget: target,
        useProcessed: true,
        media: processed.media,
        metadata: {
          ...latest.metadata,
          ...(processed.colors.primary && !latest.editedFields.includes('primary_color')
            ? { primary_color: processed.colors.primary, secondary_colors: processed.colors.secondary }
            : {}),
        },
        suggestedFields: [...new Set([...task.suggestedFields, ...colorFields])],
        segmentationStatus: 'suggested',
        segmentationError: undefined,
      })
      setSegmentationModelState('ready')
    } catch (error) {
      const task = current.current.find(entry => entry.id === id)
      if (task?.segmentationStatus !== 'loading' || task.stage !== 'ready') return
      if (isAbortError(error)) {
        patch(id, { segmentationStatus: 'cancelled', segmentationError: undefined })
        setSegmentationModelState('idle')
        return
      }
      patch(id, {
        segmentationStatus: 'failed',
        segmentationError: message(error),
      })
      setSegmentationModelState('error')
    } finally {
      segmentationRequests.current.delete(id)
    }
  }

  function pump() {
    if (!uploadActive.current) return
    while (processing.current < 1) {
      const task = current.current.find(entry => entry.stage === 'selected')
      if (!task) return
      const { id, file } = task
      const controller = new AbortController()
      imageRequests.current.set(id, controller)
      processing.current++
      patch(id, { stage: 'processing', error: undefined })
      void processImageForCatalog(file, controller.signal).then(async ({ media, colors }: { media: Media; colors: ExtractedColors }) => {
        if (!uploadActive.current) {
          patch(id, { stage: 'selected' })
          return
        }
        const colorFields: SuggestedField[] = colors.primary ? ['primary_color', 'secondary_colors'] : []
        const currentTask = current.current.find(entry => entry.id === id)
        if (!currentTask) return
        patch(id, {
          media,
          originalMedia: media,
          metadata: {
            ...currentTask.metadata,
            ...(colors.primary ? { primary_color: colors.primary, secondary_colors: colors.secondary } : {}),
          },
          suggestedFields: [...new Set([...currentTask.suggestedFields, ...colorFields])],
          stage: 'ready',
        })
        if (uploadActive.current && consent.current) await recognizeTask(id, file)
        if (uploadActive.current && segmentationConsent.current) await segmentTask(id, file)
      }).catch(error => {
        if (isAbortError(error)) {
          patch(id, { stage: 'selected', error: undefined })
          return
        }
        patch(id, { stage: 'failed', error: message(error) })
      }).finally(() => {
        if (imageRequests.current.get(id) === controller) imageRequests.current.delete(id)
        processing.current--
        pump()
      })
    }
  }
  pumpRef.current = pump

  useEffect(() => {
    const suspend = () => {
      uploadActive.current = false
      for (const controller of imageRequests.current.values()) controller.abort()
      for (const cancel of recognitionRequests.current.values()) cancel()
      for (const cancel of segmentationRequests.current.values()) cancel()
    }

    const resume = () => {
      uploadActive.current = uploadRouteActive && !document.hidden
      if (uploadActive.current) pumpRef.current()
    }
    const onVisibilityChange = () => {
      if (document.hidden) suspend()
      else resume()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('archive-pause', suspend)
    document.addEventListener('archive-resume', resume)
    resume()
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('archive-pause', suspend)
      document.removeEventListener('archive-resume', resume)
      if (uploadActive.current) suspend()
    }
  }, [uploadRouteActive])

  function enqueue(files: File[], defaults: Partial<Metadata> = {}) {
    const incoming = files.map<UploadTask>(file => {
      const id = crypto.randomUUID()
      const metadata = { ...emptyMetadata, ...defaults }
      const editedFields = Object.keys(defaults) as SuggestedField[]
      try {
        validateImage(file)
        const preview = URL.createObjectURL(file)
        return {
          id, file, metadata, preview, stage: 'selected', progress: 0,
          useProcessed: false,
          segmentationStatus: segmentationConsent.current ? 'loading' : 'disabled',
          recognition: consent.current ? 'loading' : 'disabled',
          suggestedFields: [], confidence: {}, editedFields,
        }
      } catch (error) {
        return {
          id, file, metadata, stage: 'failed', progress: 0, error: message(error),
          useProcessed: false,
          segmentationStatus: 'disabled',
          recognition: 'disabled', suggestedFields: [], confidence: {}, editedFields,
        }
      }
    })
    const retained = current.current.filter(task => task.stage !== 'saved')
    for (const task of current.current) if (task.stage === 'saved') {
      if (task.preview) URL.revokeObjectURL(task.preview)
      if (task.processedPreview) URL.revokeObjectURL(task.processedPreview)
    }
    replace([...retained, ...incoming])
    pump()
  }

  async function discard(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task || task.stage === 'uploading') return
    segmentationRequests.current.get(id)?.()
    recognitionRequests.current.get(id)?.()
    imageRequests.current.get(id)?.abort()
    segmentationRequests.current.delete(id)
    recognitionRequests.current.delete(id)
    imageRequests.current.delete(id)
    if (task.attempted && task.stage !== 'saved') {
      patch(id, { stage: 'cancelled', error: undefined })
      try { await archive.cancel(id) } catch (error) {
        patch(id, { stage: 'failed', error: message(error) })
        return
      }
    }
    if (task.preview) URL.revokeObjectURL(task.preview)
    if (task.processedPreview) URL.revokeObjectURL(task.processedPreview)
    replace(current.current.filter(entry => entry.id !== id))
  }

  function retryProcessing(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task || task.stage !== 'failed' || task.media) return
    patch(id, { stage: 'selected', error: undefined })
    pump()
  }

  function retryRecognition(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task?.media || task.recognition !== 'failed' || !consent.current || task.stage !== 'ready') return
    void recognizeTask(id, task.file)
  }

  async function enableRecognition() {
    if (!consent.current) {
      if (!saveRecognitionConsent()) {
        setModelState('error')
        return
      }
      consent.current = true
      setRecognitionEnabled(true)
    }
    setModelState('loading')
    const pendingTasks = current.current.filter(task => task.media && task.recognition !== 'suggested')
    for (const task of pendingTasks) {
      if (current.current.find(entry => entry.id === task.id)?.stage === 'ready') {
        await recognizeTask(task.id, task.file)
      }
    }
  }

  async function enableSegmentation() {
    if (!segmentationConsent.current) {
      if (!saveSegmentationConsent()) {
        setSegmentationModelState('error')
        return
      }
      segmentationConsent.current = true
      setSegmentationEnabled(true)
    }
    setSegmentationModelState('loading')
    const pendingTasks = current.current.filter(task => task.originalMedia
      && task.segmentationStatus !== 'suggested' && task.stage === 'ready')
    if (!pendingTasks.length) setSegmentationModelState('idle')
    for (const task of pendingTasks) await segmentTask(task.id, task.file)
  }

  async function retrySegmentation(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task?.originalMedia || task.stage !== 'ready' || !segmentationConsent.current) return
    await segmentTask(id, task.file)
  }

  async function selectGarmentRegion(id: string, target: GarmentTarget) {
    const task = current.current.find(entry => entry.id === id)
    if (!task?.segmentationLabels || !task.originalMedia || !task.segmentationAreas?.[target - 1]) return
    imageRequests.current.get(id)?.abort()
    patch(id, { segmentationStatus: 'loading', segmentationError: undefined, segmentationProgress: undefined })
    const controller = new AbortController()
    imageRequests.current.set(id, controller)
    try {
      const processed = await processSegmentedImage(
        task.file,
        { labels: task.segmentationLabels, target },
        controller.signal,
      )
      const currentTask = current.current.find(entry => entry.id === id)
      if (currentTask?.segmentationStatus !== 'loading' || currentTask.stage !== 'ready') return
      if (currentTask.processedPreview) URL.revokeObjectURL(currentTask.processedPreview)
      const processedPreview = URL.createObjectURL(processed.media.catalog)
      const colorFields: SuggestedField[] = processed.colors.primary
        && !currentTask.editedFields.includes('primary_color') ? ['primary_color', 'secondary_colors'] : []
      patch(id, {
        processedMedia: processed.media,
        processedPreview,
        segmentationTarget: target,
        useProcessed: true,
        media: processed.media,
        metadata: {
          ...currentTask.metadata,
          ...(processed.colors.primary && !currentTask.editedFields.includes('primary_color')
            ? { primary_color: processed.colors.primary, secondary_colors: processed.colors.secondary }
            : {}),
        },
        suggestedFields: [...new Set([...currentTask.suggestedFields, ...colorFields])],
        segmentationStatus: 'suggested',
        stage: 'ready',
      })
    } catch (error) {
      if (imageRequests.current.get(id) !== controller) return
      const currentTask = current.current.find(entry => entry.id === id)
      if (currentTask?.segmentationStatus !== 'loading' || currentTask.stage !== 'ready') return
      if (isAbortError(error)) {
        patch(id, { segmentationStatus: 'cancelled', segmentationError: undefined })
        return
      }
      patch(id, { segmentationStatus: 'suggested', segmentationError: message(error) })
    } finally {
      if (imageRequests.current.get(id) === controller) imageRequests.current.delete(id)
    }
  }

  function selectOriginalImage(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task?.originalMedia || task.stage !== 'ready') return
    const cancelSegmentation = task.segmentationStatus === 'loading' ? segmentationRequests.current.get(id) : undefined
    patch(id, {
      media: task.originalMedia,
      useProcessed: false,
      ...(task.segmentationStatus === 'loading'
        ? { segmentationStatus: 'cancelled' as const, segmentationError: undefined }
        : {}),
    })
    cancelSegmentation?.()
    imageRequests.current.get(id)?.abort()
    imageRequests.current.delete(id)
    segmentationRequests.current.delete(id)
  }

  function selectProcessedImage(id: string) {
    const task = current.current.find(entry => entry.id === id)
    if (!task?.processedMedia || task.stage !== 'ready') return
    patch(id, { media: task.processedMedia, useProcessed: true })
  }

  function author(id: string, metadata: Metadata, fields: SuggestedField[]) {
    const task = current.current.find(entry => entry.id === id)
    if (!task) return
    const editedFields = [...new Set([...task.editedFields, ...fields])]
    const next = { ...task.metadata }
    for (const field of fields) Object.assign(next, { [field]: metadata[field] })
    patch(id, {
      metadata: next,
      editedFields,
      suggestedFields: task.suggestedFields.filter(field => !fields.includes(field)),
    })
  }

  function batchEdit(ids: string[], changes: Partial<Metadata>) {
    const fields = Object.keys(changes) as SuggestedField[]
    for (const id of ids) {
      const task = current.current.find(entry => entry.id === id)
      if (!task) continue
      const metadata = { ...task.metadata, ...changes }
      patch(id, {
        metadata,
        editedFields: [...new Set([...task.editedFields, ...fields])],
        suggestedFields: task.suggestedFields.filter(field => !fields.includes(field)),
      })
    }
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
    for (const { id, metadata } of jobs) {
      const task = current.current.find(entry => entry.id === id)
      patch(id, {
        stage: 'uploading',
        attempted: true,
        metadata,
        error: undefined,
        progress: 0,
        ...(task?.segmentationStatus === 'loading' ? { segmentationStatus: 'cancelled' as const } : {}),
      })
      if (task?.segmentationStatus === 'loading') {
        segmentationRequests.current.get(id)?.()
        segmentationRequests.current.delete(id)
      }
    }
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
    tasks, enqueue, save, saving, discard, retryProcessing, retryRecognition, author,
    retrySegmentation, selectGarmentRegion, selectOriginalImage, selectProcessedImage,
    recognitionEnabled, modelState, modelProgress, enableRecognition, batchEdit,
    segmentationEnabled, segmentationModelState, enableSegmentation,
    segmentationWarning,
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
