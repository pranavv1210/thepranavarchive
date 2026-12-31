import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === '1') },
})
