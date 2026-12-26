// ABOUTME: Mounts the highlights page against the real Altar of Fangs pool, in both languages.
// ABOUTME: Checks the page exists, names the dungeon, and offers the way to the codex and route.

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { Suspense, useLayoutEffect, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import HighlightsPage from './HighlightsPage'
import { loadDungeon } from '../lib/codex'
import { getDungeonContent } from '../lib/content'
import { DungeonNotLoadedError, dungeonName, getLookup } from '../lib/data'
import { getHighlights } from '../lib/highlights'
import { SearchProvider } from '../components/SearchPalette'
import { FIRST_LOAD, openEn, openFr } from '../test/render'

afterEach(cleanup)

const SLUG = 'altar-of-fangs'

// The dungeons these tests open in English, loaded once up front: a first load can outlast a
// `findBy`'s one second while the whole suite runs at once. The page still waits for each through
// its own `use()`. French is left to the tests that switch to it, so the switch meets a load.
// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await Promise.all([SLUG, 'murder-row', 'the-blinding-vale'].map((slug) => loadDungeon(slug, 'en')))

const lookup = getLookup(SLUG)!

/** The page waits for its dungeon behind `fallback`, as it waits behind the loading line in `App`. */
const at = (path: string, fallback: ReactNode = null) => (
  <MemoryRouter initialEntries={[path]}>
    {/* `DungeonHeader` carries the search button, and `useSearch` throws outside a provider.
        `App` supplies this in the running app. */}
    <SearchProvider>
      <Routes>
        <Route
          path="/d/:slug"
          element={
            <Suspense fallback={fallback}>
              <HighlightsPage />
            </Suspense>
          }
        />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </SearchProvider>
  </MemoryRouter>
)

describe('Unknown dungeon', () => {
  it('says so instead of crashing, and offers a way home', async () => {
    await openEn(at('/d/no-such-dungeon'))
    expect(await screen.findByText('Unknown dungeon.')).toBeDefined()
    expect(screen.getByText('Back to home')).toBeDefined()
  })
})

describe('Header', () => {
  it('names the dungeon and sums up its forces and packs', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    expect(await screen.findByRole('heading', { name: dungeonName(SLUG, 'en') })).toBeDefined()
    const header = container.querySelector('header')!
    expect(within(header).getByText(dungeonName(SLUG, 'en'))).toBeDefined()
    expect(header.textContent).toContain(`${lookup.dungeon.totalCount} forces`)
  })

  it('offers the codex and the route, each at its own address', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    expect(await screen.findByRole('heading', { name: dungeonName(SLUG, 'en') })).toBeDefined()
    expect(container.querySelector(`a[href="/d/${SLUG}/codex"]`)).not.toBeNull()
    expect(container.querySelector(`a[href="/d/${SLUG}/route"]`)).not.toBeNull()
  })

  it('keeps the briefing on screen while French loads, then shows it in French', async () => {
    // Counts each time the loading fallback reaches the screen: a layout effect runs on a commit.
    let fallbacks = 0
    function Counted() {
      useLayoutEffect(() => {
        fallbacks++
      }, [])
      return null
    }
    await openEn(at(`/d/${SLUG}`, <Counted />))
    expect(await screen.findByText('MOBS TO KNOW')).toBeTruthy()
    const before = fallbacks
    // French still unloaded, so the switch below meets a load rather than passing for want of one.
    expect(() => getDungeonContent(SLUG, 'fr')).toThrow(DungeonNotLoadedError)

    // Awaited for the reason `openIn` gives: the switch suspends on the French load, which the
    // page only starts as it renders in French, so the switch is always tried while it is pending.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'FR' })))
    expect(await screen.findByText('MOBS À CONNAÎTRE', undefined, FIRST_LOAD)).toBeTruthy()
    // The briefing stayed up until French arrived: the loading fallback never took its place.
    expect(fallbacks).toBe(before)
  })

  it('speaks French when the reader does', async () => {
    const { container } = await openFr(at(`/d/${SLUG}`))
    // French is not loaded up front, for the switch above: run alone, this test meets it cold.
    expect(await screen.findByRole('heading', { name: dungeonName(SLUG, 'fr') }, FIRST_LOAD)).toBeDefined()
    expect(container.querySelector('header')!.textContent).toContain('Résumé')
  })
})

describe('The three blocks', () => {
  it('assembles the headings the dungeon has content for', async () => {
    // Altar of Fangs itself has no heading left to assert on here: every one of its non-boss
    // traps now sits on a mob's row instead of the trap list (0 leftovers, matching the
    // measured table), so its own page never renders "OTHER TRAPS" at all. Murder Row still
    // has 16 leftovers and proves the heading renders where content warrants it.
    await openEn(at('/d/murder-row'))
    expect(await screen.findByText('MOBS TO KNOW')).toBeDefined()
    expect(screen.getByText('OTHER TRAPS')).toBeDefined()
    expect(screen.getByText('BOSSES')).toBeDefined()
  })

  it("shows no trap heading for a dungeon whose shortlist claims every trap", async () => {
    await openEn(at(`/d/${SLUG}`))
    // The page first, so the absence below is the page's and not that of a page still loading.
    expect(await screen.findByText('MOBS TO KNOW')).toBeDefined()
    expect(screen.queryByText('OTHER TRAPS')).toBeNull()
  })
})

describe('A dungeon with mobs', () => {
  // A guard: the empty case is NoMobsYet's own test, since this page reads its lookup itself.
  it('says nothing about mobs to come', async () => {
    await openEn(at(`/d/${SLUG}`))
    expect(await screen.findByText('MOBS TO KNOW')).toBeDefined()
    expect(screen.queryByText('MDT’s development version has no mobs for this dungeon yet.')).toBeNull()
  })
})

