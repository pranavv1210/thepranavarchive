import type { Media } from '../lib/wardrobe'
import { segmentationWidth } from './segmentation'
import type { GarmentTarget } from './segmentation'

export const acceptedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/bmp']
export const imageAccept = acceptedImages.join(',')
export const maximumImageSize = 20 * 1024 * 1024
export const maximumImagePixels = 40_000_000

export type ExtractedColors = { primary: string; secondary: string[] }
export type CatalogImage = { media: Media; colors: ExtractedColors }
export type GarmentMask = { labels: Uint8Array; target: GarmentTarget }

function assertNotAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return
  const error = new Error('Photo processing was cancelled. The original photo is unchanged.')
  error.name = 'AbortError'
  throw error
}

export function validateImage(file: Blob) {
  if (!acceptedImages.includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, AVIF, GIF or BMP image.')
  if (!file.size || file.size > maximumImageSize) throw new Error('Choose an image smaller than 20 MB.')
}

function rgbColorName(red: number, green: number, blue: number) {
  const maximum = Math.max(red, green, blue)
  const minimum = Math.min(red, green, blue)
  const delta = maximum - minimum
  const lightness = (maximum + minimum) / 2
  if (lightness < 34) return 'Black'
  if (lightness > 232) return 'White'
  if (delta < 30) return 'Grey'

  let hue = 0
  if (maximum === red) hue = ((green - blue) / delta) % 6
  else if (maximum === green) hue = (blue - red) / delta + 2
  else hue = (red - green) / delta + 4
  hue = (hue * 60 + 360) % 360

  if (hue < 12 || hue >= 345) return lightness < 100 ? 'Maroon' : 'Red'
  if (hue < 32) return lightness < 112 ? 'Brown' : lightness > 178 ? 'Beige' : 'Tan'
  if (hue < 58) return lightness > 152 ? 'Beige' : 'Yellow'
  if (hue < 88) return lightness < 150 ? 'Olive' : 'Green'
  if (hue < 165) return 'Green'
  if (hue < 205) return 'Teal'
  if (hue < 250) return lightness < 104 ? 'Navy Blue' : 'Blue'
  if (hue < 290) return 'Purple'
  if (hue < 345) return 'Pink'
  return 'Grey'
}

export function extractDominantColors(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): ExtractedColors | undefined {
  if (pixels.length < width * height * 4 || width < 12 || height < 12) return undefined
  const edgeX = Math.floor(width * 0.08)
  const edgeY = Math.floor(height * 0.08)
  const borderCounts = new Map<string, number>()
  const centerCounts = new Map<string, { count: number; rgb: [number, number, number] }>()
  let borderTotal = 0
  let centerTotal = 0

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const offset = (y * width + x) * 4
      const red = pixels[offset]!
      const green = pixels[offset + 1]!
      const blue = pixels[offset + 2]!
      const isBorder = x < edgeX || x >= width - edgeX || y < edgeY || y >= height - edgeY
      const isSkinTone = red > green && green > blue && red - green > 28
        && red > 80 && green > 35 && red - green < 95 && blue < 190
      const key = [red, green, blue].map(value => Math.floor(value / 32)).join(':')
      if (isBorder) {
        borderCounts.set(key, (borderCounts.get(key) ?? 0) + 1)
        borderTotal++
      } else if (!isSkinTone) {
        const color = centerCounts.get(key)
        if (color) color.count++
        else centerCounts.set(key, { count: 1, rgb: [red, green, blue] })
        centerTotal++
      }
    }
  }

  if (!centerTotal) return undefined
  const candidates = new Map<string, number>()
  for (const [bucket, color] of centerCounts) {
    const name = rgbColorName(...color.rgb)
    const centerShare = color.count / centerTotal
    const borderShare = (borderCounts.get(bucket) ?? 0) / Math.max(1, borderTotal)
    if (centerShare < 0.025 || centerShare <= borderShare * 0.72) continue
    candidates.set(name, (candidates.get(name) ?? 0) + color.count)
  }
  const ranked = [...candidates].sort((left, right) => right[1] - left[1]).map(([name]) => name)
  if (!ranked.length) {
    return [...centerCounts.values()]
      .sort((left, right) => right.count - left.count)
      .slice(0, 4)
      .map(({ rgb }) => rgbColorName(...rgb))
      .filter((name, index, names) => names.indexOf(name) === index)
      .reduce<ExtractedColors | undefined>((result, name, index) => {
        if (!index) return { primary: name, secondary: [] }
        result?.secondary.push(name)
        return result
      }, undefined)
  }
  return ranked.length ? { primary: ranked[0]!, secondary: ranked.slice(1, 4) } : undefined
}

