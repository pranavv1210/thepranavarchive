import { describe, expect, it, vi } from 'vitest'
import { scheduleInference } from '../../src/services/ai-scheduler'
import type { CancellablePromise } from '../../src/services/ai-scheduler'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return {
    promise: Object.assign(promise, {
      cancel: () => {
        const error = new Error('Cancelled')
        error.name = 'AbortError'
        reject(error)
      },
    }) as CancellablePromise<T>,
    resolve,
    reject,
  }
}

describe('on-device inference scheduler', () => {
  it('runs recognition and segmentation work one at a time', async () => {
    const order: string[] = []
    const first = deferred<string>()
    const firstJob = scheduleInference(() => {
      order.push('recognition')
      return first.promise
    })
    const secondJob = scheduleInference(() => {
      order.push('segmentation')
      return Object.assign(Promise.resolve('done'), { cancel: () => {} })
    })

    expect(order).toEqual(['recognition'])
    first.resolve('done')
    await expect(firstJob).resolves.toBe('done')
    await expect(secondJob).resolves.toBe('done')
    expect(order).toEqual(['recognition', 'segmentation'])
  })

  it('removes queued work when it is cancelled', async () => {
    const first = deferred<string>()
    const startQueued = vi.fn(() => Object.assign(Promise.resolve('unexpected'), { cancel: () => {} }))
    const firstJob = scheduleInference(() => first.promise)
    const queuedJob = scheduleInference(startQueued)

    queuedJob.cancel()
    await expect(queuedJob).rejects.toMatchObject({ name: 'AbortError' })
    expect(startQueued).not.toHaveBeenCalled()
    first.resolve('done')
    await expect(firstJob).resolves.toBe('done')
  })

  it('cancels active inference before starting the next job', async () => {
    const first = deferred<string>()
    const cancel = vi.fn(() => {
      const error = new Error('Cancelled')
      error.name = 'AbortError'
      first.reject(error)
    })
    const startQueued = vi.fn(() => Object.assign(Promise.resolve('done'), { cancel: () => {} }))
    const firstJob = scheduleInference(() => Object.assign(first.promise, { cancel }))
    const secondJob = scheduleInference(startQueued)

    firstJob.cancel()
    await expect(firstJob).rejects.toMatchObject({ name: 'AbortError' })
    await expect(secondJob).resolves.toBe('done')
    expect(cancel).toHaveBeenCalledOnce()
    expect(startQueued).toHaveBeenCalledOnce()
  })
})