describe('Tips section', () => {
  // Neither altar-of-fangs nor murder-row, the two dungeons the blocks above exercise, has a
  // written tip — which is exactly why this section shipped without a page-level test to catch
  // it. the-blinding-vale's Sporeblight Belcher does.
  const VALE = 'the-blinding-vale'

  it('renders for a dungeon with a written tip, and links to the mob’s card', async () => {
    const tips = getHighlights(VALE).tips
    expect(tips.length).toBeGreaterThan(0)

    const { container } = await openEn(at(`/d/${VALE}`))
    // The outer page-section heading ('MOB TIPS') and MobTips's own inner label ('TIPS') no
    // longer collide now that they read differently, so this is unambiguous.
    expect(await screen.findByText('MOB TIPS')).toBeDefined()

    // Scoped to the tips entry itself: Sporeblight Belcher also earns a row in the mobs table
    // above, whose own link carries the same accessible name, so an unscoped `getByRole` here
    // would hit strict-mode ambiguity for exactly the reason the testing skill
    // (.claude/skills/testing/SKILL.md) warns Playwright's does.
    const entry = container.querySelector(`[data-tips="${tips[0].npcId}"]`) as HTMLElement
    const link = within(entry).getByRole('link', { name: tips[0].mobName })
    expect(link.getAttribute('href')).toBe(`/d/${VALE}/codex/mob/${tips[0].npcId}`)
  })
})

describe('Credits', () => {
  it('credits the sources on the briefing too, not only on the home page', async () => {
    await openEn(at(`/d/${SLUG}`))
    expect(await screen.findByRole('link', { name: 'Mythic Dungeon Tools' })).toBeDefined()
    expect(screen.getByText(/neither affiliated with nor endorsed by/i)).toBeDefined()
  })
})

describe('Damage', () => {
  it('gives its traps’ damage at +10, the level of a page with no route, and says so', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    // Ritual Chieftain's trap quotes 581k: 581,000 × 1.2 × 1.07^9 = 1,281,774
    expect(container.querySelector('[data-trap="270306"] p')!.textContent).toContain('1.28M')
    expect(screen.getByText('Damage at +10, before armour and defensives')).toBeDefined()
  })

  it('says nothing of it where no trap gives a figure', async () => {
    // A preview dungeon whose cards are still the scaffold's.
    await loadDungeon('iron-docks', 'en')
    await openEn(at('/d/iron-docks'))
    expect(screen.queryByText(/^Damage at/)).toBeNull()
  })
})

describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  const chipOf = (scope: Element, name: string) =>
    within(scope as HTMLElement).getByRole('link', { name }).closest('[data-chip]')!

  it('offers the tags of the page above the mob table, and dims nothing until one is picked', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'TANK' }).getAttribute('aria-pressed')).toBe('false')
    // Zul'jan's Ritual of the Fang, on a boss card: no mob of the table carries `soak`.
    expect(within(group).getByRole('button', { name: 'SOAK' })).toBeDefined()
    // No `prio: 1` spell is a frontal, and an ignored spell is nobody's to pick.
    expect(within(group).queryByRole('button', { name: 'FRONTAL' })).toBeNull()
    expect(within(group).queryByRole('button', { name: 'IGNORE' })).toBeNull()
    expect(container.querySelector('[data-dimmed]')).toBeNull()
    // Above the table it governs.
    const table = container.querySelector('[data-mob]')!
    expect(group.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('dims the chips outside a picked tag, in the mob table and on the boss cards, and removes nothing', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    const rows = container.querySelectorAll('[data-mob]').length
    const bosses = container.querySelectorAll('[data-boss]').length

    fireEvent.click(within(group).getByRole('button', { name: 'TANK' }))

    // Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    // Rav'i: Hydrastrike is `tag: tank`, Ssscavenging `tag: dodge`.
    const ravi = container.querySelector('[data-boss="259445"]')!
    expect(chipOf(ravi, 'Hydrastrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(ravi, 'Ssscavenging').hasAttribute('data-dimmed')).toBe(true)

    expect(container.querySelectorAll('[data-mob]')).toHaveLength(rows)
    expect(container.querySelectorAll('[data-boss]')).toHaveLength(bosses)

    // Taken back, the page reads as it did.
    fireEvent.click(within(group).getByRole('button', { name: 'TANK' }))
    expect(container.querySelector('[data-dimmed]')).toBeNull()
  })

  it('opens on the pick an earlier page made', async () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'DISPEL' }).getAttribute('aria-pressed')).toBe('true')
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('names the row in French', async () => {
    await openFr(at(`/d/${SLUG}`))
    expect(await screen.findByRole('group', { name: 'Mettre en avant' }, FIRST_LOAD)).toBeDefined()
  })

  it('draws no button on a dungeon that shows no spell, whatever an earlier page picked', async () => {
    // Thraegar's Stand, of the season in preview: no card of it holds a `prio: 1` spell yet.
    const bare = 'thraegars-stand'
    await loadDungeon(bare, 'en')
    expect([...getHighlights(bare).mobs, ...getHighlights(bare).bosses].flatMap((mob) => mob.spells)).toEqual([])
    localStorage.setItem('keystone-tags', 'tank')

    await openEn(at(`/d/${bare}`))
    expect(await screen.findByRole('heading', { name: dungeonName(bare, 'en') })).toBeDefined()
    // By name: the header's language switch is a group too.
    expect(screen.queryByRole('group', { name: 'Put forward' })).toBeNull()
  })
})
