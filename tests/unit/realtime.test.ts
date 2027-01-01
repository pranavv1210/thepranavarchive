import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { archive } from '../../src/services/archive'
import { getAuthClient } from '../../src/services/auth'

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }))
vi.mock('../../src/services/auth', () => ({ getAuthClient: vi.fn() }))

const auth = { getSession: vi.fn(), onAuthStateChange: vi.fn() }
const clients: Array<{ channel: ReturnType<typeof vi.fn>; removeChannel: ReturnType<typeof vi.fn> }> = []
const options: Array<Parameters<typeof createClient>[2]> = []
const statusCallbacks: Array<(status: string) => void> = []
const windowHandlers = new Map<string, EventListenerOrEventListenerObject>()
const createClientMock = vi.mocked(createClient)
const getAuthClientMock = vi.mocked(getAuthClient)
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

function makeChannel() {
  const channel = {
    on: vi.fn(function (this: ReturnType<typeof makeChannel>) { return this }),
    subscribe: vi.fn((callback: (status: string) => void) => {
      statusCallbacks.push(callback)
      return channel
    }),
  }
  return channel
}

function makeClient() {
  const channel = makeChannel()
  const client = { channel: vi.fn(() => channel), removeChannel: vi.fn(async () => 'ok') }
  clients.push(client)
  return client
}

async function flushPromises() {
  for (let index = 0; index < 10; index++) await Promise.resolve()
}

function realtime(token: string, expiresAt = new Date(Date.now() + 15 * 60_000).toISOString()) {
  return { url: 'https://supabase.example.test', key: 'publishable-key', token, topic: 'wardrobe:changes', expiresAt }
}

beforeEach(() => {
  vi.useFakeTimers()
  createClientMock.mockClear()
  getAuthClientMock.mockClear()
  clients.length = 0
  options.length = 0
  statusCallbacks.length = 0
  windowHandlers.clear()
  auth.getSession.mockResolvedValue({ data: { session: { access_token: 'owner-session-token' } }, error: null })
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  getAuthClientMock.mockReturnValue({ auth } as unknown as ReturnType<typeof getAuthClient>)
  createClientMock.mockImplementation((_url, _key, clientOptions) => {
    options.push(clientOptions)
    return makeClient() as unknown as ReturnType<typeof createClient>
  })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ realtime: realtime('realtime-token') })))
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: vi.fn((event: string, listener: EventListenerOrEventListenerObject) => windowHandlers.set(event, listener)),
      removeEventListener: vi.fn(),
    },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() },
  })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  for (const [name, descriptor] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['navigator', originalNavigator],
  ] as const) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else Reflect.deleteProperty(globalThis, name)
  }
})

describe('cloud Realtime', () => {
  it('connects privately and forwards invalidations', async () => {
    const onChange = vi.fn()
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(onChange, onStatus)
    await flushPromises()

    expect(createClientMock).toHaveBeenCalledWith(
      'https://supabase.example.test',
      'publishable-key',
      expect.objectContaining({ accessToken: expect.any(Function) }),
    )
    await expect(options[0]?.accessToken?.()).resolves.toBe('realtime-token')
    statusCallbacks[0]?.('SUBSCRIBED')
    expect(onStatus).toHaveBeenCalledWith('connected')
    expect(onChange).toHaveBeenCalledOnce()
    unsubscribe()
  })

  it('reports server authentication failures without retrying', async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json(
      { error: { message: 'Sign in again.' } },
      { status: 401 },
    ))
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(vi.fn(), onStatus)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(onStatus).toHaveBeenCalledWith('unavailable')
    expect(fetch).toHaveBeenCalledOnce()
    expect(createClientMock).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('does not report intentionally disabled Realtime as a connection failure', async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ realtime: null }))
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(vi.fn(), onStatus)
    await flushPromises()

    expect(onStatus).toHaveBeenCalledWith('disabled')
    expect(onStatus).not.toHaveBeenCalledWith('unavailable')
    const focus = windowHandlers.get('focus')
    const online = windowHandlers.get('online')
    if (typeof focus === 'function') focus(new Event('focus'))
    if (typeof online === 'function') online(new Event('online'))
    await flushPromises()
    expect(fetch).toHaveBeenCalledOnce()
    unsubscribe()
  })

  it('reconnects after a channel disconnection', async () => {
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(vi.fn(), onStatus)
    await flushPromises()
    statusCallbacks[0]?.('SUBSCRIBED')
    statusCallbacks[0]?.('CHANNEL_ERROR')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1_000)
    await flushPromises()

    expect(createClientMock).toHaveBeenCalledTimes(2)
    statusCallbacks[1]?.('SUBSCRIBED')
    expect(onStatus).toHaveBeenLastCalledWith('connected')
    unsubscribe()
  })

  it('fetches a fresh signed Realtime token using the refreshed authenticated session', async () => {
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ realtime: realtime('realtime-token-1', new Date(Date.now() + 60_000).toISOString()) }))
      .mockResolvedValueOnce(Response.json({ realtime: realtime('realtime-token-2') }))
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(vi.fn(), onStatus)
    await flushPromises()
    statusCallbacks[0]?.('SUBSCRIBED')

    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'refreshed-session-token' } }, error: null })
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()

    expect(createClientMock).toHaveBeenCalledTimes(2)
    expect(vi.mocked(fetch).mock.calls[1]?.[1]).toMatchObject({
      headers: expect.objectContaining({ Authorization: 'Bearer refreshed-session-token' }),
    })
    await expect(options[1]?.accessToken?.()).resolves.toBe('realtime-token-2')
    unsubscribe()
  })

  it('stops after the bounded reconnect budget is exhausted', async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json(
      { error: { message: 'Temporary failure.' } },
      { status: 503 },
    ))
    const onStatus = vi.fn()
    const unsubscribe = archive.subscribe(vi.fn(), onStatus)

    for (let attempt = 0; attempt < 7; attempt++) {
      await flushPromises()
      if (attempt < 6) {
        await vi.advanceTimersByTimeAsync(1_000 * 2 ** attempt)
        await flushPromises()
      }
    }

    expect(onStatus).toHaveBeenCalledWith('unavailable')
    expect(fetch).toHaveBeenCalledTimes(7)
    expect(createClientMock).not.toHaveBeenCalled()
    unsubscribe()
  })
})
