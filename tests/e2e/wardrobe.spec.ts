import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function photo(page: Page, filename: string, color = '#233950', width = 320) {
  const image = await page.evaluate(({ fill, width }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = 480
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    context.fillStyle = fill
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }, { fill: color, width })
  return { name: filename, mimeType: 'image/png', buffer: Buffer.from(image, 'base64') }
}

async function selectPieceMetadata(page: Page, name: string, color: string) {
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('combobox', { name: 'Subcategory', exact: true }).selectOption({ label: 'Polo Shirts' })
  await page.getByLabel('Primary color', { exact: true }).fill(color)
}

function product(page: Page, name: string) {
  return page.getByRole('article').filter({ has: page.getByRole('link', { name, exact: true }) })
}

async function catalogPiece(page: Page, name: string, color: string) {
  await page.goto('/add')
  await page.getByLabel('Select photos', { exact: true }).setInputFiles(await photo(page, 'polo.png'))
  await selectPieceMetadata(page, name, color)
  await page.getByRole('button', { name: 'Archive Piece', exact: true }).click()
  await expect(page).toHaveURL(/\/item\/[a-z0-9-]+$/i)
}

test('a new archive starts empty and never inserts sample wardrobe pieces', async ({ page }) => {
  await page.goto('/home')
  await expect(page.getByRole('heading', { name: 'Your Archive Awaits', exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Catalog your first piece' })).toHaveAttribute('href', '/add')
})

test('color suggestions are editable and the corrected value is saved', async ({ page }) => {
  await page.goto('/add')
  await page.getByLabel('Select photos', { exact: true }).setInputFiles(
    await photo(page, 'navy-garment.png', '#233950'),
  )
  const color = page.getByLabel('Primary color', { exact: true })
  await expect(color).toHaveValue('Navy Blue')
  await expect(page.getByText('Color suggestion · confirm').first()).toBeVisible()
  await color.fill('Midnight Navy')
  await page.getByLabel('Name', { exact: true }).fill('Midnight Polo')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('combobox', { name: 'Subcategory', exact: true }).selectOption({ label: 'Polo Shirts' })
  await page.getByRole('button', { name: 'Archive Piece', exact: true }).click()
  await expect(page).toHaveURL(/\/item\/[a-z0-9-]+$/i)
  await expect(page.getByText('Midnight Navy', { exact: true })).toBeVisible()
})

test('removes records seeded by the previous demo build without touching new items', async ({ page }) => {
  await page.addInitScript(() => {
    const request = indexedDB.open('pranav-archive', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('items', { keyPath: 'id' })
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('items', 'readwrite')
      transaction.objectStore('items').add({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Legacy sample piece',
      })
      transaction.oncomplete = () => db.close()
    }
  })
  await page.goto('/home')
  await expect(page.getByRole('heading', { name: 'Your Archive Awaits', exact: true })).toBeVisible()
  await expect(page.getByText('Legacy sample piece')).toHaveCount(0)
})

test('splash resolves and main navigation supports direct links and Back', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Enter Archive', exact: true }).click()
  await expect(page).toHaveURL(/\/home$/)
  await expect(page.getByRole('heading', { name: /wardrobe collection/i })).toBeVisible()

  await page.getByRole('link', { name: 'Categories', exact: true }).filter({ visible: true }).click()
  await expect(page).toHaveURL(/\/categories$/)
  await expect(page.getByRole('heading', { name: 'Collections', exact: true })).toBeVisible()
  await page.getByRole('link', { name: /shirts & polos/i }).click()
  await expect(page).toHaveURL(/\/category\/tops$/)
  await expect(page.getByRole('heading', { name: 'Shirts & Polos', exact: true })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/categories$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/favorites')
  await expect(page.getByRole('heading', { name: /signature pieces/i })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /signature pieces/i })).toBeVisible()
})

test('photo, search, favorite, edit, export and delete form one persistent journey', async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1024 })
  await catalogPiece(page, 'Harbor Knit Polo', 'Navy Blue')

  await page.goto('/home')
  await page.getByRole('searchbox', { name: 'Search wardrobe' }).fill('Harbor')
  await page.getByRole('button', { name: 'Submit search' }).click()
  await expect(page).toHaveURL(/\/search\?q=Harbor$/)
  const result = product(page, 'Harbor Knit Polo')
  await expect(result).toBeVisible()
  await result.getByRole('link', { name: 'Harbor Knit Polo', exact: true }).first().click()
  const itemUrl = page.url()
  await expect(page.getByRole('heading', { name: /Harbor Knit Polo/i })).toBeVisible()
  await expect(page.getByText('Navy Blue', { exact: true })).toBeVisible()
  const viewPhoto = page.getByRole('button', { name: 'Open image viewer' })
  const catalog = viewPhoto.getByRole('img')
  await expect.poll(() => catalog.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(320)
  await page.screenshot({ path: testInfo.outputPath('item-detail-1280.png'), fullPage: true })
  expect(await catalog.evaluate(async (image: HTMLImageElement) =>
    (await (await fetch(image.src)).blob()).type)).toBe('image/webp')
  await viewPhoto.click()
  const viewer = page.getByRole('dialog', { name: 'Harbor Knit Polo' })
  await expect(viewer).toBeVisible()
  const viewerStage = viewer.getByLabel('Zoomed photo', { exact: true })
  await expect.poll(() => viewerStage.evaluate(stage => stage.scrollHeight - stage.clientHeight)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: testInfo.outputPath('image-viewer-1280.png') })
  await viewer.getByRole('button', { name: 'Original', exact: true }).click()
  const original = viewer.getByRole('img')
  expect(await original.evaluate(async (image: HTMLImageElement) =>
    (await (await fetch(image.src)).blob()).type)).toBe('image/png')
  await viewer.getByRole('button', { name: /^1\.75/ }).click()
  await expect(viewer.getByRole('button', { name: /^1\.75/ })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(viewPhoto).toBeFocused()

  const favorites = await context.newPage()
  await favorites.goto('/favorites')
  await expect(favorites.getByRole('heading', { name: /signature pieces/i })).toBeVisible()
  await page.getByRole('button', { name: 'Add to favorites', exact: true }).click()
  await expect(product(favorites, 'Harbor Knit Polo')).toBeVisible()
  await favorites.reload()
  await expect(product(favorites, 'Harbor Knit Polo')).toBeVisible()
  await product(favorites, 'Harbor Knit Polo').getByRole('button', { name: 'Remove from favorites' }).click()
  await expect(page.getByRole('button', { name: 'Add to favorites', exact: true })).toBeVisible()
  await favorites.close()

  await page.getByRole('link', { name: /edit/i }).click()
  await expect(page.getByRole('heading', { name: 'Edit Clothing Item' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('edit-item-1280.png'), fullPage: true })
  await page.getByLabel('Name', { exact: true }).fill('Harbor Weekend Polo')
  await page.getByLabel('Replacement photo', { exact: true }).setInputFiles(
    await photo(page, 'weekend-polo.png', '#754a36', 256),
  )
  await page.getByRole('button', { name: /save changes/i }).click()
  await expect(page.getByRole('heading', { name: /Harbor Weekend Polo/i })).toBeVisible()
  await expect(page).toHaveURL(itemUrl)
  await expect.poll(() => catalog.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(256)

  await page.goto('/settings')
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: /export/i }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toMatch(/\.json$/i)
  expect(await download.failure()).toBeNull()
  const backupEvent = page.waitForEvent('download', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Back Up Now', exact: true }).click()
  const backup = await backupEvent
  expect(backup.suggestedFilename()).toMatch(/\.zip$/i)
  const backupBytes = await readFile(await backup.path())

  await page.goto(itemUrl)
  await page.setViewportSize({ width: 390, height: 884 })
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('delete-confirmation-390.png') })
  await confirmation.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await page.goto('/search?q=Harbor')
  await expect(page.getByRole('heading', { name: /no matching pieces|no search results/i })).toBeVisible()
  await expect(product(page, 'Harbor Weekend Polo')).toHaveCount(0)

  await page.goto('/settings')
  await page.getByLabel('Backup ZIP', { exact: true }).setInputFiles({
    name: backup.suggestedFilename(), mimeType: 'application/zip', buffer: backupBytes,
  })
  await expect(page.getByRole('status').filter({ hasText: /1 restored/i })).toBeVisible()
  await page.goto(itemUrl)
  await expect(page.getByRole('heading', { name: /Harbor Weekend Polo/i })).toBeVisible()
  await expect.poll(() => catalog.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(256)
})

