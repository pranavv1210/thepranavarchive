import { expect, test } from '@playwright/test'

test('white-background composition applies a garment mask to high-resolution photos', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const imageServicePath: string = '/src/services/images.ts'
    const modelServicePath: string = '/src/services/segmentation-model.ts'
    const { processSegmentedImage } = await import(imageServicePath)
    const { segmentationWidth } = await import(modelServicePath)
    const source = document.createElement('canvas')
    source.width = 2000
    source.height = 1800
    const sourceContext = source.getContext('2d')
    if (!sourceContext) throw new Error('Canvas unavailable')
    sourceContext.fillStyle = '#bbbbbb'
    sourceContext.fillRect(0, 0, source.width, source.height)
    sourceContext.fillStyle = '#192d57'
    sourceContext.fillRect(620, 510, 760, 780)
    const photo = await new Promise<Blob>((resolve, reject) => {
      source.toBlob(blob => blob ? resolve(blob) : reject(new Error('Photo unavailable')), 'image/webp')
    })
    const labels = new Uint8Array(segmentationWidth * segmentationWidth)
    for (let y = 250; y < 518; y++) {
      for (let x = 250; x < 518; x++) labels[y * segmentationWidth + x] = 1
    }

    const processed = await processSegmentedImage(photo, { labels, target: 1 })
    const image = await createImageBitmap(processed.media.catalog)
    const output = document.createElement('canvas')
    output.width = image.width
    output.height = image.height
    const outputContext = output.getContext('2d')
    if (!outputContext) throw new Error('Output canvas unavailable')
    outputContext.drawImage(image, 0, 0)
    const pixels = outputContext.getImageData(0, 0, output.width, output.height).data
    const corners = [
      [...pixels.slice(0, 3)],
      [...pixels.slice((output.width - 1) * 4, (output.width - 1) * 4 + 3)],
      [...pixels.slice((output.height - 1) * output.width * 4, (output.height - 1) * output.width * 4 + 3)],
      [...pixels.slice(pixels.length - 4, pixels.length - 1)],
    ]
    const centerOffset = (Math.floor(output.height / 2) * output.width + Math.floor(output.width / 2)) * 4
    const center = [...pixels.slice(centerOffset, centerOffset + 3)]
    image.close()
    return { width: output.width, height: output.height, corners, center, primary: processed.colors.primary }
  })

  expect(result).toMatchObject({ width: 800, height: 1000, primary: 'Navy Blue' })
  expect(result.corners.flat()).toEqual([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255])
  expect(result.center[0]).toBeLessThan(100)
  expect(result.center[2]).toBeGreaterThan(result.center[0])
})

test('an original can be archived while local cutout analysis is pending', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('pranav-archive-local-segmentation-v1', 'accepted')
  })
  await page.route('**/vendor/litert/segmentation.worker.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'self.onmessage = ({ data }) => self.postMessage({ id: data.id, type: "progress", progress: { status: "loading", stage: "model", progress: 5 } });',
  }))
  await page.goto('/add')
  await page.getByLabel('Select photos', { exact: true }).setInputFiles('public/images/blazer.webp')
  await page.getByRole('button', { name: 'Keep original and continue' }).waitFor()
  await page.getByRole('button', { name: 'Keep original and continue' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Original Jacket')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('combobox', { name: 'Subcategory', exact: true }).selectOption({ label: 'Polo Shirts' })
  await page.getByLabel('Primary color', { exact: true }).fill('Navy Blue')
  await page.getByRole('button', { name: 'Archive Piece', exact: true }).click()
  await expect(page).toHaveURL(/\/item\/[a-z0-9-]+$/i)
  await expect(page.getByText('Original Jacket', { exact: true })).toBeVisible()
})
