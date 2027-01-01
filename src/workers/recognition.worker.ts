import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  RawImage,
  Tensor,
  dot,
  env,
} from '@huggingface/transformers'
import {
  recognitionCandidates,
  recognitionModel,
  recognitionRevision,
  suggestionsFromPredictions,
} from '../services/recognition'

type RequestMessage = { id: number; file: Blob }
type ProgressInfo = { status?: string; file?: string; progress?: number; name?: string }

type ModelSet = {
  processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>
  visionModel: Awaited<ReturnType<typeof CLIPVisionModelWithProjection.from_pretrained>>
  textEmbeddings: number[][]
}

const scope = self
env.allowLocalModels = false
env.allowRemoteModels = true
env.useBrowserCache = true
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1

let models: ModelSet | undefined
let modelPromise: Promise<ModelSet> | undefined
let queue = Promise.resolve()

function disposeTensors(value: unknown, seen = new Set<object>()) {
  if (value instanceof Tensor) {
    value.dispose()
    return
  }
  if (!value || typeof value !== 'object' || seen.has(value)
    || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return
  seen.add(value)
  for (const child of Object.values(value)) disposeTensors(child, seen)
}

function progress(id: number, data: ProgressInfo) {
  scope.postMessage({
    id,
    type: 'progress',
    progress: { status: 'loading', progress: data.progress, file: data.file },
  })
}

function loadModels(id: number) {
  if (models) return Promise.resolve(models)
  if (modelPromise) return modelPromise
  const report = (data: ProgressInfo) => progress(id, data)
  modelPromise = Promise.all([
    AutoProcessor.from_pretrained(recognitionModel, { revision: recognitionRevision, progress_callback: report }),
    AutoTokenizer.from_pretrained(recognitionModel, { revision: recognitionRevision, progress_callback: report }),
    CLIPTextModelWithProjection.from_pretrained(recognitionModel, {
      revision: recognitionRevision,
      dtype: 'q8',
      progress_callback: report,
    }),
    CLIPVisionModelWithProjection.from_pretrained(recognitionModel, {
      revision: recognitionRevision,
      dtype: 'q8',
      progress_callback: report,
    }),
  ]).then(async ([processor, tokenizer, textModel, visionModel]) => {
    const tokens = await tokenizer(recognitionCandidates.map(candidate => candidate.prompt), {
      padding: 'max_length',
      truncation: true,
    })
    let textEmbeddings: number[][]
    try {
      const textOutput = await textModel(tokens)
      try {
        const normalized = textOutput.text_embeds.normalize()
        try {
          textEmbeddings = normalized.tolist()
        } finally {
          normalized.dispose()
        }
      } finally {
        disposeTensors(textOutput)
      }
    } finally {
      disposeTensors(tokens)
    }
    models = { processor, visionModel, textEmbeddings }
    scope.postMessage({ id, type: 'progress', progress: { status: 'ready' } })
    return models
  }).catch(error => {
    modelPromise = undefined
    throw error
  })
  return modelPromise
}

async function infer(id: number, file: Blob) {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (memory !== undefined && memory < 4) {
    throw new Error('Local suggestions are disabled on this low-memory device. You can still enter details manually.')
  }
  const loaded = await loadModels(id)
  const image = await RawImage.read(file)
  let imageVector: number[]
  const imageInputs = await loaded.processor(image)
  try {
    const imageOutput = await loaded.visionModel(imageInputs)
    try {
      const normalized = imageOutput.image_embeds.normalize()
      try {
        imageVector = normalized.tolist()[0]!
      } finally {
        normalized.dispose()
      }
    } finally {
      disposeTensors(imageOutput)
    }
  } finally {
    disposeTensors(imageInputs)
  }
  const scores = loaded.textEmbeddings.map(vector => dot(imageVector, vector))
  return suggestionsFromPredictions(recognitionCandidates.map((candidate, index) => ({
    label: candidate.label,
    score: scores[index]!,
  })))
}

scope.onmessage = (event: MessageEvent) => {
  const { id, file } = event.data as RequestMessage
  const result = queue.then(() => infer(id, file))
  queue = result.then(() => undefined, () => undefined)
  void result.then(
    value => scope.postMessage({ id, type: 'result', result: value }),
    error => scope.postMessage({
      id,
      type: 'error',
      error: error instanceof Error ? error.message : 'On-device recognition failed.',
    }),
  )
}
