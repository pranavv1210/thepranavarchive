import { segmentationConsentKey } from './segmentation-model'
import type { SegmentationProgress, SegmentationResult } from './segmentation-model'
import type { CancellablePromise } from './ai-scheduler'

export {
  segmentationLabels, segmentationModel, segmentationModelSize, segmentationRevision,
  segmentationWidth, selectGarmentTarget,
} from './segmentation-model'
export type { GarmentTarget, SegmentationProgress, SegmentationResult } from './segmentation-model'
export type SegmentationRequest = Promise<SegmentationResult> & { cancel: () => void }

type WorkerReply =
  | { id: number; type: 'progress'; progress: SegmentationProgress }
  | { id: number; type: 'result'; result: SegmentationResult }
  | { id: number; type: 'error'; error: string; retryable: boolean }

type PendingRequest = {
  resolve: (result: SegmentationResult) => void
  reject: (error: Error) => void
  onProgress?: (progress: SegmentationProgress) => void
  file: Blob
  retries: number
  retryTimer?: ReturnType<typeof setTimeout>
}

let worker: Worker | undefined
let requestId = 0
const pending = new Map<number, PendingRequest>()
const maximumDeviceRetries = 1
const retryDelayMs = 500

function getWorker() {
  if (worker) return worker
  worker = new Worker('/vendor/litert/segmentation.worker.js')
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data
    const request = pending.get(reply.id)
    if (!request) return
    if (reply.type === 'progress') request.onProgress?.(reply.progress)
    else if (reply.type === 'result') {
      pending.delete(reply.id)
      request.resolve(reply.result)
    } else if (reply.retryable && request.retries < maximumDeviceRetries) {
      request.retries++
      terminateWorker()
      request.retryTimer = setTimeout(() => {
        request.retryTimer = undefined
        startRequest(reply.id, request)
      }, retryDelayMs * 2 ** (request.retries - 1))
    } else {
      pending.delete(reply.id)
      if (reply.retryable) terminateWorker()
      request.reject(new Error(reply.error))
    }
  }
  worker.onerror = () => {
    stopWorker(new Error('On-device background removal stopped unexpectedly.'))
  }
  return worker
}

function terminateWorker() {
  const current = worker
  worker = undefined
  if (current) {
    current.onmessage = null
    current.onerror = null
    current.terminate()
  }
}

function stopWorker(error: Error) {
  terminateWorker()
  for (const request of pending.values()) {
    if (request.retryTimer) clearTimeout(request.retryTimer)
    request.reject(error)
  }
  pending.clear()
}

function startRequest(id: number, request: PendingRequest) {
  if (!pending.has(id)) return
  try {
    getWorker().postMessage({ id, file: request.file })
  } catch (error) {
    pending.delete(id)
    request.reject(error instanceof Error ? error : new Error('On-device background removal could not start.'))
  }
}

export function segmentGarment(
  file: Blob,
  onProgress?: (progress: SegmentationProgress) => void,
): CancellablePromise<SegmentationResult> {
  const id = ++requestId
  const request = new Promise<SegmentationResult>((resolve, reject) => {
    const pendingRequest = { resolve, reject, onProgress, file, retries: 0 }
    pending.set(id, pendingRequest)
    startRequest(id, pendingRequest)
  })
  return Object.assign(request, {
    cancel: () => {
      if (pending.has(id)) stopWorker(abortError())
    },
  })
}

function abortError() {
  const error = new Error('Background removal was cancelled. The original photo is unchanged.')
  error.name = 'AbortError'
  return error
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
