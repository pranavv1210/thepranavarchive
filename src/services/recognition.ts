import { categories } from '../../shared/categories'
import type { Metadata } from '../lib/wardrobe'
import type { CancellablePromise } from './ai-scheduler'

export const recognitionModel = 'Xenova/mobileclip_s0'
export const recognitionRevision = '757d59c9c6870a76a4b0306f05f5061bca15c39f'
export const recognitionModelDownload = 'about 55 MiB'
export const recognitionConsentKey = 'pranav-archive-local-recognition-v1'

export type SuggestedField = keyof Metadata
export type RecognitionResult = {
  metadata: Partial<Metadata>
  fields: SuggestedField[]
  confidence: Partial<Record<SuggestedField, number>>
}
export type RecognitionProgress = { status: 'loading' | 'ready'; progress?: number; file?: string }

type Candidate = {
  field: 'category' | 'pattern' | 'style' | 'occasion' | 'season' | 'material'
  label: string
  prompt: string
  category?: string
  subcategory?: string
}

type Prediction = { label: string; score: number }

export const recognitionCandidates: Candidate[] = [
  ...categories.flatMap(category => category.subcategories.map(subcategory => ({
    field: 'category' as const,
    label: `${category.slug}:${subcategory}`,
    prompt: `a catalog photo of ${subcategory.toLowerCase()}`,
    category: category.slug,
    subcategory,
  }))),
  ...[
    'solid', 'striped', 'checked', 'plaid', 'floral', 'graphic print', 'camouflage', 'textured',
  ].map(label => ({
    field: 'pattern' as const, label, prompt: `a close-up product photo of a ${label} fabric garment`,
  })),
  ...[
    'casual', 'formal', 'sportswear', 'streetwear', 'preppy', 'outdoor', 'minimalist',
  ].map(label => ({
    field: 'style' as const, label, prompt: `a fashion catalog photo of a ${label} clothing item`,
  })),
  ...[
    'everyday casual', 'workwear', 'sports and exercise', 'formal occasion', 'travel',
  ].map(label => ({
    field: 'occasion' as const, label, prompt: `a clothing item styled for ${label}`,
  })),
  ...[
    'all-season', 'summer', 'winter', 'spring', 'autumn',
  ].map(label => ({
    field: 'season' as const, label, prompt: `a clothing item designed for ${label}`,
  })),
  ...[
    'denim', 'leather', 'suede', 'knit wool', 'cotton', 'linen', 'synthetic fabric',
  ].map(label => ({
    field: 'material' as const, label, prompt: `a close-up photo of a garment made from ${label}`,
  })),
]

const thresholds: Record<Candidate['field'], { score: number; margin: number }> = {
  category: { score: 0.3, margin: 0.05 },
  pattern: { score: 0.35, margin: 0.06 },
  style: { score: 0.35, margin: 0.06 },
  occasion: { score: 0.38, margin: 0.06 },
  season: { score: 0.38, margin: 0.06 },
  material: { score: 0.38, margin: 0.06 },
}

export function acceptedPrediction(predictions: Prediction[], threshold: { score: number; margin: number }) {
  const [best, second] = [...predictions].sort((a, b) => b.score - a.score)
  return best && best.score >= threshold.score && best.score - (second?.score ?? 0) >= threshold.margin
    ? best
    : undefined
}

export function suggestionsFromPredictions(predictions: Prediction[]): RecognitionResult {
  const byField = new Map<Candidate['field'], Candidate[]>()
  for (const candidate of recognitionCandidates) {
    const group = byField.get(candidate.field) ?? []
    group.push(candidate)
    byField.set(candidate.field, group)
  }

  const metadata: Partial<Metadata> = {}
  const fields: SuggestedField[] = []
  const confidence: Partial<Record<SuggestedField, number>> = {}
  for (const [field, candidates] of byField) {
    const prediction = acceptedPrediction(
      candidates.map(candidate => ({
        label: candidate.label,
        score: predictions.find(result => result.label === candidate.label)?.score ?? 0,
      })),
      thresholds[field],
    )
    if (!prediction) continue
    const candidate = candidates.find(entry => entry.label === prediction.label)
    if (!candidate) continue
    if (field === 'category' && candidate.category && candidate.subcategory) {
      metadata.category = candidate.category
      metadata.subcategory = candidate.subcategory
      metadata.name = itemName(candidate.subcategory)
      fields.push('category', 'subcategory', 'name')
      confidence.category = prediction.score
      confidence.subcategory = prediction.score
      confidence.name = prediction.score
    } else if (field === 'pattern') {
      metadata.pattern = candidate.label
      fields.push('pattern')
      confidence.pattern = prediction.score
    } else if (field === 'style') {
      metadata.style = candidate.label
      fields.push('style')
      confidence.style = prediction.score
    } else if (field === 'occasion') {
      metadata.occasion = candidate.label
      fields.push('occasion')
      confidence.occasion = prediction.score
    } else if (field === 'season') {
      metadata.season = candidate.label
      fields.push('season')
      confidence.season = prediction.score
    } else if (field === 'material') {
      metadata.material = candidate.label
      fields.push('material')
      confidence.material = prediction.score
    }
  }
  return { metadata, fields, confidence }
}

