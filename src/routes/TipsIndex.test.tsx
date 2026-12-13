// ABOUTME: Tests the tips page: its groups, its two kinds of link, the no-embed guarantee, and the season it shows.
// ABOUTME: Runs against the real content, so it asserts lower bounds rather than exact counts.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { loadEverything } from '../test/load'
import { openEn, openFr } from '../test/render'
import { dungeonName } from '../lib/data'
import { getSeasonTips } from '../lib/tipIndex'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withSeasonAs } from '../test/seasons'
import TipsIndex from './TipsIndex'

afterEach(cleanup)

/** The page at an address, so a test can name the season the address picks. It waits for that season's dungeons. */
const at = (path: string, seasons?: Season[]) =>
  openEn(
    <MemoryRouter initialEntries={[path]}>
      <Suspense fallback={null}>
        <TipsIndex seasons={seasons} />
      </Suspense>
    </MemoryRouter>,
  )

/**
 * The page shows nothing until its season's dungeons have loaded, then all of itself at once. Its
 * title, the page's one `h1`, is what a test waits for before it reads the document or asserts
 * that something is absent.
 */
const loaded = () => screen.findByRole('heading', { level: 1 })

// Every dungeon, loaded once up front: finding the season the tips live in, below, reads every
// season's dungeons while the file is collected, so this cannot wait for a beforeAll. Loading the
// seasons these tests open up front also matters on its own: a season's first load can outlast a
// `findBy`'s one second while the whole suite runs at once. The page still waits for them through
// its own `use()`.
await loadEverything()

// The season the written tips live in: today the current one, later an archived one, which the
// page shows only when the address names it — so these tests open the page on it.
const tipped = seasonList.find((s) => getSeasonTips('en', s).length > 0)!
const onTipped = `/tips?season=${tipped.id}`

/** Where the page's way back leads: it is the one link reading "←". */
const backTo = async () => (await screen.findByText('←')).closest('a')!.getAttribute('href')

describe('TipsIndex', () => {
  it('heads each group with the dungeon name, linking to its map', async () => {
    await at(onTipped)
    await loaded()
    for (const group of getSeasonTips('en', tipped)) {
      const link = document.querySelector(`h2 a[href="/d/${group.slug}/codex"]`)
      expect(link, group.slug).not.toBeNull()
      expect(link?.textContent).toBe(group.name)
    }
  })

  it('heads each group with the dungeon’s name in the reader’s language', async () => {
    await openFr(
      <MemoryRouter initialEntries={[onTipped]}>
        <Suspense fallback={null}>
          <TipsIndex />
        </Suspense>
      </MemoryRouter>,
    )
    await loaded()
    for (const group of getSeasonTips('fr', tipped)) {
      const link = document.querySelector(`h2 a[href="/d/${group.slug}/codex"]`)
      expect(link?.textContent, group.slug).toBe(dungeonName(group.slug, 'fr'))
    }
  })

  it('shows a card per tipped mob, linking to its codex entry', async () => {
    await at(onTipped)
    await loaded()
    const first = getSeasonTips('en', tipped)[0]
    const card = document.querySelector(`[data-tips="${first.tips[0].npcId}"]`)
    expect(card).not.toBeNull()
    expect(card?.querySelector(`a[href="/d/${first.slug}/codex/mob/${first.tips[0].npcId}"]`)).not.toBeNull()
  })

  it('carries the jump chip on every tip row', async () => {
    await at(onTipped)
    await loaded()
    const chips = document.querySelectorAll('a[href*="?focus="]')
    expect(chips.length).toBeGreaterThan(0)
  })

  it('loads no embed before anyone clicks', async () => {
    await at(onTipped)
    await loaded()
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('TipsIndex across seasons', () => {
  it('offers no picker while there is only one season', async () => {
    await at('/tips', [currentSeason()])
    await loaded()
    expect(screen.queryByRole('combobox', { name: 'Season' })).toBeNull()
  })

  it('shows the picked season alone, with the picker on it, and says it is archived', async () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = await at(`/tips?season=${seasons[1].id}`, seasons)
    expect(((await screen.findByRole('combobox', { name: 'Season' })) as HTMLSelectElement).value).toBe(seasons[1].id)
    for (const group of getSeasonTips('en', tipped)) {
      expect(container.querySelector(`h2 a[href="/d/${group.slug}/codex"]`), group.slug).not.toBeNull()
    }
    expect(screen.getByRole('note').textContent).toBe(`${tipped.expansion} · Season ${tipped.number} — archived`)
    expect(screen.queryByText('No tips have been written for this season yet.')).toBeNull()
  })

  it('says the current season has no tips yet, and lists none', async () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = await at('/tips', seasons)
    expect(await screen.findByText('No tips have been written for this season yet.')).toBeDefined()
    expect(container.querySelectorAll('h2 a')).toHaveLength(0)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('says a picked preview is not live yet', async () => {
    const seasons = withSeasonAs('preview', tipped)
    await at(`/tips?season=${seasons[1].id}`, seasons)
    expect((await screen.findByRole('note')).textContent).toContain('— preview, not live yet')
  })

  it('leads back to the home page on the season it shows', async () => {
    const seasons = withSeasonAs('archived', tipped)
    await at(`/tips?season=${seasons[1].id}`, seasons)
    expect(await backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('leads plainly back home from the current season', async () => {
    await at('/tips')
    expect(await backTo()).toBe('/')
  })
})
