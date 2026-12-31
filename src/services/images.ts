import type { Media } from '../lib/wardrobe'

export const acceptedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/bmp']
export const imageAccept = acceptedImages.join(',')
export const maximumImageSize = 20 * 1024 * 1024

export function validateImage(file: Blob) {
  if (!acceptedImages.includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, AVIF, GIF or BMP image.')
  if (!file.size || file.size > maximumImageSize) throw new Error('Choose an image smaller than 20 MB.')
}

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === 'image/webp') resolve(blob)
      else reject(new Error('This browser could not create a WebP image.'))
    }, 'image/webp', quality)
  })
}

async function resize(image: ImageBitmap, edge: number, target: number) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not process the image.')
  let output: Blob | undefined
  for (let size = edge; size >= edge / 2; size = Math.floor(size * 0.8)) {
    const scale = Math.min(size / Math.max(image.width, image.height), 1)
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.87, 0.77, 0.67, 0.57]) {
      output = await encode(canvas, quality)
      if (output.size <= target) return output
    }
  }
  if (!output) throw new Error('Image processing did not produce a photo.')
  return output
}

export async function processImage(original: Blob): Promise<Media> {
  validateImage(original)
  const image = await createImageBitmap(original, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened. Try another file.')
  })
  try {
    const [catalog, thumbnail] = await Promise.all([resize(image, 1600, 100_000), resize(image, 480, 40_000)])
    if (catalog.size > 2 * 1024 * 1024 || thumbnail.size > 512 * 1024) {
      throw new Error('This photo could not be compressed enough. Try a smaller file.')
    }
    return { original, catalog, thumbnail }
  } finally {
    image.close()
  }
}
