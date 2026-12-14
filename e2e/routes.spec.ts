// ABOUTME: Several routes for one dungeon, in a real browser with real localStorage: the route saved
// ABOUTME: before the list existed is still there, and the list survives a reload, on a phone too.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { firstDungeonSlug } from './fixtures'

const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

/** The list beside the route's name. */
const list = (page: Page) => page.getByTestId('route-list')
const nameField = (page: Page) => page.getByPlaceholder('Route name')

/** A press as the device makes one: a tap on a phone, a click elsewhere. */
const press = (locator: Locator, touch: boolean) => (touch ? locator.tap() : locator.click())

const openList = async (page: Page, touch = false) => {
  await press(page.getByRole('button', { name: 'Routes', exact: true }), touch)
  await expect(list(page)).toBeVisible()
}

test('the route saved before routes had a list is the first of the list', async ({ page }) => {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/route`)
  await nameField(page).fill('SAVED BEFORE')
  await page.getByRole('button', { name: '+ Pull' }).click()
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  // The build before the list kept one route per dungeon, as an MDT string under one key. This build
  // saves the same format, so its string goes back under that key, with everything else forgotten.
  await page.evaluate((slug) => {
    const prefix = `midnight-codex:routes:${slug}:`
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!
    const saved = localStorage.getItem(key)!
    localStorage.clear()
    localStorage.setItem(`midnight-codex:route:${slug}`, saved)
  }, slug)
  await page.reload()

  await expect(nameField(page)).toHaveValue('SAVED BEFORE')
  await expect(page.getByText('PULLS · 2')).toBeVisible()
  await openList(page)
  await expect(list(page).getByRole('button', { name: 'SAVED BEFORE' })).toHaveAttribute('aria-current', 'true')
  expect(await page.evaluate((slug) => localStorage.getItem(`midnight-codex:route:${slug}`), slug)).toBeNull()
})

/** Create, rename, duplicate, switch, delete, then reload and find the list as it was left. */
async function useTheList(page: Page, touch: boolean) {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/route`)
  await nameField(page).fill('First')

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: '+ New route' }), touch)
  await expect(nameField(page)).toHaveValue('New route')
  await nameField(page).fill('Second')
  await press(page.getByRole('button', { name: '+ Pull' }), touch)
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Duplicate' }), touch)
  await expect(nameField(page)).toHaveValue('Second 2')
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'First', exact: true }), touch)
  await expect(nameField(page)).toHaveValue('First')
  await expect(page.getByText('PULLS · 1')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Second 2' }), touch)
  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Delete…' }), touch)
  await expect(list(page).getByText('Delete “Second 2”?')).toBeVisible()
  await press(list(page).getByRole('button', { name: 'Delete', exact: true }), touch)
  await expect(nameField(page)).toHaveValue('Second')

  await page.reload()
  await expect(nameField(page)).toHaveValue('Second')
  await expect(page.getByText('PULLS · 2')).toBeVisible()
  await openList(page, touch)
  await expect(list(page).getByRole('button', { name: 'First', exact: true })).toBeVisible()
  await expect(list(page).getByRole('button', { name: 'Second', exact: true })).toHaveAttribute('aria-current', 'true')
  await expect(list(page).getByRole('button', { name: 'Second 2' })).toHaveCount(0)
}

test('routes are created, renamed, duplicated, switched and deleted, and outlast a reload', async ({ page }) => {
  await useTheList(page, false)
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the same, by touch, with the list inside the screen', async ({ page }) => {
    await useTheList(page, true)
    // The list spans the name row, so it stays inside a phone's width.
    const box = (await list(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
  })
})
