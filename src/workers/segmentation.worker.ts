import {
  Tensor,
  getWebGpuDevice,
  isWebGPUSupported,
  loadAndCompile,
  loadLiteRt,
  setWebGpuDevice,
  unloadLiteRt,
} from '@litertjs/core'
import type { CompiledModel } from '@litertjs/core'
import {
  segmentationModel,
  segmentationRevision,
  segmentationWidth,
} from '../services/segmentation-model'

const scope = self
type GpuDevice = { lost: Promise<unknown>; destroy: () => void }
type GpuAdapter = { requestDevice: () => Promise<GpuDevice> }
type BrowserGpu = {
  requestAdapter: (options?: { powerPreference: 'low-power' }) => Promise<GpuAdapter | null>
}
const modelUrl = `https://huggingface.co/${segmentationModel}/resolve/${segmentationRevision}/clothseg.tflite`
const cacheName = 'pranav-archive-clothing-segmentation-v1'
let model: CompiledModel | undefined
let modelPromise: Promise<CompiledModel> | undefined
let gpuDevice: GpuDevice | undefined
let gpuDeviceLost = false
let runtimeLoaded = false
let queue = Promise.resolve()

function gpuFailure(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error)
  return /mapAsync|GPUDevice|GPU device|graphics device was lost|external Instance|device lost/i.test(detail)
}

function disposeRuntime() {
  const compiled = model
  const device = gpuDevice
  model = undefined
  modelPromise = undefined
  gpuDevice = undefined
  gpuDeviceLost = false
  try {
    compiled?.delete()
  } catch (error) {
    console.warn('LiteRT model cleanup failed', error instanceof Error ? error.name : 'Unknown')
  }
  if (runtimeLoaded) {
    runtimeLoaded = false
    try {
      unloadLiteRt()
    } catch (error) {
      console.warn('LiteRT runtime cleanup failed', error instanceof Error ? error.name : 'Unknown')
    }
  }
  device?.destroy()
}

async function canCacheModel(id: number, response: Response) {
  try {
    const storage = navigator.storage
    if (!storage?.estimate) return false
    const { quota, usage } = await storage.estimate()
    const modelBytes = Number(response.headers.get('content-length')) || 176 * 1024 * 1024
    return quota !== undefined && usage !== undefined && quota - usage >= modelBytes * 1.2
  } catch (error) {
    progress(id, {
      status: 'loading',
      stage: 'model',
      message: 'Available storage could not be checked; the model will not be kept offline.',
    })
    console.warn('Model storage estimate failed', error instanceof Error ? error.name : 'Unknown')
    return false
  }
}

async function downloadModel() {
  const response = await fetch(modelUrl, { mode: 'cors' })
  if (!response.ok || !response.body) {
    throw new Error(`The local clothing model could not be downloaded (HTTP ${response.status}).`)
  }
  return response
}

function progress(id: number, data: {
  status: 'loading' | 'ready'; stage?: 'runtime' | 'model' | 'analysis'; progress?: number; message?: string
}) {
  scope.postMessage({ id, type: 'progress', progress: data })
}

function trackedReader(reader: ReadableStreamDefaultReader<Uint8Array>, id: number, total: number) {
  let loaded = 0
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const result = await reader.read()
        if (result.done) {
          controller.close()
          return
        }
        loaded += result.value.byteLength
        progress(id, {
          status: 'loading',
          stage: 'model',
          progress: total ? Math.min(100, Math.floor(loaded / total * 100)) : undefined,
        })
        controller.enqueue(result.value)
      } catch (error) {
        controller.error(error)
      }
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
  return stream.getReader()
}

