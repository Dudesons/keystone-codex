// ABOUTME: A page that throws, in a real browser: a dungeon chunk that imports but holds the wrong shape shows the crash screen, not a blank page.
// ABOUTME: Runs on the production build: the screen names the error, the console keeps it, and a new address or a reload leads out.

import { expect, test, type Page } from '@playwright/test'

const SLUG = 'altar-of-fangs'
const NAME = 'Altar of Fangs'

/**
 * What a deploy out of step with an open tab can serve: a chunk that imports, and is not the
 * bundle the running code expects. A chunk that fails to import is a load failure, and belongs to
 * `loading.spec.ts`.
 */
const WRONG = `**/assets/codex-base-${SLUG}-*.js`
const serveWrongChunk = (page: Page) =>
  page.route(WRONG, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: 'export default {}' }),
  )

/** Every error the console prints from here on. */
function consoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}

test('a page that throws shows what broke, keeps the error in the console, and lets the reader leave', async ({
  page,
}) => {
  const errors = consoleErrors(page)
  await serveWrongChunk(page)
  await page.goto(`./#/d/${SLUG}`)

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Something broke while showing this page')
  // Not the load failure's screen: the chunk arrived.
  await expect(alert).not.toContainText('A new version may have been published')
  // The Overview is no route page.
  await expect(alert).not.toContainText('A route of yours')

  // The error's own words, whatever this build's minifier made of them: a name, then a message.
  const detail = alert.locator('[data-crash-detail]')
  await expect(detail).toHaveText(/^TypeError: .+/)
  const message = (await detail.innerText()).replace(/^TypeError: /, '')
  // A bug stays loud: the screen shows the error, and the console still holds it.
  expect(errors.some((line) => line.includes(message))).toBe(true)

  // The home page loads no dungeon, so the way out works while the chunk is still wrong.
  await alert.getByRole('link', { name: 'Back to home' }).click()
  await expect(page.getByText('Something broke while showing this page')).toHaveCount(0)
  await expect(page.locator(`a[href="#/d/${SLUG}"]`).first()).toBeVisible()
})

test('on a route page the screen says where a route is kept, and a reload brings the page back', async ({
  page,
}) => {
  await serveWrongChunk(page)
  await page.goto(`./#/d/${SLUG}/route`)

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Something broke while showing this page')
  await expect(alert).toContainText('A route of yours is saved in this browser')

  await page.unroute(WRONG)
  await alert.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  await expect(page.getByText('Something broke while showing this page')).toHaveCount(0)
})
