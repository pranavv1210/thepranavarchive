import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const require = createRequire(import.meta.url)
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = resolve(dirname(require.resolve('@litertjs/core')), '..')
const output = join(projectRoot, 'public', 'vendor', 'litert')
const files = ['litert_wasm_internal.js', 'litert_wasm_internal.wasm']

await mkdir(output, { recursive: true })
for (const file of files) await copyFile(join(packageRoot, 'wasm', file), join(output, file))
await build({
  entryPoints: [join(projectRoot, 'src', 'workers', 'segmentation.worker.ts')],
  outfile: join(output, 'segmentation.worker.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
})