async function extractImageColors(image: ImageBitmap) {
  const canvas = document.createElement('canvas')
  canvas.width = 80
  canvas.height = 96
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser could not sample the garment photo.')
  const cropWidth = image.width * 0.82
  const cropHeight = image.height * 0.84
  context.drawImage(image,
    (image.width - cropWidth) / 2, (image.height - cropHeight) / 2, cropWidth, cropHeight,
    0, 0, canvas.width, canvas.height)
  try {
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
    return extractDominantColors(data, width, height)
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

function extractGarmentColors(image: ImageBitmap, { labels, target }: GarmentMask): ExtractedColors | undefined {
  const canvas = document.createElement('canvas')
  canvas.width = 80
  canvas.height = 96
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser could not sample the segmented garment.')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  try {
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
    const candidates = new Map<string, number>()
    let garmentPixels = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const labelX = Math.min(segmentationWidth - 1, Math.floor((x + 0.5) * segmentationWidth / width))
        const labelY = Math.min(segmentationWidth - 1, Math.floor((y + 0.5) * segmentationWidth / height))
        if (labels[labelY * segmentationWidth + labelX] !== target) continue
        const offset = (y * width + x) * 4
        const name = rgbColorName(data[offset]!, data[offset + 1]!, data[offset + 2]!)
        candidates.set(name, (candidates.get(name) ?? 0) + 1)
        garmentPixels++
      }
    }
    if (!garmentPixels) return undefined
    const ranked = [...candidates]
      .filter(([, count]) => count / garmentPixels >= 0.035)
      .sort((left, right) => right[1] - left[1])
      .map(([name]) => name)
    const primary = ranked[0]
    return primary ? { primary, secondary: ranked.slice(1, 4) } : undefined
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

function composeWhiteCatalog(image: ImageBitmap, { labels, target }: GarmentMask) {
  if (labels.length !== segmentationWidth * segmentationWidth) {
    throw new Error('The clothing mask did not match the source photo. Retry background removal.')
  }
  const sourceScale = Math.min(1, 1600 / Math.max(image.width, image.height))
  const sourceWidth = Math.max(1, Math.round(image.width * sourceScale))
  const sourceHeight = Math.max(1, Math.round(image.height * sourceScale))
  const source = document.createElement('canvas')
  source.width = sourceWidth
  source.height = sourceHeight
  const mask = document.createElement('canvas')
  mask.width = segmentationWidth
  mask.height = segmentationWidth
  const canvas = document.createElement('canvas')
  let completed = false
  try {
    const sourceContext = source.getContext('2d')
    if (!sourceContext) throw new Error('This browser could not create the garment cutout.')
    sourceContext.drawImage(image, 0, 0, sourceWidth, sourceHeight)
    const maskContext = mask.getContext('2d')
    if (!maskContext) throw new Error('This browser could not apply the garment mask.')
    const maskPixels = maskContext.createImageData(segmentationWidth, segmentationWidth)
    let maskLeft = segmentationWidth
    let maskTop = segmentationWidth
    let maskRight = -1
    let maskBottom = -1
    for (let y = 0; y < segmentationWidth; y++) {
      for (let x = 0; x < segmentationWidth; x++) {
        const index = y * segmentationWidth + x
        if (labels[index] !== target) continue
        maskPixels.data[index * 4 + 3] = 255
        maskLeft = Math.min(maskLeft, x)
        maskTop = Math.min(maskTop, y)
        maskRight = Math.max(maskRight, x)
        maskBottom = Math.max(maskBottom, y)
      }
    }
    if (maskRight < maskLeft || maskBottom < maskTop) {
      throw new Error('No garment pixels were found for that mask. Try another clothing region.')
    }
    maskContext.putImageData(maskPixels, 0, 0)
    sourceContext.imageSmoothingEnabled = false
    sourceContext.globalCompositeOperation = 'destination-in'
    sourceContext.drawImage(mask, 0, 0, sourceWidth, sourceHeight)
    sourceContext.globalCompositeOperation = 'source-over'

    canvas.width = 800
    canvas.height = 1000
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser could not compose the white catalog image.')
    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, canvas.width, canvas.height)
    const left = Math.floor(maskLeft * sourceWidth / segmentationWidth)
    const top = Math.floor(maskTop * sourceHeight / segmentationWidth)
    const right = Math.min(sourceWidth - 1, Math.ceil((maskRight + 1) * sourceWidth / segmentationWidth) - 1)
    const bottom = Math.min(sourceHeight - 1, Math.ceil((maskBottom + 1) * sourceHeight / segmentationWidth) - 1)
    const width = right - left + 1
    const height = bottom - top + 1
    const scale = Math.min(0.8 * canvas.width / width, 0.8 * canvas.height / height)
    const outputWidth = width * scale
    const outputHeight = height * scale
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, left, top, width, height,
      (canvas.width - outputWidth) / 2, (canvas.height - outputHeight) / 2, outputWidth, outputHeight)
    completed = true
    return canvas
  } finally {
    source.width = 0
    source.height = 0
    mask.width = 0
    mask.height = 0
    if (!completed) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === 'image/webp') resolve(blob)
      else reject(new Error('This browser could not create a WebP image.'))
    }, 'image/webp', quality)
  })
}

