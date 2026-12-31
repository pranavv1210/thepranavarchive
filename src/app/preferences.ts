import { useSyncExternalStore } from 'react'
import type { Sensitivity, Sort, Variant } from '../lib/wardrobe'
import { sortChoices } from '../lib/wardrobe'

const storageKey = 'archive-preferences'
const event = 'archive-preferences-changed'
const fallback = ''

type Preferences = { variant: Variant; sort: Sort; sensitivity: Sensitivity }

function snapshot() {
  try { return localStorage.getItem(storageKey) ?? fallback } catch { return fallback }
}

function listen(callback: () => void) {
  window.addEventListener(event, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(event, callback)
    window.removeEventListener('storage', callback)
  }
}

export function usePreferences(): [Preferences, (values: Partial<Preferences>) => void] {
  const raw = useSyncExternalStore(listen, snapshot, () => fallback)
  let stored: Partial<Preferences> = {}
  try { if (raw) stored = JSON.parse(raw) ?? {} } catch { stored = {} }
  const variant = stored.variant === 'original' ? 'original' : 'catalog'
  const sort = sortChoices.find(([key]) => key === stored.sort)?.[0] ?? 'newest'
  const sensitivity = stored.sensitivity === 'strict' || stored.sensitivity === 'broad' ? stored.sensitivity : 'balanced'
  const values: Preferences = { variant, sort, sensitivity }
  return [values, patch => {
    localStorage.setItem(storageKey, JSON.stringify({ ...values, ...patch }))
    window.dispatchEvent(new Event(event))
  }]
}