function itemName(subcategory: string) {
  const singular: Record<string, string> = {
    'Formal Shirts': 'Formal Shirt', 'Casual Shirts': 'Casual Shirt', 'Polo Shirts': 'Polo Shirt',
    'T-Shirts': 'T-Shirt', 'Oversized T-Shirts': 'Oversized T-Shirt', Hoodies: 'Hoodie',
    Sweatshirts: 'Sweatshirt', Jeans: 'Jeans', Chinos: 'Chinos', 'Formal Trousers': 'Formal Trousers',
    'Casual Trousers': 'Casual Trousers', 'Cargo Pants': 'Cargo Pants', 'Track Pants': 'Track Pants',
    Joggers: 'Joggers', Shorts: 'Shorts', 'Night Pants': 'Night Pants', Jackets: 'Jacket',
    Blazers: 'Blazer', 'Winter Wear': 'Winter Wear', Coats: 'Coat', Sneakers: 'Sneakers',
    'Running Shoes': 'Running Shoes', 'Formal Shoes': 'Formal Shoes', Loafers: 'Loafers',
    Boots: 'Boots', Sandals: 'Sandals', Slippers: 'Slippers', Watches: 'Watch',
    Sunglasses: 'Sunglasses', Belts: 'Belt', Wallets: 'Wallet', Caps: 'Cap', Bags: 'Bag',
    'Other Accessories': 'Accessory',
  }
  return singular[subcategory] ?? subcategory.replace(/s$/, '')
}

type WorkerReply =
  | { id: number; type: 'progress'; progress: RecognitionProgress }
  | { id: number; type: 'result'; result: RecognitionResult }
  | { id: number; type: 'error'; error: string }

type PendingRequest = {
  resolve: (result: RecognitionResult) => void
  reject: (error: Error) => void
  onProgress?: (progress: RecognitionProgress) => void
}

let worker: Worker | undefined
let requestId = 0
const pending = new Map<number, PendingRequest>()

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('../workers/recognition.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data
    const request = pending.get(reply.id)
    if (!request) return
    if (reply.type === 'progress') request.onProgress?.(reply.progress)
    else {
      pending.delete(reply.id)
      if (reply.type === 'result') request.resolve(reply.result)
      else request.reject(new Error(reply.error))
    }
  }
  worker.onerror = () => {
    stopWorker(new Error('On-device recognition stopped unexpectedly.'))
  }
  return worker
}

function stopWorker(error: Error) {
  const current = worker
  worker = undefined
  if (current) {
    current.onmessage = null
    current.onerror = null
    current.terminate()
  }
  for (const request of pending.values()) request.reject(error)
  pending.clear()
}

export function recognizeImage(
  file: Blob,
  onProgress?: (progress: RecognitionProgress) => void,
): CancellablePromise<RecognitionResult> {
  const id = ++requestId
  const request = new Promise<RecognitionResult>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress })
    try {
      getWorker().postMessage({ id, file })
    } catch (error) {
      pending.delete(id)
      reject(error instanceof Error ? error : new Error('On-device recognition could not start.'))
    }
  })
  return Object.assign(request, {
    cancel: () => {
      if (pending.has(id)) stopWorker(abortError())
    },
  })
}

function abortError() {
  const error = new Error('Image suggestions were cancelled.')
  error.name = 'AbortError'
  return error
}

export function hasRecognitionConsent() {
  try {
    return localStorage.getItem(recognitionConsentKey) === 'accepted'
  } catch {
    return false
  }
}

export function saveRecognitionConsent() {
  try {
    localStorage.setItem(recognitionConsentKey, 'accepted')
    return true
  } catch {
    return false
  }
}