test('search supports combined filters and changes the sort order', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 884 })
  await catalogPiece(page, 'Zinc Knit Polo', 'Grey')
  await catalogPiece(page, 'Arbor Knit Polo', 'Green')
  await page.goto('/search?q=Knit')
  const resultCards = page.getByRole('article')
  await expect(resultCards).toHaveCount(2)

  await page.getByRole('button', { name: 'Sort', exact: true }).click()
  const sort = page.getByRole('dialog', { name: 'Sort Collection' })
  await expect(sort).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('sort-390.png') })
  await sort.getByRole('button', { name: /alphabetical \(z/i }).click()
  await expect(resultCards.first()).toContainText('Zinc Knit Polo')

  const filtersButton = page.getByRole('button', { name: 'Filters', exact: true })
  await filtersButton.click()
  const filters = page.getByRole('dialog', { name: 'Filter Wardrobe' })
  await expect(filters).toBeVisible()
  await expect(filters.getByRole('button', { name: 'Apply Filters' })).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('filter-390.png') })
  await page.keyboard.press('Escape')
  await expect(filters).toBeHidden()
  await expect(filtersButton).toBeFocused()

  await filtersButton.click()
  await filters.getByRole('button', { name: 'Shirts & Polos', exact: true }).click()
  await filters.getByRole('button', { name: 'Green', exact: true }).click()
  await filters.getByRole('button', { name: 'Apply Filters' }).click()
  await expect(page.getByRole('button', { name: 'Remove filter Green' })).toBeVisible()
  await expect(resultCards).toHaveCount(1)
  await expect(resultCards.first()).toContainText('Arbor Knit Polo')
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(resultCards).toHaveCount(2)
})

