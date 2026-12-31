declare const __VERCEL_BUILD__: boolean
/// <reference types="vite-plugin-pwa/client" />

declare module 'virtual:pwa-register' {
  export function registerSW(options?: { immediate?: boolean }): () => void
}
