import { Tensor, loadAndCompile, loadLiteRt } from '@litertjs/core'
import type { CompiledModel } from '@litertjs/core'
import {
  segmentationModel,
  segmentationRevision,
  segmentationWidth,
} from '../services/segmentation-model'

const scope = self
const modelUrl = `https://huggingface.co/${segmentationModel}/resolve/${segmentationRevision}/clothseg.tflite`
const cacheName = 'pranav-archive-clothing-segmentation-v1'
let model: CompiledModel | undefined
let modelPromise: Promise<CompiledModel> | undefined
let queue = Promise.resolve()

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
  if (model) return model
  if (modelPromise) return modelPromise
  modelPromise = (async () => {
    progress(id, { status: 'loading', stage: 'runtime' })
    await loadLiteRt(new URL('/vendor/litert/litert_wasm_internal.js', scope.location.origin).toString())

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
    let cacheWrite: Promise<void> | undefined
    if (!response) {
      response = await downloadModel()
      if (cache) {
        cacheWrite = cache.put(modelUrl, response.clone()).catch(() => {
          progress(id, {
            status: 'loading',
            stage: 'model',
            message: 'The model could not be saved for offline use and may need to download again.',
          })
        })
      }
    }
    if (!response.body) throw new Error('The cached clothing model could not be opened. Clear the site cache and retry.')

    const accelerator = 'gpu' in navigator ? 'webgpu' : 'wasm'
    const total = Number(response.headers.get('content-length')) || 0
    try {
      model = await loadAndCompile(trackedReader(response.body.getReader(), id, total), { accelerator })
    } catch (error) {
      if (accelerator !== 'webgpu') throw error
      await cacheWrite
      let fallback: Response | undefined
      try {
        fallback = await cache?.match(modelUrl)
      } catch {
        progress(id, {
          status: 'loading',
          stage: 'model',
          message: 'The downloaded model could not be read from cache; retrying the download for WebAssembly.',
        })
      }
      if (!fallback?.body) fallback = await downloadModel()
      const fallbackStream = fallback.body
      if (!fallbackStream) throw error
      const fallbackTotal = Number(fallback.headers.get('content-length')) || total
      model = await loadAndCompile(trackedReader(fallbackStream.getReader(), id, fallbackTotal), { accelerator: 'wasm' })
    }
    return model
  })().catch(error => {
    modelPromise = undefined
    throw error
  })
  return modelPromise
}

async function analyze(id: number, file: Blob) {
  const loaded = await loadModel(id)
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const canvas = new OffscreenCanvas(segmentationWidth, segmentationWidth)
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
    let outputTensor: Tensor | undefined
    try {
      const outputs = await loaded.run(inputTensor)
      outputTensor = outputs[0]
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
      outputTensor?.delete()
    }
  } finally {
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
    }),
  )
}
