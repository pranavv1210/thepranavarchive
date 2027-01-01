export type CancellablePromise<T> = Promise<T> & { cancel: () => void }

type Job = {
  start: () => CancellablePromise<unknown>
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
  operation?: CancellablePromise<unknown>
  cancelled: boolean
  settled: boolean
}

const queue: Job[] = []
let active: Job | undefined

function abortError() {
  const error = new Error('On-device analysis was cancelled.')
  error.name = 'AbortError'
  return error
}

function runNext() {
  if (active) return
  const job = queue.shift()
  if (!job) return
  if (job.cancelled) {
    runNext()
    return
  }

  active = job
  try {
    job.operation = job.start()
  } catch (error) {
    job.settled = true
    job.reject(error)
    active = undefined
    runNext()
    return
  }

  job.operation.then(job.resolve, job.reject).finally(() => {
    job.settled = true
    if (active === job) active = undefined
    runNext()
  })
}

export function scheduleInference<T>(start: () => CancellablePromise<T>): CancellablePromise<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  const job: Job = {
    start: start as () => CancellablePromise<unknown>,
    resolve: value => resolve(value as T),
    reject,
    cancelled: false,
    settled: false,
  }

  const cancel = () => {
    if (job.settled || job.cancelled) return
    job.cancelled = true
    const queuedAt = queue.indexOf(job)
    if (queuedAt >= 0) {
      queue.splice(queuedAt, 1)
      job.settled = true
      job.reject(abortError())
      return
    }
    if (active === job) job.operation?.cancel()
  }

  queue.push(job)
  runNext()
  return Object.assign(promise, { cancel })
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError'
}
