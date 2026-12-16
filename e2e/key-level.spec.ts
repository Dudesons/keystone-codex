// ABOUTME: The key level in real browsers: a link carries it, a session shares it, health and damage follow it.
// ABOUTME: The expected numbers are worked out by hand from the formulas, as the unit tests' are.

import { expect, test } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'

const SLUG = 'murder-row'
/** Bribed Captain: 7,783,812 base health, no `isBoss`. */
const CAPTAIN = 252529

test('a link carries the key level, and the codex shows health at it', async ({ page, browser }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await page.getByLabel('Key level').selectOption('14')
  await page.getByRole('button', { name: 'Copy a link to this route' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const context = await newParticipant(browser)
  const second = await context.newPage()
  try {
    await second.goto(link)
    await second.getByRole('button', { name: 'Load this route' }).click()
    await expect(second.getByLabel('Key level')).toHaveValue('14')

    await second.goto(`./#/d/${SLUG}/codex/mob/${CAPTAIN}`)
    // +14: 1.2 × 1.07^9 × 1.1^4 = 3.230026 → 3.23; 7,783,812 × 3.23 = 25,141,712.76 → 25,141,713
    const card = second.locator(`article[data-npc="${CAPTAIN}"]`).first()
    await expect(card.getByTestId('mob-health')).toHaveText('25.14M HP')
  } finally {
    await context.close()
  }
})

test('an ability’s damage follows the key level on the card, and the briefing page gives it at +10', async ({ page }) => {
  // Ritual Chieftain, no boss: its note and its trap both quote Dismember at 581k in Mythic 0.
  await page.goto('./#/d/altar-of-fangs/codex/mob/270306')
  const card = page.locator('article[data-npc="270306"]').first()
  const dismember = card.locator('[data-spell="1306911"]')
  // +10: 581,000 × 1.2 × 1.07^9 = 1,281,774
  await expect(dismember).toContainText('1.28M')
  await expect(card).toContainText('Damage at +10, before armour and defensives')

  await page.getByLabel('Key level').selectOption('12')
  // +12: 1,281,774 × 1.1^2 = 1,550,946
  await expect(dismember).toContainText('1.55M')
  await expect(card).toContainText('Damage at +12, before armour and defensives')

  // The briefing page has no route, so it reads at +10 whatever the route's level.
  await page.goto('./#/d/altar-of-fangs')
  await expect(page.getByText('Damage at +10, before armour and defensives')).toBeVisible()
  const trap = page.locator('details[data-trap="270306"]')
  await trap.locator('summary').click()
  await expect(trap.locator('p')).toContainText('1.28M')
})

test('a session shares the key level', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Host')
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)

  const guest = await newParticipant(browser)
  const guestPage = await guest.newPage()
  try {
    await acceptInvitation(guestPage, SLUG, room, 'Guest')
    await page.getByLabel('Key level').selectOption('22')
    await expect(guestPage.getByLabel('Key level')).toHaveValue('22')
  } finally {
    await guest.close()
  }
})
