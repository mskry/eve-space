import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { setup, url, $fetch } from '@nuxt/test-utils/e2e'
import { chromium, firefox, type Locator, type Request, type Page } from '@playwright/test'
import { afterAll, describe, expect, test } from 'vitest'
import { widgetPresetId } from './widget-fixtures'
import { widgetBrowserApi, widgetBrowserRequests } from './widget-browser-fixture'
const api = serve({ fetch: widgetBrowserApi.fetch, hostname: '127.0.0.1', port: 0 })
await once(api, 'listening')
const address = api.address()
if (!address || typeof address === 'string') throw new Error('No API listener')
process.env.NUXT_PUBLIC_API_BASE = `http://127.0.0.1:${address.port}`
afterAll(
  () =>
    new Promise<void>((resolve, reject) =>
      api.close((error) => (error ? reject(error) : resolve())),
    ),
)

const verifyManagerEditor = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(url('/market/widgets'))
  await page.getByRole('heading', { name: 'Data health', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
  const toggle = page.getByRole('switch', { name: 'Published and available' })
  await toggle.focus()
  await page.keyboard.press('Space')
  expect(await toggle.getAttribute('aria-checked')).toBe('false')
  await page.keyboard.press('Space')
  const decimal = page.getByRole('textbox', {
    name: 'Minimum average daily value in ISK',
    exact: true,
  })
  await decimal.fill('9007199254740993.123456')
  const tags = page.getByRole('textbox', { name: 'Type selectors', exact: true })
  await tags.fill('34')
  await tags.press('Enter')
  expect(widgetBrowserRequests.some((request) => request.method === 'PUT')).toBe(false)
  await page.getByRole('button', { name: 'Save preset', exact: true }).click()
  await expect
    .poll(() =>
      widgetBrowserRequests.some(
        (request) => request.method === 'PUT' && request.variables?.expectedRevision === 1,
      ),
    )
    .toBe(true)
  const saved = widgetBrowserRequests.find(
    (request) => request.method === 'PUT' && request.variables?.expectedRevision === 1,
  )!
  expect(saved.variables?.definition).toMatchObject({
    parameters: { minimumAverageDailyValueIsk: '9007199254740993.123456', typeIds: [34] },
  })
}

const trackWidgetPage = (page: Page) => {
  const errors: string[] = []
  const pending = new Set<Request>()
  page.on('request', (request) => {
    if (request.url().startsWith(process.env.NUXT_PUBLIC_API_BASE!)) pending.add(request)
  })
  page.on('requestfinished', (request) => pending.delete(request))
  page.on('requestfailed', (request) => pending.delete(request))
  page.setDefaultTimeout(10000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.text().toLowerCase().includes('hydration')) errors.push(message.text())
  })
  return { errors, pending }
}

const verifyGridResizing = async (page: Page, item: Locator, resize: Locator) => {
  const inlineSpan = () => item.evaluate((node) => node.style.getPropertyValue('--grid-span'))
  const original = await inlineSpan()
  expect(original).toBe('6')
  const rect = await resize.boundingBox()
  if (!rect) throw new Error('Missing resize handle')
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + 260, rect.y + rect.height / 2)
  expect(await inlineSpan()).not.toBe(original)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await inlineSpan()).toBe(original)
  await resize.focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  expect(await inlineSpan()).toBe('8')
  const committed = await inlineSpan()
  const nextRect = await resize.boundingBox()
  if (!nextRect) throw new Error('Missing resize handle')
  await page.mouse.move(nextRect.x + nextRect.width / 2, nextRect.y + nextRect.height / 2)
  await page.mouse.down()
  await page.mouse.move(1, 1)
  await page.mouse.up()
  expect(await inlineSpan()).toBe(committed)
  await resize.evaluate((node) =>
    node.addEventListener(
      'pointerdown',
      (event) => {
        if (event instanceof PointerEvent)
          node.setAttribute('data-pointer', String(event.pointerId))
      },
      { once: true },
    ),
  )
  await page.mouse.move(nextRect.x + nextRect.width / 2, nextRect.y + nextRect.height / 2)
  await page.mouse.down()
  await page.mouse.move(nextRect.x + 100, nextRect.y + nextRect.height / 2)
  await resize.evaluate((node) =>
    node.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: Number(node.getAttribute('data-pointer')),
        bubbles: true,
      }),
    ),
  )
  await page.mouse.up()
  expect(await inlineSpan()).toBe(committed)
}

