import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const viewports = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
]

const routes = [
  { path: '/', name: 'splash' },
  { path: '/home', name: 'home' },
  { path: '/categories', name: 'categories' },
  { path: '/category/tops', name: 'category-tops' },
  { path: '/search', name: 'search' },
  { path: '/favorites', name: 'favorites' },
  { path: '/shopping-check', name: 'shopping-check' },
  { path: '/add', name: 'add' },
  { path: '/add/review', name: 'upload-review' },
  { path: '/settings', name: 'settings' },
]

for (const viewport of viewports) {
  test(`archive pages fit a ${viewport.width}px viewport`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport)
    const runtimeErrors: string[] = []
    page.on('pageerror', (error) => runtimeErrors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') runtimeErrors.push(message.text()) })

    for (const { path, name } of routes) {
      await page.goto(path)
      await expect(page.getByRole('main')).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(documentWidth, `${path} at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${viewport.width}.png`), fullPage: true })
    }

    expect(runtimeErrors).toEqual([])
  })
}

test('primary navigation and upload fields pass an automated WCAG smoke check', async ({ page }) => {
  for (const path of ['/home', '/categories', '/add']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })),
      path,
    ).toEqual([])
  }
})