async function loadModel(id: number) {
  if (gpuDeviceLost) throw new Error('The graphics device was lost. Retry background removal or keep the original photo.')
  if (model) return model
  if (modelPromise) return modelPromise
  modelPromise = (async () => {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    if (memory !== undefined && memory < 4) {
      throw new Error('Background removal is disabled on this low-memory device. You can still archive the original photo.')
    }
    if (!isWebGPUSupported()) {
      throw new Error('Background removal requires a supported WebGPU device. Keep the original photo or use another device.')
    }
    progress(id, { status: 'loading', stage: 'runtime' })
    await loadLiteRt(new URL('/vendor/litert/litert_wasm_internal.js', scope.location.origin).toString())
    runtimeLoaded = true
    const gpu = (navigator as Navigator & { gpu?: BrowserGpu }).gpu
    if (!gpu) throw new Error('Background removal requires a supported WebGPU device. Keep the original photo or use another device.')
    const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' })
    if (!adapter) throw new Error('No compatible graphics device is available. Keep the original photo or use another device.')

    progress(id, { status: 'loading', stage: 'model' })
    let cache: Cache | undefined
    try {
      cache = await caches.open(cacheName)
    } catch {
      progress(id, {
        status: 'loading',
        stage: 'model',
        message: 'This browser cannot keep the model for offline use; it may need to download again.',
      })
    }
    let response: Response | undefined
    try {
      response = await cache?.match(modelUrl)
    } catch {
      progress(id, {
        status: 'loading',
        stage: 'model',
        message: 'The cached model could not be opened; it will be downloaded again.',
      })
    }
    if (cache) {
      try {
        for (const entry of await cache.keys()) {
          if (entry.url !== modelUrl) await cache.delete(entry)
        }
      } catch (error) {
        progress(id, {
          status: 'loading',
          stage: 'model',
          message: 'Older cached model data could not be removed.',
        })
        console.warn('Old model cache cleanup failed', error instanceof Error ? error.name : 'Unknown')
      }
    }
    if (!response) {
      response = await downloadModel()
      if (cache && await canCacheModel(id, response)) {
        void cache.put(modelUrl, response.clone()).catch(error => {
          progress(id, {
            status: 'loading',
            stage: 'model',
            message: 'The model could not be saved for offline use and may need to download again.',
          })
          console.warn('Model cache write failed', error instanceof Error ? error.name : 'Unknown')
        })
      } else if (cache) {
        progress(id, {
          status: 'loading',
          stage: 'model',
          message: 'There is not enough confirmed storage to keep this model offline; it may need to download again.',
        })
      }
    }
    if (!response.body) throw new Error('The cached clothing model could not be opened. Clear the site cache and retry.')

    const device = await adapter.requestDevice()
    gpuDevice = device
    setWebGpuDevice(device)
    if (getWebGpuDevice() !== device) throw new Error('The graphics device could not be safely initialized.')
    void device.lost.then(() => {
      if (gpuDevice === device) gpuDeviceLost = true
    })
    const total = Number(response.headers.get('content-length')) || 0
    model = await loadAndCompile(trackedReader(response.body.getReader(), id, total), { accelerator: 'webgpu' })
    if (getWebGpuDevice() !== device || gpuDeviceLost) {
      throw new Error('The graphics device was lost while preparing the model.')
    }
    if (!model.isFullyAccelerated || model.options.accelerator !== 'webgpu') {
      disposeRuntime()
      throw new Error('This device cannot run the cutout model safely on its graphics hardware. Keep the original photo.')
    }
    gpuDeviceLost = false
    return model
  })().catch(error => {
    modelPromise = undefined
    if (runtimeLoaded) disposeRuntime()
    throw error
  })
  return modelPromise
}

async function analyze(id: number, file: Blob) {
  const loaded = await loadModel(id)
  const image = await createImageBitmap(file, {
    imageOrientation: 'from-image',
    resizeWidth: segmentationWidth,
    resizeHeight: segmentationWidth,
  })
  const canvas = new OffscreenCanvas(segmentationWidth, segmentationWidth)
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('This browser could not prepare the photo for background removal.')
    context.drawImage(image, 0, 0, segmentationWidth, segmentationWidth)
    const pixels = context.getImageData(0, 0, segmentationWidth, segmentationWidth).data
    const planeSize = segmentationWidth * segmentationWidth
    const input = new Float32Array(planeSize * 3)
    for (let pixel = 0; pixel < planeSize; pixel++) {
      const source = pixel * 4
      input[pixel] = pixels[source]! / 127.5 - 1
      input[planeSize + pixel] = pixels[source + 1]! / 127.5 - 1
      input[planeSize * 2 + pixel] = pixels[source + 2]! / 127.5 - 1
    }

    progress(id, { status: 'loading', stage: 'analysis' })
    const inputTensor = new Tensor(input, [1, 3, segmentationWidth, segmentationWidth])
    let outputs: Tensor[] = []
    try {
      outputs = await loaded.run(inputTensor)
      const outputTensor = outputs[0]
      if (!outputTensor || outputTensor.shape.join(',') !== `1,4,${segmentationWidth},${segmentationWidth}`) {
        throw new Error('The clothing model returned an unsupported image mask.')
      }
      const logits = await outputTensor.data()
      const labels = new Uint8Array(planeSize)
      const areas: [number, number, number] = [0, 0, 0]
      for (let pixel = 0; pixel < planeSize; pixel++) {
        let bestClass = 0
        let bestScore = Number.NEGATIVE_INFINITY
        for (let classIndex = 0; classIndex < 4; classIndex++) {
          const score = Number(logits[classIndex * planeSize + pixel]!)
          if (score > bestScore) {
            bestScore = score
            bestClass = classIndex
          }
        }
        labels[pixel] = bestClass
        if (bestClass > 0) areas[bestClass - 1]++
      }
      const largestArea = Math.max(...areas)
      if (largestArea < planeSize * 0.008 || largestArea > planeSize * 0.96) {
        throw new Error('No reliable garment shape was found. Retry with a closer, well-lit photo or keep the original.')
      }
      return { labels, areas }
    } finally {
      inputTensor.delete()
      for (const output of outputs) output.delete()
    }
  } catch (error) {
    if (gpuDeviceLost || gpuFailure(error)) {
      disposeRuntime()
      throw new Error('The graphics device was lost during cutout analysis. The original photo is unchanged; retry once or keep it.')
    }
    throw error
  } finally {
    canvas.width = 0
    canvas.height = 0
    image.close()
  }
}

scope.onmessage = (event: MessageEvent<{ id: number; file: Blob }>) => {
  const { id, file } = event.data
  const result = queue.then(() => analyze(id, file))
  queue = result.then(() => undefined, () => undefined)
  void result.then(
    value => {
      progress(id, { status: 'ready' })
      scope.postMessage({ id, type: 'result', result: value }, { transfer: [value.labels.buffer] })
    },
    error => scope.postMessage({
      id,
      type: 'error',
      error: error instanceof Error ? error.message : 'On-device background removal failed.',
      retryable: gpuDeviceLost || gpuFailure(error),
    }),
  )
}