describe('published Market dashboards in the production app', async () => {
  await setup({
    browser: false,
    port: 3005,
    build: false,
    captureServerLogs: false,
    rootDir: fileURLToPath(new URL('../../../..', import.meta.url)),
    server: true,
    nuxtConfig: {
      nitro: {
        output: { dir: fileURLToPath(new URL('../../../../.output-e2e', import.meta.url)) },
      },
    },
  })
  test('server shell is independent of browser layouts and makes no widget requests', async () => {
    widgetBrowserRequests.length = 0
    const html = await $fetch<string>('/market?section=dashboards&typeId=34')
    expect(html).toContain('Loading dashboard')
    expect(
      widgetBrowserRequests.some((request) => request.operation?.startsWith('MarketWidget')),
    ).toBe(false)
    expect(
      widgetBrowserRequests.some(
        (request) => request.path.includes('quotes') || request.path.includes('history-intent'),
      ),
    ).toBe(false)
  })
  for (const browserType of [chromium, firefox]) {
    test(`${browserType.name()}: anonymous, member and manager reads, local edits, resize cancellation and phone layout`, async () => {
      const browser = await browserType.launch({ headless: true })
      try {
        for (const [role, managementLinkCount] of [
          ['anonymous', 0],
          ['member', 0],
          ['manager', 1],
        ] as const) {
          const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
          await context.addCookies([
            { name: 'widget_role', value: role, url: process.env.NUXT_PUBLIC_API_BASE! },
          ])
          const page = await context.newPage()
          const { errors, pending } = trackWidgetPage(page)
          widgetBrowserRequests.length = 0
          await page.goto(url('/market?section=dashboards&typeId=34'))
          await page
            .getByRole('heading', { name: 'Published mineral report', exact: true })
            .waitFor()
          await page
            .getByTitle('9,007,199,254,740,993.123456 ISK', { exact: true })
            .first()
            .waitFor()
          await page.waitForLoadState('networkidle')
          const managementLink = page.getByRole('link', { name: 'Manage presets and data health' })
          await expect.poll(() => managementLink.count()).toBe(managementLinkCount)
          await expect.poll(() => pending.size).toBe(0)
          const reads = widgetBrowserRequests.filter((request) => request.operation)
          expect(
            reads.filter((request) => request.operation === 'MarketWidgetLibrary'),
          ).toHaveLength(1)
          expect(
            reads.filter((request) => request.operation === 'MarketWidgetResult'),
          ).toHaveLength(2)
          expect(
            reads.every((request) =>
              ['MarketProfiles', 'MarketWidgetLibrary', 'MarketWidgetResult'].includes(
                request.operation!,
              ),
            ),
          ).toBe(true)
          expect(errors).toEqual([])
          const before = widgetBrowserRequests.length
          const item = page.locator(`[data-grid-key="${widgetPresetId}"]`),
            resize = item.getByRole('button', {
              name: 'Resize Published mineral report',
              exact: true,
            })
          await verifyGridResizing(page, item, resize)
          const grip = item.getByRole('button', {
            name: 'Move Published mineral report',
            exact: true,
          })
          await grip.focus()
          await page.keyboard.press('Alt+ArrowRight')
          expect(await grip.evaluate((node) => document.activeElement === node)).toBe(true)
          await page.getByRole('searchbox').first().fill('No matching rows')
          await page.getByText('None of the 1 loaded rows match', { exact: true }).waitFor()
          await page.setViewportSize({ width: 390, height: 844 })
          expect(
            await page
              .locator('.ui-sortable-grid')
              .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length),
          ).toBe(1)
          expect(await resize.isVisible()).toBe(false)
          await page
            .getByRole('button', { name: 'Move Published mineral report earlier', exact: true })
            .click()
          await page.getByRole('button', { name: 'Edit dashboard', exact: true }).click()
          await page
            .getByRole('button', { name: 'Remove Published mineral report', exact: true })
            .click()
          await item.waitFor({ state: 'detached' })
          await expect.poll(() => pending.size).toBe(0)
          expect(
            widgetBrowserRequests
              .slice(before)
              .filter(({ path }) => path === '/graphql' || path.startsWith('/api/modules/market/')),
          ).toEqual([])
          expect(
            widgetBrowserRequests.some(
              (request) =>
                request.path.includes('quotes') || request.path.includes('history-intent'),
            ),
          ).toBe(false)
          if (role === 'manager') await verifyManagerEditor(page)
          await context.close()
        }
      } finally {
        await browser.close()
      }
    })
  }
})
