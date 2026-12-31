import { createContext, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { emptyMetadata } from '../lib/wardrobe'
import type { Media, Metadata } from '../lib/wardrobe'
import { archive } from '../services/archive'
import { processImageForCatalog, processSegmentedImage, validateImage } from '../services/images'
import type { ExtractedColors } from '../services/images'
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
    patch(id, { stage: 'analyzing', recognition: 'loading', recognitionError: undefined })
    setModelState('loading')
    try {
      const result = await recognizeImage(file, (progress: RecognitionProgress) => {
        if (progress.status === 'ready') {
          setModelState('ready')
          setModelProgress(100)
        } else {
          setModelState('loading')
          if (progress.progress !== undefined) setModelProgress(progress.progress)
        }
      })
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
      patch(id, {
        stage: 'ready',
        recognition: 'failed',
        recognitionError: message(error),
      })
      setModelState('error')
    }
  }

  async function segmentTask(id: string, file: Blob) {
    if (!segmentationConsent.current) return
    patch(id, { segmentationStatus: 'loading', segmentationError: undefined, segmentationProgress: undefined })
    setSegmentationModelState('loading')
    try {
      const request = segmentGarment(file, (progress: SegmentationProgress) => {
        const task = current.current.find(entry => entry.id === id)
        if (task?.segmentationStatus !== 'loading' || task.stage !== 'ready') return
        setSegmentationModelState(progress.status === 'ready' ? 'ready' : 'loading')
        if (progress.progress !== undefined) patch(id, { segmentationProgress: progress.progress })
        if (progress.message) setSegmentationWarning(progress.message)
      })
      segmentationRequests.current.set(id, request.cancel)
      let result: SegmentationResult
      try {
        result = await request
      } finally {
        segmentationRequests.current.delete(id)
      }
      const target = selectGarmentTarget(result.areas)
      if (!target) throw new Error('No garment region was clear enough to process. Keep the original or retry with a closer photo.')
      const task = current.current.find(entry => entry.id === id)
      if (task?.segmentationStatus !== 'loading' || task.stage !== 'ready') return
      const processed = await processSegmentedImage(file, { labels: result.labels, target })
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
      patch(id, {
        segmentationStatus: 'failed',
        segmentationError: message(error),
      })
      setSegmentationModelState('error')
    }
  }

  function pump() {
    while (processing.current < 2) {
      const task = current.current.find(entry => entry.stage === 'selected')
      if (!task) return
      const { id, file } = task
      processing.current++
      patch(id, { stage: 'processing', error: undefined })
      void processImageForCatalog(file).then(async ({ media, colors }: { media: Media; colors: ExtractedColors }) => {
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
        if (consent.current) await recognizeTask(id, file)
        if (segmentationConsent.current) await segmentTask(id, file)
      }).catch(error => patch(id, { stage: 'failed', error: message(error) }))
        .finally(() => { processing.current--; pump() })
    }
  }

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
    segmentationRequests.current.delete(id)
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
    patch(id, { segmentationStatus: 'loading', segmentationError: undefined, segmentationProgress: undefined })
    try {
      const processed = await processSegmentedImage(task.file, { labels: task.segmentationLabels, target })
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
      const currentTask = current.current.find(entry => entry.id === id)
      if (currentTask?.segmentationStatus !== 'loading' || currentTask.stage !== 'ready') return
      patch(id, { segmentationStatus: 'suggested', segmentationError: message(error) })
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
