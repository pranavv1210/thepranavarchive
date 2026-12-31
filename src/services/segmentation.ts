import { segmentationConsentKey } from './segmentation-model'
import type { SegmentationProgress, SegmentationResult } from './segmentation-model'

export {
  segmentationLabels, segmentationModel, segmentationModelSize, segmentationRevision,
  segmentationWidth, selectGarmentTarget,
} from './segmentation-model'
export type { GarmentTarget, SegmentationProgress, SegmentationResult } from './segmentation-model'
export type SegmentationRequest = Promise<SegmentationResult> & { cancel: () => void }

type WorkerReply =
  | { id: number; type: 'progress'; progress: SegmentationProgress }
  | { id: number; type: 'result'; result: SegmentationResult }
  | { id: number; type: 'error'; error: string }

type PendingRequest = {
  resolve: (result: SegmentationResult) => void
  reject: (error: Error) => void
  onProgress?: (progress: SegmentationProgress) => void
}

let worker: Worker | undefined
let requestId = 0
const pending = new Map<number, PendingRequest>()

function getWorker() {
  if (worker) return worker
  worker = new Worker('/vendor/litert/segmentation.worker.js')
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
    for (const request of pending.values()) request.reject(new Error('On-device background removal stopped unexpectedly.'))
    pending.clear()
    worker?.terminate()
    worker = undefined
  }
  return worker
}

export function segmentGarment(
  file: Blob,
  onProgress?: (progress: SegmentationProgress) => void,
): SegmentationRequest {
  const id = ++requestId
  let cancel = () => {}
  const request = new Promise<SegmentationResult>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress })
    cancel = () => {
      const active = pending.get(id)
      if (!active) return
      pending.delete(id)
      active.reject(new Error('Background removal was skipped.'))
    }
    try {
      getWorker().postMessage({ id, file })
    } catch (error) {
      pending.delete(id)
      reject(error instanceof Error ? error : new Error('On-device background removal could not start.'))
    }
  })
  return Object.assign(request, { cancel })
}

export function hasSegmentationConsent() {
  try {
    return localStorage.getItem(segmentationConsentKey) === 'accepted'
  } catch {
    return false
  }
}

export function saveSegmentationConsent() {
  try {
    localStorage.setItem(segmentationConsentKey, 'accepted')
    return true
  } catch {
    return false
  }
}