test('Shopping Check shows exact and similar items, then the no-match state', async ({ page }) => {
  await catalogPiece(page, 'Harbor Polo', 'Navy')
  await catalogPiece(page, 'Yacht Polo', 'Midnight Blue')
  await page.goto('/shopping-check')
  const query = page.getByRole('searchbox', { name: 'Shopping comparison' })
  await query.fill('navy polo')
  await query.press('Enter')
  await expect(page.getByRole('link', { name: /exact match.*harbor polo/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /similar piece.*yacht polo/i })).toBeVisible()
  await page.getByRole('button', { name: /^Exact \(\d+\)$/ }).click()
  await expect(page.getByRole('link', { name: /yacht polo/i })).toHaveCount(0)
  await query.fill('lavender sequined gown')
  await query.press('Enter')
  await expect(page.getByRole('heading', { name: 'No Similar Pieces Found' })).toBeVisible()
})

test('bulk upload saves valid pieces independently and recovers one failed write', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 884 })
  await page.addInitScript(() => {
    let failOnce = true
    const insert = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (value, key) {
      const request = insert.call(this, value, key)
      if (failOnce && this.name === 'items' && value?.name === 'Deferred Polo') {
        failOnce = false
        this.transaction.abort()
      }
      return request
    }
  })
  await page.goto('/add')
  await page.getByLabel('Select photos', { exact: true }).setInputFiles([
    await photo(page, 'ready.png', '#334963'),
    await photo(page, 'retry.png', '#4b6550'),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a garment photo') },
    { name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.alloc(20 * 1024 * 1024 + 1) },
  ])
  await expect(page.getByRole('heading', { name: 'Bulk Upload Review' })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: /choose a jpeg/i })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: /smaller than 20 mb/i })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('bulk-review-390.png'), fullPage: true })
  await page.getByRole('button', { name: 'Remove notes.txt' }).click()
  await expect(page.getByRole('button', { name: 'Remove notes.txt' })).toHaveCount(0)

  for (const [filename, name, color] of [
    ['ready.png', 'Ready Polo', 'Navy'],
    ['retry.png', 'Deferred Polo', 'Green'],
  ]) {
    const task = page.getByRole('article').filter({ has: page.getByRole('heading', { name: filename, exact: true }) })
    await task.getByRole('button', { name: 'Review & Edit' }).click()
    await selectPieceMetadata(page, name, color)
    await page.getByRole('dialog').getByRole('button', { name: 'Save Details' }).click()
  }

  await page.getByRole('button', { name: 'Save Ready Pieces' }).evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })
  await expect(page.getByText('1 piece saved', { exact: true })).toBeVisible()
  const deferred = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Deferred Polo' }) })
  await expect(deferred.getByRole('alert')).toContainText(/local archive could not be saved|abort/i)
  await deferred.getByRole('button', { name: 'Retry Upload' }).click()
  await expect(page.getByText('2 pieces saved', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'View Collection' }).click()
  await expect(product(page, 'Ready Polo')).toHaveCount(1)
  await expect(product(page, 'Deferred Polo')).toHaveCount(1)
  await page.reload()
  await expect(product(page, 'Ready Polo')).toHaveCount(1)
  await expect(product(page, 'Deferred Polo')).toHaveCount(1)
})