async function resize(image: ImageBitmap, edge: number, target: number, signal?: AbortSignal) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not process the image.')
  try {
    let output: Blob | undefined
    for (let size = edge; size >= edge / 2; size = Math.floor(size * 0.8)) {
      assertNotAborted(signal)
      const scale = Math.min(size / Math.max(image.width, image.height), 1)
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.87, 0.77, 0.67, 0.57]) {
        output = await encode(canvas, quality)
        assertNotAborted(signal)
        if (output.size <= target) return output
      }
    }
    if (!output) throw new Error('Image processing did not produce a photo.')
    return output
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

export async function processImageForCatalog(original: Blob, signal?: AbortSignal): Promise<CatalogImage> {
  validateImage(original)
  assertNotAborted(signal)
  const image = await createImageBitmap(original, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened. Try another file.')
  })
  try {
    assertNotAborted(signal)
    if (image.width * image.height > maximumImagePixels) {
      throw new Error('This image exceeds the safe processing limit of 40 megapixels. Choose a smaller photo; the original file is unchanged.')
    }
    const [catalog, thumbnail, colors] = await Promise.all([
      resize(image, 1600, 100_000, signal), resize(image, 480, 40_000, signal), extractImageColors(image),
    ])
    assertNotAborted(signal)
    if (catalog.size > 2 * 1024 * 1024 || thumbnail.size > 512 * 1024) {
      throw new Error('This photo could not be compressed enough. Try a smaller file.')
    }
    return { media: { original, catalog, thumbnail }, colors: colors ?? { primary: '', secondary: [] } }
  } finally {
    image.close()
  }
}

export async function processSegmentedImage(
  original: Blob,
  mask: GarmentMask,
  signal?: AbortSignal,
): Promise<CatalogImage> {
  validateImage(original)
  assertNotAborted(signal)
  const image = await createImageBitmap(original, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened. Try another file.')
  })
  try {
    assertNotAborted(signal)
    if (image.width * image.height > maximumImagePixels) {
      throw new Error('This image exceeds the safe processing limit of 40 megapixels. Choose a smaller photo; the original file is unchanged.')
    }
    const canvas = composeWhiteCatalog(image, mask)
    let clean: Blob
    try {
      clean = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The white-background photo could not be created.')),
          'image/webp', 0.9)
      })
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
    assertNotAborted(signal)
    const cleanImage = await createImageBitmap(clean)
    try {
      const [catalog, thumbnail] = await Promise.all([
        resize(cleanImage, 1600, 100_000, signal), resize(cleanImage, 480, 40_000, signal),
      ])
      assertNotAborted(signal)
      if (catalog.size > 2 * 1024 * 1024 || thumbnail.size > 512 * 1024) {
        throw new Error('This processed photo could not be compressed enough. Keep the original photo instead.')
      }
      return {
        media: { original, catalog, thumbnail },
        colors: extractGarmentColors(image, mask) ?? { primary: '', secondary: [] },
      }
    } finally {
      cleanImage.close()
    }
  } finally {
    image.close()
  }
}

export async function processImage(original: Blob): Promise<Media> {
  return (await processImageForCatalog(original)).media
}
