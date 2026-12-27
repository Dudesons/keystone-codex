// ABOUTME: Tests a dungeon page with the map and both side panels mounted together.
// ABOUTME: Covers the header, the tab switch, and an unknown dungeon.

// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { Suspense } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Awareness } from 'y-protocols/awareness'
import { loadDungeon } from '../lib/codex'
import { cloneKey, dungeonName, getDungeon, getLookup, getNpcLabel, registerDungeon } from '../lib/data'
import { MAP_SCALE } from '../lib/geometry'
import { enemyHealth } from '../lib/health'
import type { WeeklyAffix } from '../lib/keyRules'
import { keyAt } from '../test/keystone'
import { formatHealth } from '../lib/i18n/format'
import { fr } from '../lib/i18n/fr'
import { useRouteDoc, type RouteActions } from '../lib/mdt/useRouteDoc'
import { emptyRoute, nextColor, routeToLua } from '../lib/mdt/route'
import { readRouteString, writeIndex, writeRouteString } from '../lib/mdt/routeStore'
import { decodeMdtString, encodeMdtString } from '../lib/mdt/string'
import { HOLD_MS } from '../components/map/usePullDrag'
import { SearchProvider } from '../components/SearchPalette'
import { listedTwice } from '../test/listedTwice'
import { openEn, openFr } from '../test/render'
import { installMatchMedia, layOutAt } from '../test/viewport'
import DungeonPage from './DungeonPage'

afterEach(cleanup)

/**
 * A socket that never opens.
 *
 * jsdom would otherwise dial the real relay the moment a test clicks Join, which no test may
 * depend on. See `useRouteDoc.test.tsx` for the fuller rationale — this file only needs a
 * session to reach `status !== 'off'`, never a real handshake.
 */
class SilentSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readonly CONNECTING = 0
  readonly OPEN = 1
  readonly CLOSING = 2
  readonly CLOSED = 3
  readyState = 0
  binaryType = 'blob'
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: unknown) => void) | null = null
  constructor(readonly url: string) {}
  send() {}
  close() {
    this.readyState = this.CLOSED
    this.onclose?.()
  }
}

beforeAll(() => {
  // jsdom implements neither of these. The codex panel scrolls to the clicked unit, and the
  // map watches its container to size the viewBox. Both are inert here: jsdom lays
  // everything out at zero, so there is nothing to observe and nowhere to scroll.
  Element.prototype.scrollIntoView = () => {}
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.WebSocket = SilentSocket as unknown as typeof WebSocket
  // jsdom implements neither of these either. Dragging a note's pin captures the pointer once
  // the gesture is confirmed, the same way the map's own pan does (see `DungeonMap.test.tsx`).
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  // Nor does jsdom know what lies under a point: the map does, within its box.
  document.elementFromPoint = (x, y) => {
    const surface = document.querySelector<HTMLElement>('.map-surface')
    const inside = surface && x >= 0 && y >= 0 && x <= surface.clientWidth && y <= surface.clientHeight
    return inside ? surface : document.body
  }
  // jsdom implements no media queries. The page asks which panels dock; a test that sets no width
  // lays out at 1280 px, which docks both.
  installMatchMedia()
})

beforeEach(() => {
  // The route lives in localStorage between mounts, which would leak across tests.
  localStorage.clear()
  layOutAt(1280)
})

const SLUG = 'altar-of-fangs'

// The dungeons these tests open, in the languages they open them, loaded once up front: a first
// load can outlast a `findBy`'s one second while the whole suite runs at once. The page still
// waits for each through its own `use()`. The one test that switches language does so on `SLUG`,
// whose French is loaded here too, so none needs to meet a French load still on its way. Awaited here rather than in a beforeAll: the lookup below is
// read while the file is collected.
await Promise.all([
  ...[SLUG, 'murder-row', 'the-blinding-vale', 'kings-rest'].map((slug) => loadDungeon(slug, 'en')),
  loadDungeon(SLUG, 'fr'),
])

const lookup = getLookup(SLUG)!

/** The page in one of its two modes, waiting for its dungeon as it waits behind `App`'s loading line. */
const page = (mode: 'codex' | 'route', view?: 'map' | 'briefing') => (
  <Suspense fallback={null}>
    <DungeonPage mode={mode} view={view} />
  </Suspense>
)

/**
 * DungeonPage reads its slug from the URL, so it has to be mounted behind a real router.
 * Mounting it also mounts the map and whichever side panel the tab selects — this is the
 * seam where the three come together.
 */
const at = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    {/* `DungeonHeader` carries the search button, and `useSearch` throws outside a provider —
        deliberately, so a button that opens nothing cannot pass unnoticed. `App` supplies this
        in the running app. */}
    <SearchProvider>
      <Routes>
        <Route path="/d/:slug/codex" element={page('codex')} />
        <Route path="/d/:slug/codex/mob/:npcId" element={page('codex')} />
        <Route path="/d/:slug/route" element={page('route')} />
        <Route path="/d/:slug/route/briefing" element={page('route', 'briefing')} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </SearchProvider>
  </MemoryRouter>
)

/**
 * The page shows nothing until its dungeon has loaded, then all of itself at once. Its title, the
 * dungeon's name in the page's one `h1`, is what a test waits for before it reads the container or
 * asserts that something is absent.
 */
const loaded = () => screen.findByRole('heading', { level: 1 })

describe('Unknown dungeon', () => {
  it('says so instead of crashing, and offers a way home', async () => {
    await openEn(at('/d/no-such-dungeon/codex'))
    expect(await screen.findByText('Unknown dungeon.')).toBeDefined()
    expect(screen.getByText('Back to home')).toBeDefined()
  })

  it('mounts neither map nor panel', async () => {
    const { container } = await openEn(at('/d/no-such-dungeon/codex'))
    expect(await screen.findByText('Unknown dungeon.')).toBeDefined()
    expect(container.querySelector('svg')).toBeNull()
    expect(container.querySelector('article')).toBeNull()
  })
})

describe('Header', () => {
  it('names the dungeon and sums up its forces and packs', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    const header = container.querySelector('header')!
    expect(within(header).getByText(dungeonName(SLUG, 'en'))).toBeDefined()
    expect(header.textContent).toContain(`${lookup.dungeon.totalCount} forces`)
    expect(header.textContent).toContain(`${lookup.packs.size} packs`)
  })

  it('shows no timer while `_dungeon.md` leaves it empty', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(container.querySelector('header')!.textContent).not.toMatch(/\d+ min/)
  })

  it('mentions no route until one holds clones', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(container.querySelector('header')!.textContent).not.toContain('route')
  })

  it('shows no collaboration badge while the session is off', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    // The badge renders the room code next to the peer count.
    expect(container.querySelector('header')!.textContent).not.toMatch(/·\s*\d+$/)
  })

  it('carries the language switcher', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    expect(await screen.findByRole('button', { name: 'EN' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'FR' })).toBeDefined()
  })

  it('names the dungeon in French, with its English name beside it', async () => {
    const { container } = await openFr(at(`/d/${SLUG}/codex`))
    // Both from MDT's string table, not from the dictionary.
    expect(await screen.findByRole('heading', { level: 1, name: 'Autel des crochets' })).toBeDefined()
    expect(container.querySelector('header [lang="en"]')!.textContent).toBe('Altar of Fangs')
    expect(screen.getByRole('link', { name: 'Codex' })).toBeDefined()
  })

  it('shows one name to an English reader', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    expect(await screen.findByRole('heading', { level: 1, name: 'Altar of Fangs' })).toBeDefined()
    expect(container.querySelector('header [lang="en"]')).toBeNull()
  })

  it('names a dungeon as MDT’s menu does, not by its englishName', async () => {
    await openEn(at('/d/kings-rest/codex'))
    expect(await screen.findByRole('heading', { level: 1, name: "Kings' Rest" })).toBeDefined()
  })
})

describe('Key level', () => {
  it('shows the level in the header, +10 for a fresh route', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect((screen.getByLabelText('Key level') as HTMLSelectElement).value).toBe('10')
  })

  it('recomputes the health on the cards when the level changes', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '15' } })
    })
    const card = container.querySelector<HTMLElement>('article[data-npc]')!
    const enemy = lookup.enemyById.get(Number(card.dataset.npc))!
    // `enemyHealth` and `formatHealth` are pinned against MDT in their own tests; this proves the
    // page hands its cards the level picked in its header.
    expect(within(card).getByTestId('mob-health').textContent).toBe(
      `${formatHealth('en', enemyHealth(enemy, keyAt(15)))} HP`,
    )
  })

  it('asks which affix is active at +8, and works the cards out with it', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(screen.queryByLabelText('Weekly affix')).toBeNull()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '8' } })
    })

    const boss = lookup.dungeon.enemies.find((e) => e.isBoss)!
    const card = container.querySelector<HTMLElement>(`article[data-npc="${boss.id}"]`)!
    const health = () => within(card).getByTestId('mob-health').textContent
    const inWeekOf = (affix: WeeklyAffix) => `${formatHealth('en', enemyHealth(boss, keyAt(8, affix)))} HP`
    expect(health()).toBe(inWeekOf('fortified'))

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Weekly affix'), { target: { value: 'tyrannical' } })
    })
    expect(health()).toBe(inWeekOf('tyrannical'))
    expect(inWeekOf('tyrannical')).not.toBe(inWeekOf('fortified'))

    // The other tab reads the same week.
    fireEvent.click(screen.getByRole('link', { name: 'Route' }))
    expect((screen.getByLabelText('Weekly affix') as HTMLSelectElement).value).toBe('tyrannical')
  })
})

describe('Codex and Route tabs', () => {
  it('opens on the codex', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    expect(await screen.findByRole('heading', { name: 'BOSSES' })).toBeDefined()
    expect(container.querySelectorAll('article').length).toBeGreaterThan(0)
  })

  it('switches to the route panel and back', async () => {
    await openEn(at(`/d/${SLUG}/codex`))

    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })

  it('keeps the map mounted across both tabs', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(container.querySelector('svg')).not.toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Route' }))
    expect(container.querySelector('svg')).not.toBeNull()
  })
})

describe('Arriving with an invitation link', () => {
  it('redirects the codex address to the route one, keeping the room, and shows the invitation', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex?room=ABC123`))
    // The invitation first: it is where the redirect ends, once the page has loaded.
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()
    expect(container.textContent).toContain('ABC123')
    expect(container.textContent).toMatch(/stay as they are/i)
  })

  it('shows the invitation straight away when the link already points at the route address', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route?room=ABC123`))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(container.textContent).toContain('ABC123')
    expect(container.textContent).toMatch(/stay as they are/i)
  })
})

describe('A link pasted after arrival', () => {
  /** Changes the URL without remounting `DungeonPage`, the way a hash change from a pasted link does. */
  function PasteLink() {
    const navigate = useNavigate()
    return <button onClick={() => navigate(`/d/${SLUG}/codex?room=TESTX`)}>paste link</button>
  }

  const withPasteLink = (path: string) => (
    <MemoryRouter initialEntries={[path]}>
      <SearchProvider>
        <Routes>
          <Route
            path="/d/:slug/codex"
            element={
              <>
                <PasteLink />
                {page('codex')}
              </>
            }
          />
          <Route path="/d/:slug/route" element={page('route')} />
        </Routes>
      </SearchProvider>
    </MemoryRouter>
  )

  it('switches into route mode once the URL carries a room, with no reload', async () => {
    await openEn(withPasteLink(`/d/${SLUG}/codex`))
    expect(await screen.findByRole('heading', { name: 'BOSSES' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'paste link' }))

    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()
    expect(screen.getByRole('button', { name: /join room testx/i })).toBeDefined()
  })

  it('does not force route mode back on someone who has since chosen Codex', async () => {
    await openEn(withPasteLink(`/d/${SLUG}/codex`))
    // The page first: the button sits beside it and shows at once, but a link pasted before
    // arrival is not the case under test.
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'paste link' }))
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()

    // The Codex tab is a plain link to `/d/:slug/codex`, with no room in its query — choosing
    // it is what drops the invitation, not a rule that remembers it was once declined.
    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })
})

describe('Pack outlines', () => {
  const outlines = (container: HTMLElement) => container.querySelectorAll('svg path').length

  it('are drawn in route mode too, where the panel asks you to click a pack', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    const inCodex = outlines(container)
    expect(inCodex).toBeGreaterThanOrEqual(lookup.packs.size)

    fireEvent.click(screen.getByRole('link', { name: 'Route' }))

    // The route starts empty, so no pull outline can account for these.
    expect(outlines(container)).toBe(inCodex)
  })
})

describe('Leaving a room offered by a link', () => {
  it('does not re-offer the room it just escaped, though a reload still would', async () => {
    await openEn(at(`/d/${SLUG}/route?room=ABC123`))
    expect(await screen.findByRole('button', { name: /join room abc123/i })).toBeDefined()

    // A name is required before Join enables.
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: /join room abc123/i }))

    // Connected (or still connecting) — the invitation is gone, replaced by the session view.
    expect(screen.getByText('Leave')).toBeDefined()
    fireEvent.click(screen.getByText('Leave'))

    // The URL still carries `?room=ABC123` — reloading this link must still offer it — but
    // this mounted instance must not put the same invitation back in front of the person who
    // just left it.
    expect(screen.queryByRole('button', { name: /join room abc123/i })).toBeNull()
    expect(screen.getByRole('button', { name: /open a session/i })).toBeDefined()
  })

  it('still offers a different room pasted after leaving the first one', async () => {
    // What is declined is the room just left, not "any invitation for the rest of this mount":
    // a flag would keep suppressing every other room a later link might carry, which is the
    // same bug fix 4 removed, resurrected by fix 5.
    function GoToDifferentRoom() {
      const navigate = useNavigate()
      return <button onClick={() => navigate(`/d/${SLUG}/route?room=DIFFER`)}>paste another link</button>
    }
    const withNavigation = (
      <MemoryRouter initialEntries={[`/d/${SLUG}/route?room=ABC123`]}>
        <SearchProvider>
          <Routes>
            <Route
              path="/d/:slug/route"
              element={
                <>
                  <GoToDifferentRoom />
                  {page('route')}
                </>
              }
            />
          </Routes>
        </SearchProvider>
      </MemoryRouter>
    )

    await openEn(withNavigation)
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: /join room abc123/i }))
    fireEvent.click(screen.getByText('Leave'))
    expect(screen.queryByRole('button', { name: /join room abc123/i })).toBeNull()

    // Awaited, unlike the clicks above: once a session has run, this navigation's render leaves
    // React more work behind, and `act` stops at that work once the render has called `use()`.
    // A synchronous `act` would drop it, and React says so.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'paste another link' })))
    expect(screen.getByRole('button', { name: /join room differ/i })).toBeDefined()
  })
})

describe('Turning down a room offered by a link', () => {
  // New with the dialog: the panel card it replaced could only be accepted or ignored, so
  // somebody who wanted to look at the dungeon first had nothing to click.
  it('drops the invitation without joining', async () => {
    await openEn(at(`/d/${SLUG}/route?room=NOPE01`))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Not now' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /join room nope01/i })).toBeNull()
    // No session was opened: there is nothing to leave.
    expect(screen.queryByText('Leave')).toBeNull()
  })

  it('drops it on Escape too, which the map’s own Escape handler must not swallow', async () => {
    await openEn(at(`/d/${SLUG}/route?room=NOPE02`))
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Leave')).toBeNull()
  })
})

describe('A session that pauses itself', () => {
  it('does not cry outage when the session paused itself', async () => {
    await openEn(at(`/d/${SLUG}/route?room=AWAY01`))
    const dialog = await screen.findByRole('dialog')

    // Fake timers once the page is up, since waiting for it runs on the real clock, and before
    // the session opens: RelayNotice's own grace period runs on the same clock as the pause
    // threshold below, and a real setTimeout scheduled before switching clocks would never fire
    // within this test. The intermediate assertion just below depends on it — if this call
    // moves past the Join click, the grace timer arms on the real clock, never fires, and that
    // assertion fails immediately instead of passing for the wrong reason.
    vi.useFakeTimers()
    try {
      // A name is required before Join enables.
      fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
      fireEvent.click(screen.getByRole('button', { name: /join room away01/i }))
      expect(screen.getByText('Leave')).toBeDefined()

      // SilentSocket never opens, so the session is genuinely unsynced here: this is the
      // real outage case, and the notice must speak up once RelayNotice's own grace period
      // has passed. Pinning this half is what makes the silence asserted below meaningful.
      act(() => void vi.advanceTimersByTime(5000))
      expect(screen.getByText(/not answering/i)).toBeDefined()

      // Walk away from the tab for longer than the hidden-tab pause threshold. The extra
      // 5000ms is headroom past the threshold, not sized for a timer of its own — the grace
      // timer above already fired earlier in this test.
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      act(() => void vi.advanceTimersByTime(5 * 60_000 + 5000))

      // Positive proof the session actually paused, not merely that the notice is absent —
      // the same query would also pass if the session had never opened at all.
      expect(screen.getByText('paused — nobody was here')).toBeDefined()
      expect(screen.queryByText(/not answering/i)).toBeNull()
    } finally {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      vi.useRealTimers()
    }
  })
})

describe('Deep link to a mob', () => {
  const enemy = lookup.dungeon.enemies.find((e) => !e.isBoss)!

  it('opens straight on that entry, alone', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex/mob/${enemy.id}`))
    await loaded()
    const aside = container.querySelector('aside')!
    expect(aside.querySelectorAll('article')).toHaveLength(1)
    expect(aside.textContent).toContain(enemy.name)
  })

  it('offers a way back to the full list', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/${enemy.id}`))
    expect(await screen.findByText('← Back')).toBeDefined()
  })

  it('falls back to the list for a mob the dungeon does not have', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/999999`))
    expect(await screen.findByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })
})

describe('Focusing the map from the URL', () => {
  // jsdom lays everything out at zero, so the map's container is 0×0: `fitTransform` and
  // `focusTransform` both come out of that same zero-sized box. What these tests can prove is
  // that `?focus=` reaches the arithmetic at all — `fitTransform` yields `scale(0)` and
  // `focusTransform` yields something else, which is what distinguishes them here — not that the
  // map ends up usefully placed. That is proven in a real browser, by task 8's end-to-end suite.
  const FOCUS_SLUG = 'the-blinding-vale'
  const FOCUS_NPC = 254850 // Sporeblight Belcher, a member of pack 44 in this dungeon.

  it('moves the map when the URL names a pull', async () => {
    const { container } = await openEn(at(`/d/${FOCUS_SLUG}/codex/mob/${FOCUS_NPC}?focus=44`))
    await loaded()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).not.toContain('scale(0)')
  })

  it('moves the map when the URL names the mob', async () => {
    const { container } = await openEn(at(`/d/${FOCUS_SLUG}/codex/mob/${FOCUS_NPC}?focus=mob`))
    await loaded()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).not.toContain('scale(0)')
  })

  it('leaves the map alone for a value it cannot read', async () => {
    const { container } = await openEn(at(`/d/${FOCUS_SLUG}/codex/mob/${FOCUS_NPC}?focus=pack-44`))
    await loaded()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).toContain('scale(0)')
  })

  it('leaves the map alone for a pull the dungeon does not have', async () => {
    const { container } = await openEn(at(`/d/${FOCUS_SLUG}/codex/mob/${FOCUS_NPC}?focus=99999`))
    await loaded()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).toContain('scale(0)')
  })

  it('does not refit the whole map when a click drops the focus', async () => {
    // Reproduces the regression: clicking a blip navigates from `?focus=44` to the bare codex
    // address (`handleCloneClick` in DungeonPage.tsx), and losing `?focus=` must not be read as
    // a reason to refit — the reader just asked to look at something, and a snap back to the
    // whole-dungeon fit would undo that in the same gesture that requested it.
    const { container } = await openEn(at(`/d/${FOCUS_SLUG}/codex/mob/${FOCUS_NPC}?focus=44`))
    await loaded()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).not.toContain('scale(0)')

    fireEvent.click(container.querySelector('[data-clone="5:10"]')!)

    expect(canvas.style.transform).not.toContain('scale(0)')
  })
})

describe('Points of interest', () => {
  /** Murder Row, not the SLUG the rest of the file uses: Altar of Fangs declares no POI. */
  it('shows the dungeon items in both tabs', async () => {
    await openEn(at('/d/murder-row/codex'))
    expect((await screen.findAllByTestId(/^poi-/)).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('link', { name: 'Route' }))
    expect(screen.getAllByTestId(/^poi-/).length).toBeGreaterThan(0)
  })
})

describe('The mob panel', () => {
  const hoverFirstBlip = (container: HTMLElement) => {
    const blip = container.querySelectorAll('[data-clone]')[0]
    fireEvent.mouseEnter(blip)
    return blip
  }

  /**
   * RoutePanel's forces readout: the label, the running total, the required total and the
   * percent all sit in one row, directly above the bar that carries `data-standing`. Reading
   * that row's text is what lets this file pin the total without a testid RoutePanel does not
   * have — this task's file map does not include RoutePanel.tsx.
   */
  const forcesRow = (container: HTMLElement) =>
    container.querySelector('[data-standing]')!.parentElement!.previousElementSibling as HTMLElement

  /**
   * Blips render enemy-by-enemy (`dungeon.enemies.flatMap(e => e.clones)`), and Murder Row's
   * first enemy alone has 18 clones — so `blips[1]` is the *same* mob as `blips[0]`, not
   * "another" one. The tooltip-suppression comparison is by enemy id, on purpose (see
   * `DungeonPage.tsx`), so a test meaning "a genuinely different mob" has to skip past every
   * clone of the first enemy to land on one.
   */
  const otherEnemyBlipIndex = getLookup('murder-row')!.dungeon.enemies[0].clones.length
  const firstEnemyName = getLookup('murder-row')!.dungeon.enemies[0].name
  const otherEnemyName = getLookup('murder-row')!.dungeon.enemies[1].name

  it('is absent from the codex tab, where the right-hand panel already shows entries', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    await loaded()
    expect(container.querySelector('[data-testid="mob-panel"]')).toBeNull()
  })

  it('appears in the route tab, asking to be given a mob', async () => {
    await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    expect(screen.getByText(/Hover a mob on the map/)).toBeDefined()
  })

  it('fills with the hovered mob, and keeps it once the cursor leaves', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    const blip = hoverFirstBlip(container)
    const panel = screen.getByTestId('mob-panel')
    // Positive proof the hover actually reached the panel, not merely that its text is stable
    // — the empty state is stable too, and would satisfy the check below on its own.
    expect(panel.textContent).toContain(firstEnemyName)
    const named = panel.textContent
    fireEvent.mouseLeave(blip)
    // The entry would clear at the exact moment you moved the mouse toward it.
    expect(screen.getByTestId('mob-panel').textContent).toBe(named)
  })

  it('holds a right-clicked mob while another is hovered, and shows the other in the tooltip', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    const blips = container.querySelectorAll('[data-clone]')
    fireEvent.contextMenu(blips[0])
    const held = screen.getByTestId('mob-panel').textContent
    fireEvent.mouseEnter(blips[otherEnemyBlipIndex])
    expect(screen.getByTestId('mob-panel').textContent).toBe(held)
    expect(screen.getByTestId('clone-tooltip')).toBeDefined()
  })

  it('hides the tooltip on the very mob a right-click just froze, so it is not shown twice', async () => {
    // The natural gesture: hover a blip, then right-click that same blip without moving the
    // cursor. The map's own hover state stays pointed at it across the click, so the tooltip
    // would otherwise repeat the mob the column just pinned.
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    const blip = container.querySelectorAll('[data-clone]')[0]
    fireEvent.mouseEnter(blip)
    fireEvent.contextMenu(blip)
    expect(screen.queryByTestId('clone-tooltip')).toBeNull()
  })

  it('shows no tooltip while nothing is held, since the panel already speaks', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    hoverFirstBlip(container)
    expect(screen.queryByTestId('clone-tooltip')).toBeNull()
  })

  it('goes back to following the hover once the pin is clicked', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    const blips = container.querySelectorAll('[data-clone]')
    fireEvent.contextMenu(blips[0])
    fireEvent.click(screen.getByRole('button', { name: 'Stop holding this mob' }))
    // A genuinely different mob, not another clone of the one just unpinned — see
    // `otherEnemyBlipIndex` above.
    fireEvent.mouseEnter(blips[otherEnemyBlipIndex])
    expect(screen.queryByRole('button', { name: 'Stop holding this mob' })).toBeNull()
    expect(screen.getByTestId('mob-panel').textContent).toContain(otherEnemyName)
  })

  it('tells apart the two entries of a mob MDT lists twice under one npc id', async () => {
    const real = getDungeon('murder-row')!
    const { dungeon, first, second } = listedTwice(real)
    registerDungeon(dungeon)
    try {
      const { container } = await openEn(at('/d/murder-row/codex'))
      fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
      const blipOf = (e: typeof first) =>
        container.querySelector(`[data-clone="${cloneKey(e.mdtIdx, e.clones[0].mdtIdx)}"]`)!
      fireEvent.contextMenu(blipOf(second))
      expect(screen.getByTestId('mob-panel').textContent).toContain(second.name)
      // The held entry is not the one under the cursor, so the tooltip has something to add.
      fireEvent.mouseEnter(blipOf(first))
      expect(screen.getByTestId('clone-tooltip').textContent).not.toContain(second.name)
    } finally {
      registerDungeon(real)
    }
  })

  it('does not add the right-clicked mob to the current pull', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    const before = forcesRow(container).textContent
    fireEvent.contextMenu(container.querySelectorAll('[data-clone]')[0])
    expect(forcesRow(container).textContent).toBe(before)
  })
})

describe('The pull briefing and the mob panel', () => {
  const enemies = getLookup('murder-row')!.dungeon.enemies

  /**
   * The route starts empty, so a briefing has to be given something to brief on: clicking a
   * blip adds its whole pack to the current pull, which is what makes the "▸ Briefing" toggle
   * appear at all.
   */
  const openBriefing = async (container: HTMLElement) => {
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(container.querySelectorAll('[data-clone]')[0])
    fireEvent.click(screen.getByText('▸ Briefing'))
    return [...container.querySelectorAll('[data-mob]')]
  }

  const nameOf = (line: Element) =>
    enemies.find((e) => e.id === Number(line.getAttribute('data-mob')))!.name

  /** Blips render `enemies.flatMap(e => e.clones)`, so an enemy's first one sits past every
      clone of every enemy before it. */
  const firstBlipOf = (container: HTMLElement, enemy: (typeof enemies)[number]) =>
    container.querySelectorAll('[data-clone]')[
      enemies.slice(0, enemies.indexOf(enemy)).reduce((n, e) => n + e.clones.length, 0)
    ]

  it('shows a briefing line’s mob in the left column on hover', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    const line = (await openBriefing(container))[0]
    expect(screen.getByTestId('mob-panel').textContent).not.toContain(nameOf(line))
    fireEvent.mouseEnter(line)
    expect(screen.getByTestId('mob-panel').textContent).toContain(nameOf(line))
  })

  it('leaves a right-clicked mob in place while a briefing line is hovered', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    const lines = await openBriefing(container)
    // A mob the briefing does not list, so "unchanged" cannot be satisfied by accident.
    const pinned = enemies.find((e) => !lines.some((l) => l.getAttribute('data-mob') === String(e.id)))!
    fireEvent.contextMenu(firstBlipOf(container, pinned))
    const held = screen.getByTestId('mob-panel').textContent
    expect(held).toContain(pinned.name)
    fireEvent.mouseEnter(lines[0])
    expect(screen.getByTestId('mob-panel').textContent).toBe(held)
  })
})

describe('The drawing tools', () => {
  /**
   * jsdom lays the map out at zero, so its fit has scale zero and every point a gesture reports is
   * `NaN`. The size the session test below gives the map, then a fit to it.
   */
  const sizeMap = (container: HTMLElement) => {
    const surface = container.querySelector('.map-surface')!
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))
  }

  /** Where a pin sits, read off its transform. */
  const pinAt = (pin: Element) => {
    const [, x, y] = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec((pin as HTMLElement).style.transform)!
    return { x: Number(x), y: Number(y) }
  }

  it('are absent from the codex tab', async () => {
    await openEn(at('/d/murder-row/codex'))
    await loaded()
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull()
  })

  it('keeps the mob panel through a tool change, and hands the column to a placed object', async () => {
    await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    // The mob panel's empty state is what the column shows with nothing selected.
    expect(screen.getByText(/Hover a mob on the map/)).toBeDefined()

    // Picking a tool no longer takes it away: there is still no object to edit.
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(screen.getByText(/Hover a mob on the map/)).toBeDefined()

    // Placing a note selects it, and that is what the editor is for.
    const surface = document.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 30, clientY: 30, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 30, clientY: 30, pointerId: 1 })
    expect(screen.queryByText(/Hover a mob on the map/)).toBeNull()
    expect(screen.getByLabelText('Note text')).toBeDefined()

    // Dropping the selection gives the column back.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByText(/Hover a mob on the map/)).toBeDefined()
  })

  it('drops the active tool on Escape', async () => {
    await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBe('true')

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBeUndefined()
  })

  it('places a note where the map was clicked, and opens it for writing', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 40, clientY: 60 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 60 })

    // The pin is on the map…
    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()
    // …and the column is ready for its text.
    expect(screen.getByLabelText('Note text')).toBeDefined()
  })

  it('writes what is typed into the placed note', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 40, clientY: 60 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 60 })

    fireEvent.change(screen.getByLabelText('Note text'), { target: { value: 'lust here' } })

    // The pin's own hover text is the note's, so the map is what proves the write landed.
    // Scoped to the pin itself: the column's own textarea carries the same value, and a
    // controlled textarea's value shows up in its text content in jsdom, so an unscoped
    // `getByText` here matches both and throws on the ambiguity.
    const pin = container.querySelector('[data-testid="note-pin-0"]') as HTMLElement
    fireEvent.mouseEnter(pin)
    expect(within(pin).getByText('lust here')).toBeDefined()
  })

  it('draws an arrow across the map on a drag', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    // Well clear of the start: a line-mode gesture reports two points however far this went.
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 120, clientY: 80, pointerId: 1 })

    const stroke = container.querySelector('[data-testid="stroke-0"]')
    expect(stroke).toBeTruthy()
    // A plain stroke is a `<polyline>` alone; the `<polygon>` head is what an arrow adds, and
    // what would disappear if `isArrow: true` were ever dropped from the committed object.
    expect(stroke!.querySelector('polygon')).toBeTruthy()
    // MDT's arrow carries no `smooth`: its shaft has butt caps, where a line's are round.
    const drawn = stroke!.querySelectorAll('polyline')
    expect(drawn[drawn.length - 1].getAttribute('stroke-linecap')).toBe('butt')
  })

  it('draws no arrow when the tool is pressed and released without moving', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })

    // A single point has no direction, so no stroke should have reached the map at all.
    expect(container.querySelector('[data-testid="stroke-0"]')).toBeNull()
  })

  it('draws a straight line on a drag: its two ends, and no head', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Line' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 120, clientY: 80, pointerId: 1 })

    const stroke = container.querySelector('[data-testid="stroke-0"]')!
    const points = pointsOf(stroke)
    expect(points).toHaveLength(2)
    expect(points.flat().every(Number.isFinite)).toBe(true)
    expect(stroke.querySelector('polygon')).toBeNull()
    // A line is smoothed as MDT's pencil stroke is; an arrow's own defaults (see the arrow test)
    // leave `smooth` off, and the layer draws that as butt caps. Read off the page's own commit.
    const drawn = stroke.querySelectorAll('polyline')
    expect(drawn[drawn.length - 1].getAttribute('stroke-linecap')).toBe('round')
  })

  it('draws no line when the tool is pressed and released without moving', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Line' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')).toBeNull()
  })

  it('draws a freehand stroke from a dragged gesture', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    for (const x of [20, 40, 60, 80]) {
      fireEvent.pointerMove(surface, { clientX: x, clientY: x / 2, pointerId: 1 })
    }
    fireEvent.pointerUp(surface, { clientX: 80, clientY: 40, pointerId: 1 })

    // One stroke on the map, drawn as a polyline by the layer that already existed.
    const strokes = container.querySelectorAll('[data-testid^="stroke-"]')
    expect(strokes).toHaveLength(1)
    const polyline = strokes[0].querySelector('polyline')!
    expect(polyline.getAttribute('points')!.trim().split(/\s+/).length).toBeGreaterThan(2)
    // No arrowhead: this is a stroke, not an arrow.
    expect(strokes[0].querySelector('polygon')).toBeNull()
  })

  it('leaves no hit target over the codex map after picking a tool and switching tabs', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))

    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))

    // A tool picked in Route mode must not leave a full-surface hit target over the codex
    // map: nothing in the codex tab ever hands `drawing` a gesture to report, so a surface
    // here would only ever sit between the cursor and the blips beneath it.
    expect(container.querySelector('[data-testid="draw-surface"]')).toBeNull()
  })

  it('deletes the selected object with the Delete key', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-hit]')!)
    fireEvent.keyDown(document, { key: 'Delete' })

    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(0)
  })

  it('draws in the colour and the width the brush is set to', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    fireEvent.click(screen.getByTestId('colour-4ade80'))
    fireEvent.click(screen.getByTestId('size-12'))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })

    const polyline = container.querySelector('[data-testid="stroke-0"] polyline')!
    expect(polyline.getAttribute('stroke')).toBe('#4ade80')
    // MDT's own 0.3 factor, applied to the width the brush chose rather than to its default.
    expect(polyline.getAttribute('stroke-width')).toBe(String(12 * 0.3 * MAP_SCALE))
  })

  it('recolours a stroke already drawn, without redrawing it', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    // The stroke's own line is the last of the group: a selected stroke is drawn over a gold
    // halo and an invisible hit target, both of which are polylines through the same points.
    const drawn = () => {
      const all = container.querySelectorAll('[data-testid="stroke-0"] polyline')
      return all[all.length - 1]
    }
    const before = drawn().getAttribute('points')

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-hit]')!)
    fireEvent.click(screen.getByTestId('colour-38bdf8'))

    const polyline = drawn()
    expect(polyline.getAttribute('stroke')).toBe('#38bdf8')
    // The same line, in another colour: an edit that moved a point would not be a recolour.
    expect(polyline.getAttribute('points')).toBe(before)
  })

  it('erases the drawing that is clicked, and leaves the others alone', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    for (const y of [0, 60]) {
      fireEvent.pointerDown(surface, { clientX: 0, clientY: y, pointerId: 1 })
      fireEvent.pointerMove(surface, { clientX: 40, clientY: y, pointerId: 1 })
      fireEvent.pointerUp(surface, { clientX: 40, clientY: y, pointerId: 1 })
    }
    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Erase' }))
    fireEvent.click(container.querySelectorAll('[data-hit]')[0]!)

    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(1)
  })

  it('erases a note as readily as a drawing', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 30, clientY: 30, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 30, clientY: 30, pointerId: 1 })
    expect(container.querySelectorAll('[data-testid^=\"note-pin-\"]')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Erase' }))
    fireEvent.click(container.querySelector('[data-testid^=\"note-pin-\"]')!)

    expect(container.querySelectorAll('[data-testid^=\"note-pin-\"]')).toHaveLength(0)
  })

  it('draws nothing while the eraser is the active tool', async () => {
    // Erase reuses the objects' own hit targets, so it must not also mount the full-map surface
    // that a drawing tool needs — that surface would sit over every one of them.
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Erase' }))

    expect(container.querySelector('[data-testid="draw-surface"]')).toBeNull()
  })

  it('keeps the mob card up while a tool is active but nothing is selected', async () => {
    // The column swaps to the object editor only when there is an object to edit. A tool being
    // up is not that: with nothing selected the editor has only a one-line hint to show, and
    // trading a whole mob card for a sentence is what made drawing feel like it broke the codex.
    await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    expect(screen.getByTestId('mob-panel').textContent).toContain('Hover a mob on the map')
  })

  it('swaps to the editor as soon as an object is selected, and back when it is dropped', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-hit]')!)
    // The stroke's own colour swatches are the editor, and they only exist once it is showing.
    expect(screen.getByTestId('colour-ff365c')).toBeTruthy()
    expect(screen.getByTestId('mob-panel').textContent).not.toContain('Hover a mob on the map')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByTestId('mob-panel').textContent).toContain('Hover a mob on the map')
  })

  it('drops the selection on a tool change, so Delete cannot reach it afterwards', async () => {
    // The halo is only ever shown while the select tool is active; if the selection survived a
    // tool change, Delete could remove an object nothing on screen still looked selected.
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-hit]')!)

    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    fireEvent.keyDown(document, { key: 'Delete' })

    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(1)
  })

  it('leaves Delete alone while a note’s text has focus', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })

    const field = screen.getByLabelText('Note text')
    field.focus()
    fireEvent.keyDown(field, { key: 'Delete' })

    // Still there: a Delete in a text field is a text edit, not a command.
    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()
  })

  it('deselects and drops the tool on Escape, leaving the object itself untouched', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-testid="note-pin-0"]')!)

    fireEvent.keyDown(document, { key: 'Escape' })

    // The tool is gone, the way it already was before this task...
    expect(screen.getByRole('button', { name: 'Select' }).dataset.active).toBeUndefined()
    // …and Escape did not also reach for the Delete branch: the note is still on the map.
    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()
  })

  it('does nothing on Delete when nothing is selected', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    // Placing a note leaves it open for editing (Task 2's own behaviour): Escape is what drops
    // both the tool and that selection, which is what "nothing selected" actually requires here.
    fireEvent.keyDown(document, { key: 'Escape' })

    fireEvent.keyDown(document, { key: 'Delete' })

    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()
  })

  it('moves a note as far as the hand carried it, wherever on the pin the hand pressed', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const pin = () => container.querySelector('[data-testid="note-pin-0"]')!
    const before = pinAt(pin())

    // Five pixels inside the pin, not on its corner: the pin's corner must land seventy pixels on,
    // not under the release point.
    fireEvent.pointerDown(pin(), { clientX: 25, clientY: 25, pointerId: 2 })
    fireEvent.pointerMove(pin(), { clientX: 95, clientY: 25, pointerId: 2, buttons: 1 })
    fireEvent.pointerUp(pin(), { clientX: 95, clientY: 25, pointerId: 2 })

    const after = pinAt(pin())
    expect(after.x - before.x).toBeCloseTo(70, 6)
    expect(after.y - before.y).toBeCloseTo(0, 6)
  })

  /** A stroke's points, read off its own polyline: the last one in its group. */
  const pointsOf = (stroke: Element) =>
    stroke
      .querySelector('polyline:last-of-type')!
      .getAttribute('points')!
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number))

  it('moves a stroke dragged under Select, and Ctrl+Z puts it back', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, pointerId: 1 })
    for (const x of [120, 140, 160]) fireEvent.pointerMove(surface, { clientX: x, clientY: 100, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 160, clientY: 100, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const stroke = () => container.querySelector('[data-testid="stroke-0"]')!
    const before = pointsOf(stroke())
    const band = stroke().querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 130, clientY: 100, pointerId: 2 })
    fireEvent.pointerMove(band, { clientX: 190, clientY: 100, pointerId: 2, buttons: 1 })
    fireEvent.pointerUp(band, { clientX: 190, clientY: 100, pointerId: 2 })

    const after = pointsOf(stroke())
    const dx = after[0][0] - before[0][0]
    expect(dx).toBeGreaterThan(0)
    after.forEach(([x, y], i) => {
      expect(x - before[i][0]).toBeCloseTo(dx, 6)
      expect(y - before[i][1]).toBeCloseTo(0, 6)
    })

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(pointsOf(stroke())).toEqual(before)
  })

  it('has no object selectable outside the select tool', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })

    // Still on the freehand tool, never switched to Select: nothing hands the stroke an
    // `onSelect`, so there is no `[data-hit]` for a stray click to land on.
    expect(container.querySelector('[data-hit]')).toBeNull()
  })

  it('undoes the last object edit with Ctrl+Z', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })

    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeNull()
  })

  it('redoes with Ctrl+Shift+Z what Ctrl+Z just undid', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeNull()

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true, shiftKey: true })

    expect(container.querySelector('[data-testid="note-pin-0"]')).toBeTruthy()
  })

  it('deletes every drawing at once, and Ctrl+Z brings them all back', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    const surface = () => container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    fireEvent.pointerDown(surface(), { clientX: 0, clientY: 0, pointerId: 1 })
    for (const x of [20, 40, 60]) fireEvent.pointerMove(surface(), { clientX: x, clientY: x / 2, pointerId: 1 })
    fireEvent.pointerUp(surface(), { clientX: 60, clientY: 30, pointerId: 1 })
    // Placed last, so it is still selected and open in the editor when everything goes.
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    fireEvent.pointerDown(surface(), { clientX: 120, clientY: 120, pointerId: 2 })
    fireEvent.pointerUp(surface(), { clientX: 120, clientY: 120, pointerId: 2 })
    expect(screen.getByLabelText('Note text')).toBeDefined()
    const counts = () => [
      container.querySelectorAll('[data-testid^="note-pin-"]').length,
      container.querySelectorAll('[data-testid^="stroke-"]').length,
    ]
    expect(counts()).toEqual([1, 1])

    fireEvent.click(screen.getByRole('button', { name: 'Delete all drawings' }))
    expect(counts()).toEqual([0, 0])
    expect(screen.getByRole('button', { name: 'Delete all drawings' }).hasAttribute('disabled')).toBe(true)
    // The selection went with the note: the column no longer edits an object that is not there.
    expect(screen.queryByLabelText('Note text')).toBeNull()

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(counts()).toEqual([1, 1])
  })

  describe('on an imported route, as the first thing done to it', () => {
    /** Two real MDT exports of Murder Row: strokes, arrows and notes; then text objects and a note. */
    const exported = (name: string) => {
      const fixture = path.join(__dirname, '..', 'lib', 'mdt', '__fixtures__', name)
      return fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
    }
    const drawn = exported('real-export-strokes.txt')
    const texted = exported('real-export-text.txt')
    const runImported = drawn && texted ? it : it.skip

    const importOn = async (mdt: string) => {
      const { container } = await openEn(at('/d/murder-row/route'))
      await loaded()
      fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string here/), { target: { value: mdt } })
      fireEvent.click(screen.getByRole('button', { name: 'Import' }))
      sizeMap(container)
      return container
    }

    /** What each kind of object is on the map: how to find the first, what takes its press, where it lies. */
    const KINDS = [
      {
        what: 'a stroke',
        mdt: drawn,
        all: '[data-testid^="stroke-"]',
        handle: (object: Element) => object.querySelector('[data-hit]')!,
        left: (object: Element) => pointsOf(object)[0][0],
        // The brush of the toolbar is not up under Select, so a swatch is the editor's.
        editor: () => screen.queryByTestId('colour-ff365c'),
      },
      {
        what: 'a note',
        mdt: drawn,
        all: '[data-testid^="note-pin-"]',
        handle: (object: Element) => object,
        left: (object: Element) => pinAt(object).x,
        editor: () => screen.queryByLabelText('Note text'),
      },
      {
        what: 'a text',
        mdt: texted,
        all: '[data-testid^="map-text-"]',
        handle: (object: Element) => object,
        left: (object: Element) => parseFloat((object as HTMLElement).style.left),
        editor: () => screen.queryByLabelText('Text'),
      },
    ]

    runImported.each(KINDS)('selects $what, and writes nothing', async ({ mdt, all, handle, editor }) => {
      const container = await importOn(mdt)
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
      expect(editor()).toBeNull()

      // Every change to the document saves the route, an adoption that shows nothing included.
      const save = vi.spyOn(Storage.prototype, 'setItem')
      try {
        const press = { clientX: 130, clientY: 100, pointerId: 1 }
        fireEvent.pointerDown(handle(container.querySelector(all)!), press)
        fireEvent.pointerUp(handle(container.querySelector(all)!), press)
        fireEvent.click(handle(container.querySelector(all)!))
        expect((container.querySelector(all) as HTMLElement).dataset.selected).toBe('true')
        expect(editor()).not.toBeNull()
        expect(save).not.toHaveBeenCalled()
      } finally {
        save.mockRestore()
      }
    })

    runImported.each(KINDS)('moves $what, and Ctrl+Z puts it back', async ({ mdt, all, handle, left }) => {
      const container = await importOn(mdt)
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
      const before = left(container.querySelector(all)!)

      const object = () => handle(container.querySelector(all)!)
      fireEvent.pointerDown(object(), { clientX: 130, clientY: 100, pointerId: 1 })
      fireEvent.pointerMove(object(), { clientX: 190, clientY: 100, pointerId: 1, buttons: 1 })
      fireEvent.pointerUp(object(), { clientX: 190, clientY: 100, pointerId: 1 })
      expect(left(container.querySelector(all)!)).toBeGreaterThan(before)

      fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
      expect(left(container.querySelector(all)!)).toBe(before)
    })

    runImported.each(KINDS)('erases $what alone', async ({ mdt, all, handle }) => {
      const container = await importOn(mdt)
      const objects = () => container.querySelectorAll('[data-testid^="stroke-"], [data-testid^="note-pin-"], [data-testid^="map-text-"]').length
      const [before, ofKind] = [objects(), container.querySelectorAll(all).length]

      fireEvent.click(screen.getByRole('button', { name: 'Erase' }))
      fireEvent.click(handle(container.querySelector(all)!))

      expect(container.querySelectorAll(all)).toHaveLength(ofKind - 1)
      expect(objects()).toBe(before - 1)
    })

    runImported('recolours a stroke from its editor', async () => {
      const container = await importOn(drawn)
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
      fireEvent.click(container.querySelector('[data-testid="stroke-0"] [data-hit]')!)
      fireEvent.click(screen.getByTestId('colour-38bdf8'))
      expect(container.querySelector('[data-testid="stroke-0"] polyline:last-of-type')!.getAttribute('stroke')).toBe('#38bdf8')
      // The editor stays on the stroke the edit has just put into the document.
      expect((container.querySelector('[data-testid="stroke-0"]') as HTMLElement).dataset.selected).toBe('true')
    })

    /** A peer's document opened as a room on `drawn`, and this page in it as a guest. */
    const joinPeer = async (room: string) => {
      const peer = renderHook(() => useRouteDoc('murder-row', getLookup('murder-row')!.dungeon.mdtIndex))
      act(() => void peer.result.current.actions.importRoute(drawn))
      act(() => peer.result.current.joinRoom(room, 'host'))
      const { container } = await openEn(at(`/d/murder-row/route?room=${room}`))
      fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`join room ${room}`, 'i') }))
      const pins = () => container.querySelectorAll('[data-testid^="note-pin-"]')
      await waitFor(() => expect(pins().length).toBeGreaterThan(0))
      return { peer, pins }
    }

    runImported('keeps the selection when a peer’s first edit puts the drawings into the document', async () => {
      const { peer, pins } = await joinPeer('IMPSEL')
      const before = pins().length
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
      fireEvent.click(pins()[0])
      const text = (screen.getByLabelText('Note text') as HTMLTextAreaElement).value
      expect(text).not.toBe('')

      act(() => void peer.result.current.actions.addObject({ kind: 'note', at: { x: 5, y: 5 }, sublevel: 1, text: 'theirs' }))
      await waitFor(() => expect(pins()).toHaveLength(before + 1))

      expect((pins()[0] as HTMLElement).dataset.selected).toBe('true')
      expect((screen.getByLabelText('Note text') as HTMLTextAreaElement).value).toBe(text)
      peer.unmount()
    })

    runImported('drops the selection when a peer imports a route, the same string included', async () => {
      const { peer, pins } = await joinPeer('IMPOUT')
      const before = pins().length
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
      fireEvent.click(pins()[0])
      expect(screen.getByLabelText('Note text')).toBeDefined()

      act(() => void peer.result.current.actions.importRoute(drawn))
      await waitFor(() => expect(screen.queryByLabelText('Note text')).toBeNull())

      expect([...pins()].filter((pin) => (pin as HTMLElement).dataset.selected)).toEqual([])
      // Nothing is selected, so Delete takes nothing off the new route.
      fireEvent.keyDown(document, { key: 'Delete' })
      expect(pins()).toHaveLength(before)
      peer.unmount()
    })
  })
})

describe('Raid markers', () => {
  /** RoutePanel's forces row, as `The mob panel` reads it above: a pull change shows up in it. */
  const forcesRow = (container: HTMLElement) =>
    container.querySelector('[data-standing]')!.parentElement!.previousElementSibling as HTMLElement
  const blipsOf = (container: HTMLElement) => container.querySelectorAll('[data-clone]')
  /** Every marker the map draws, in the layer above its blips: the palette's glyphs are not among them. */
  const markersOn = (container: HTMLElement) => container.querySelectorAll('[data-marker-clone]')
  /** The marker drawn for one blip, as MDT numbers it, or `null` when it carries none. */
  const markerOf = (container: HTMLElement, blip: Element) =>
    container.querySelector(`[data-marker-clone="${blip.getAttribute('data-clone')}"]`)?.getAttribute('data-marker') ??
    null

  const openWithTool = async () => {
    const view = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Raid marker' }))
    return view
  }

  it('puts the skull on the tapped mob alone, and changes no pull', async () => {
    const { container } = await openWithTool()
    const before = forcesRow(container).textContent
    fireEvent.click(blipsOf(container)[0])
    expect(markerOf(container, blipsOf(container)[0])).toBe('8')
    // One clone, not its pack: MDT stores a marker per clone.
    expect(markersOn(container)).toHaveLength(1)
    expect(forcesRow(container).textContent).toBe(before)
  })

  it('takes the marker off on a second tap', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(blipsOf(container)[0])
    expect(markersOn(container)).toHaveLength(0)
  })

  it('puts the marker picked in the palette', async () => {
    const { container } = await openWithTool()
    fireEvent.click(screen.getByRole('button', { name: 'Star' }))
    fireEvent.click(blipsOf(container)[0])
    expect(markerOf(container, blipsOf(container)[0])).toBe('1')
  })

  it('swaps one marker for another on a mob that already carries one', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(screen.getByRole('button', { name: 'Moon' }))
    fireEvent.click(blipsOf(container)[0])
    expect(markerOf(container, blipsOf(container)[0])).toBe('5')
    expect(markersOn(container)).toHaveLength(1)
  })

  it('takes off whatever marker is there under None', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    // The moon before None: if picking None did nothing, the moon would still be chosen and the
    // next tap would swap the skull for it. With the skull still chosen, a second tap would take
    // the skull off by itself, and prove nothing about None.
    fireEvent.click(screen.getByRole('button', { name: 'Moon' }))
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    fireEvent.click(blipsOf(container)[0])
    expect(markerOf(container, blipsOf(container)[0])).not.toBe('5')
    expect(markerOf(container, blipsOf(container)[0])).toBeNull()
  })

  it('clears every marker, and Ctrl+Z brings them back', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(blipsOf(container)[1])
    fireEvent.click(screen.getByRole('button', { name: 'Clear all markers' }))
    expect(markersOn(container)).toHaveLength(0)
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(markersOn(container)).toHaveLength(2)
  })

  it('still holds a mob’s card on a right-click while the tool is up', async () => {
    const { container } = await openWithTool()
    fireEvent.contextMenu(blipsOf(container)[0])
    expect(screen.getByRole('button', { name: 'Stop holding this mob' })).toBeDefined()
    expect(markersOn(container)).toHaveLength(0)
  })

  it('adds packs to the pull again once the tool is dropped', async () => {
    const { container } = await openWithTool()
    fireEvent.keyDown(document, { key: 'Escape' })
    const before = forcesRow(container).textContent
    fireEvent.click(blipsOf(container)[0])
    expect(forcesRow(container).textContent).not.toBe(before)
    expect(markersOn(container)).toHaveLength(0)
  })

  it('shows no marker in the codex tab', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    expect(markersOn(container)).toHaveLength(0)
  })
})

describe('Publishing the stroke in progress', () => {
  it('shows a preview while dragging, and drops it once released', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    expect(container.querySelector('[data-testid="preview-stroke"]')).toBeTruthy()

    fireEvent.pointerUp(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    expect(container.querySelector('[data-testid="preview-stroke"]')).toBeNull()
  })

  it('publishes nothing while nobody could be listening, and something once a session is open', async () => {
    const spy = vi.spyOn(Awareness.prototype, 'setLocalStateField')
    const { container } = await openEn(at(`/d/${SLUG}/route`))

    fireEvent.click(await screen.findByRole('button', { name: 'Arrow' }))
    let surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    expect(spy.mock.calls.some(([field]) => field === 'drawing')).toBe(false)

    // Drop the tool, open a session, and repeat the same drag: it now has somewhere to publish.
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByText('Open a session with this route'))

    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))
    surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 2 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 2 })
    expect(spy.mock.calls.some(([field]) => field === 'drawing')).toBe(true)
  })

  it('is withdrawn from a peer when Escape drops the tool mid-drag', async () => {
    // The host half of a real room: `joinRoom` reaches other tabs of the same origin over a
    // genuine `BroadcastChannel`, the same mechanism `useRouteDoc.test.tsx`'s own two-peer tests
    // rely on — no relay and no second browser are needed to prove a peer sees the withdrawal.
    const peer = renderHook(() => useRouteDoc(SLUG, lookup.dungeon.mdtIndex))
    act(() => peer.result.current.joinRoom('ESCPMD', 'host'))

    const { container } = await openEn(at(`/d/${SLUG}/route?room=ESCPMD`))
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: /join room escpmd/i }))
    expect(screen.getByText('Leave')).toBeDefined()

    // jsdom lays everything out at zero: without a real container size, `toMapPoint` would
    // divide by it and every reported point would come out `NaN` — which a peer correctly
    // treats as no point at all (`readPoints` rejects a coordinate that is not a number), never
    // seeing a gesture that, on the host's own screen, looks perfectly real. Same stub the
    // map's own "reports a move in map coordinates" test uses.
    const mapSurface = container.querySelector('.map-surface')!
    Object.defineProperty(mapSurface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(mapSurface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))

    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))
    const surface = screen.getByTestId('draw-surface')
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })

    await waitFor(() =>
      expect(peer.result.current.collab.peers.some((p) => !p.isSelf && p.drawing?.length)).toBe(true),
    )

    // Escape, not a release: the drag is abandoned mid-gesture, the one path `DrawSurface`
    // itself never gets a chance to clean up after.
    fireEvent.keyDown(document, { key: 'Escape' })

    await waitFor(() =>
      expect(peer.result.current.collab.peers.every((p) => !p.drawing?.length)).toBe(true),
    )

    peer.unmount()
  })
})

describe('A tool-change effect that must not fire on a session status flip', () => {
  it('keeps the current selection when a session opens mid-edit', async () => {
    // `publishDrawing` (the tool-clear effect's other dependency, before this fix) swaps from
    // `undefined` to `setDrawing` the moment a session opens — an identity change that has
    // nothing to do with which tool is active, and must not be read as one.
    const { container } = await openEn(at(`/d/${SLUG}/route`))

    fireEvent.click(await screen.findByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 40, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 0, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(container.querySelector('[data-hit]')!)
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('data-selected')).toBe(
      'true',
    )

    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByText('Open a session with this route'))

    // The tool never changed, so the selection — and the halo it draws — must survive.
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('data-selected')).toBe(
      'true',
    )
  })
})

describe('Remounting per dungeon', () => {
  it('starts a separate document for each dungeon', async () => {
    // The `key={slug}` on DungeonView is what guarantees this: mob indices mean different
    // things from one dungeon to the next, so no state may survive the switch.
    const other = lookup.dungeon.slug === 'altar-of-fangs' ? 'kings-rest' : 'altar-of-fangs'
    const { container: first } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(first.querySelector('h1')!.textContent).toBe(dungeonName(SLUG, 'en'))

    cleanup()
    const { container: second } = await openEn(at(`/d/${other}/codex`))
    await loaded()
    expect(second.querySelector('h1')!.textContent).toBe(dungeonName(other, 'en'))
  })
})

describe('Arriving with a route link', () => {
  /**
   * A real MDT string for this dungeon, built by the repository's own codec from real packs —
   * three pulls, so it is distinguishable from the single empty pull a fresh document has.
   */
  const payload = () => {
    const packs = [...lookup.packs.values()].slice(0, 3)
    return encodeMdtString(
      routeToLua({
        ...emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Shared route'),
        pulls: packs.map((pack, i) => ({ color: nextColor(i), clones: pack.members })),
      }),
    )
  }

  const withRoute = (path: string, route = payload()) =>
    at(`${path}${path.includes('?') ? '&' : '?'}route=${encodeURIComponent(route)}`)

  it('offers the route rather than loading it', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route`))
    await loaded()
    expect(container.textContent).toContain('This link carries a route')
  })

  it('loads nothing until the offer is accepted', async () => {
    await openEn(withRoute(`/d/${SLUG}/route`))
    // A fresh document has exactly one pull; the payload carries three.
    expect(await screen.findByText('PULLS · 1')).toBeDefined()
  })

  it('redirects the codex address to the route one, keeping the route', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/codex`))
    // The offer first: it is where the redirect ends, once the page has loaded.
    expect(await screen.findByRole('button', { name: 'Load this route' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()
    expect(container.textContent).toContain('This link carries a route')
  })

  it('loads the route when the offer is accepted', async () => {
    await openEn(withRoute(`/d/${SLUG}/route`))
    fireEvent.click(await screen.findByRole('button', { name: 'Load this route' }))
    expect(screen.getByText('PULLS · 3')).toBeDefined()
  })

  it('drops the offer once it has been taken, so a re-render cannot re-apply it', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route`))
    fireEvent.click(await screen.findByRole('button', { name: 'Load this route' }))
    expect(container.textContent).not.toContain('This link carries a route')
  })

  it('drops the offer when it is declined, and loads nothing', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route`))
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(container.textContent).not.toContain('This link carries a route')
    expect(screen.getByText('PULLS · 1')).toBeDefined()
  })

  it('offers the route on the briefing’s address, with no redirect to the map', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    expect(await screen.findByRole('button', { name: 'Load this route' })).toBeDefined()
    expect(container.querySelector('[data-testid="route-briefing"]')).not.toBeNull()
    expect(container.querySelector('.map-surface')).toBeNull()
  })

  it('stays on the briefing once the offer is accepted, and shows the route it carried', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    const accept = await screen.findByRole('button', { name: 'Load this route' })

    const scrolled: Element[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this as Element)
    }
    try {
      fireEvent.click(accept)
      expect(screen.getByText('PULLS · 3')).toBeDefined()
      expect(container.querySelectorAll('[data-pull-block]')).toHaveLength(3)
      expect(screen.getByRole('heading', { level: 2, name: 'Shared route' })).toBeDefined()
      expect(container.querySelector('.map-surface')).toBeNull()
      // The parameter went with the import: nothing is offered a second time.
      expect(container.textContent).not.toContain('This link carries a route')
    } finally {
      Element.prototype.scrollIntoView = original
    }
    // The route it carried is another one than the page showed until then: it is read from its
    // top, whichever of its pulls is current.
    expect(scrolled.filter((element) => element.matches('[data-pull-block]'))).toEqual([])
  })

  it('brings the briefing to the front on a phone once the offer is accepted', async () => {
    layOutAt(375)
    await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    const group = await viewSwitch()
    // The offer is read in the route panel, which is what a phone opens on.
    expect(pressed(group, 'Route')).toBe('true')
    fireEvent.click(await screen.findByRole('button', { name: 'Load this route' }))
    expect(pressed(group, 'Briefing')).toBe('true')
  })

  it('shows the briefing of the route that is open when the offer is declined', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.getByText('PULLS · 1')).toBeDefined()
    expect(screen.getByText(/This route holds no mob yet/)).toBeDefined()
    expect(container.querySelector('[data-pull-block]')).toBeNull()
  })

  it('shows only the room invitation when the link carries both', async () => {
    // Two cards at once is a choice nobody asked for, and joining is what the link is for.
    const { container } = await openEn(withRoute(`/d/${SLUG}/route?room=ABC123`))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(container.textContent).not.toContain('This link carries a route')
    expect(container.textContent).toContain('ABC123')
  })

  it('offers a route meant for another dungeon in the import list, naming it', async () => {
    // Outside a session another dungeon's route is picked from the import list and written into
    // its own dungeon's list; the refusal is a session's (`RoutePanel.test.tsx`).
    const other = [...getLookup('murder-row')!.packs.values()].slice(0, 2)
    const foreign = encodeMdtString(
      routeToLua({
        ...emptyRoute('murder-row', getLookup('murder-row')!.dungeon.mdtIndex, 'Elsewhere'),
        pulls: other.map((pack, i) => ({ color: nextColor(i), clones: pack.members })),
      }),
    )
    await openEn(withRoute(`/d/${SLUG}/route`, foreign))
    expect(await screen.findByRole('dialog', { name: 'Import a route' })).toBeDefined()
    expect(screen.getByRole('heading', { level: 3, name: 'Murder Row' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Load this route' })).toBeNull()
    expect(screen.getByText('PULLS · 1')).toBeDefined()
  })
})

/** The view switch, once the page has loaded. Absent while every panel docks. */
const viewSwitch = () => screen.findByRole('group', { name: 'Show' })
const pressed = (group: HTMLElement, name: string) =>
  within(group).getByRole('button', { name }).getAttribute('aria-pressed')
const labelsOf = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent)

describe('On a phone', () => {
  beforeEach(() => layOutAt(375))

  it('opens the codex in front of the map', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Map', 'Codex'])
    expect(pressed(group, 'Codex')).toBe('true')
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })

  it('puts the map in front when it is chosen, keeping the codex mounted behind it', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    expect(pressed(group, 'Map')).toBe('true')
    // Out of the accessibility tree, but still mounted: its scroll and its state survive.
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()
    expect(container.querySelector('aside')!.hidden).toBe(true)
    expect(container.querySelectorAll('aside article').length).toBeGreaterThan(0)
  })

  it('brings the codex back at the entry of a mob clicked on the map', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    // A mob in a pack, since the codex opens the pack a clicked mob belongs to.
    const entryOf = (blip: Element) => {
      const [enemyIdx, cloneIdx] = blip.getAttribute('data-clone')!.split(':').map(Number)
      return lookup.cloneByKey.get(cloneKey(enemyIdx, cloneIdx))!
    }
    const blip = [...container.querySelectorAll('[data-clone]')].find((b) => entryOf(b).clone.g != null)!
    const { enemy, clone } = entryOf(blip)
    fireEvent.click(blip)

    expect(pressed(group, 'Codex')).toBe('true')
    expect(container.querySelector('aside')!.hidden).toBe(false)
    // The pack's heading is what a click changes: the mob's entry is on the page before it.
    expect(screen.getByRole('heading', { name: `Pack ${clone.g}` })).toBeDefined()
    expect(container.querySelector(`aside [data-npc="${enemy.id}"]`)).not.toBeNull()
  })

  it('offers the mob column, the map and the route panel, with the route panel in front', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Mob & tools', 'Map', 'Route'])
    expect(pressed(group, 'Route')).toBe('true')
    expect(screen.getByTestId('mob-panel').hidden).toBe(true)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(false)
  })

  it('swaps the route panel for the mob column when that is chosen', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    fireEvent.click(within(await viewSwitch()).getByRole('button', { name: 'Mob & tools' }))
    expect(screen.getByTestId('mob-panel').hidden).toBe(false)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(true)
  })

  it('keeps a half-typed import across a trip to the map and back', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string here/), { target: { value: '!half' } })

    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
    fireEvent.click(within(group).getByRole('button', { name: 'Route' }))

    expect((screen.getByPlaceholderText(/Paste an MDT string here/) as HTMLTextAreaElement).value).toBe('!half')
  })
})

describe('At 1024 px', () => {
  beforeEach(() => layOutAt(1024))

  it('docks the codex beside the map, with no switch', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })

  it('docks the route panel and folds only the mob column, the map in front', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Mob & tools', 'Map'])
    // The route panel is "in front" by default, but docked beside the map: what is in front is the map.
    expect(pressed(group, 'Map')).toBe('true')
    expect(screen.getByTestId('mob-panel').hidden).toBe(true)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(false)
  })
})

describe('At 1280 px', () => {
  it('docks both panels, with no switch', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()
    expect([...container.querySelectorAll('aside')].map((a) => a.hidden)).toEqual([false, false])
  })
})

describe('A window that changes width', () => {
  it('docks the codex as it widens past 1024 px, and folds it back as it narrows', async () => {
    layOutAt(375)
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    fireEvent.click(within(await viewSwitch()).getByRole('button', { name: 'Map' }))
    expect(container.querySelector('aside')!.hidden).toBe(true)

    await act(async () => layOutAt(1024))
    expect(container.querySelector('aside')!.hidden).toBe(false)
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()

    await act(async () => layOutAt(375))
    // The reader's choice outlives the trip: the map is still what they asked to have in front.
    expect(container.querySelector('aside')!.hidden).toBe(true)
  })
})

/** A button that navigates without remounting the page, the way a pasted link changes only the hash. */
function FollowLink({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button onClick={() => navigate(to)}>follow link</button>
}

/** The page at `start`, beside a button that follows `to`. */
const withLink = (start: string, to: string) => (
  <MemoryRouter initialEntries={[start]}>
    <SearchProvider>
      <Routes>
        <Route path="/d/:slug/codex" element={<><FollowLink to={to} />{page('codex')}</>} />
        <Route path="/d/:slug/codex/mob/:npcId" element={<><FollowLink to={to} />{page('codex')}</>} />
        <Route path="/d/:slug/route" element={<><FollowLink to={to} />{page('route')}</>} />
      </Routes>
    </SearchProvider>
  </MemoryRouter>
)

describe('On a phone, what comes to the front on its own', () => {
  beforeEach(() => layOutAt(375))

  // The same pull of the same dungeon `Focusing the map from the URL` uses.
  const FOCUS_AT = '/d/the-blinding-vale/codex/mob/254850'

  it('opens on the map when the address asks for a place on it', async () => {
    await openEn(at(`${FOCUS_AT}?focus=44`))
    expect(pressed(await viewSwitch(), 'Map')).toBe('true')
  })

  it('brings the map to the front when a link asks for a place on it', async () => {
    await openEn(withLink(FOCUS_AT, `${FOCUS_AT}?focus=44`))
    const group = await viewSwitch()
    expect(pressed(group, 'Codex')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'follow link' }))
    expect(pressed(group, 'Map')).toBe('true')
  })

  it('opens the route panel for an invitation, even with a place asked of the map', async () => {
    await openEn(at(`/d/${SLUG}/route?room=ABC123&focus=1`))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(pressed(await viewSwitch(), 'Route')).toBe('true')
  })

  it('brings the route panel back for an invitation followed while the map is in front', async () => {
    await openEn(withLink(`/d/${SLUG}/route`, `/d/${SLUG}/route?room=PASTED`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    fireEvent.click(screen.getByRole('button', { name: 'follow link' }))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(pressed(group, 'Route')).toBe('true')
  })

  it('lets the reader go to the map once in the session a link opened', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route?room=ABC123`))
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), {
      target: { value: 'Rwl' },
    })
    fireEvent.click(screen.getByRole('button', { name: /join room abc123/i }))

    // `?room=` stays in the address for the whole session; only a new value may pull the panel forward.
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
    expect(pressed(group, 'Map')).toBe('true')
    expect(container.querySelectorAll('aside')[1].hidden).toBe(true)
  })

  it('brings the route panel forward when the Route tab is followed from the map', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    fireEvent.click(screen.getByRole('link', { name: 'Route' }))
    expect(pressed(await viewSwitch(), 'Route')).toBe('true')
  })

  it('brings the codex forward when the Codex tab is followed from the map', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    expect(pressed(await viewSwitch(), 'Codex')).toBe('true')
  })
})

describe('On the route page, what brings the mob column forward', () => {
  const firstBlip = (container: HTMLElement) => container.querySelector('[data-clone]')!
  const enemyOfBlip = (blip: Element) => {
    const [enemyIdx, cloneIdx] = blip.getAttribute('data-clone')!.split(':').map(Number)
    return lookup.cloneByKey.get(cloneKey(enemyIdx, cloneIdx))!.enemy
  }

  describe('on a phone', () => {
    beforeEach(() => layOutAt(375))

    it('shows the card of a mob frozen by a right-click on the map', async () => {
      const { container } = await openEn(at(`/d/${SLUG}/route`))
      const group = await viewSwitch()
      fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
      const blip = firstBlip(container)

      fireEvent.contextMenu(blip)

      expect(pressed(group, 'Mob & tools')).toBe('true')
      const panel = screen.getByTestId('mob-panel')
      expect(panel.hidden).toBe(false)
      expect(panel.textContent).toContain(enemyOfBlip(blip).name)
    })

    it('shows the editor of a note placed on the map', async () => {
      const { container } = await openEn(at(`/d/${SLUG}/route`))
      const group = await viewSwitch()
      // The toolbar lives in the left column, which has to be in front to be reached.
      fireEvent.click(within(group).getByRole('button', { name: 'Mob & tools' }))
      fireEvent.click(screen.getByRole('button', { name: 'Note' }))
      fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

      const surface = container.querySelector('[data-testid="draw-surface"]')!
      fireEvent.pointerDown(surface, { clientX: 40, clientY: 60 })
      fireEvent.pointerUp(surface, { clientX: 40, clientY: 60 })

      expect(pressed(group, 'Mob & tools')).toBe('true')
      expect(screen.getByTestId('mob-panel').hidden).toBe(false)
      expect(screen.getByLabelText('Note text')).toBeDefined()
    })
  })

  describe('at 1024 px, where the route panel stays docked', () => {
    beforeEach(() => layOutAt(1024))

    it('shows the card of a mob frozen by a right-click on the map', async () => {
      const { container } = await openEn(at(`/d/${SLUG}/route`))
      const group = await viewSwitch()
      expect(pressed(group, 'Map')).toBe('true')

      fireEvent.contextMenu(firstBlip(container))

      expect(pressed(group, 'Mob & tools')).toBe('true')
      expect(screen.getByTestId('mob-panel').hidden).toBe(false)
    })
  })
})

/** The dungeon’s packs: those the pulls below are filled with. */
const packs = [...lookup.packs.values()]
/** The pull rows of the route panel. */
const rows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-pull-row]')]
const row = (container: HTMLElement, i: number) => rows(container)[i]
const clickPack = (container: HTMLElement, i: number) => {
  const { enemyIdx, cloneIdx } = packs[i].members[0]
  fireEvent.click(container.querySelector(`[data-clone="${cloneKey(enemyIdx, cloneIdx)}"]`)!)
}

/**
 * A peer hosting `room`, whose route holds `count` pulls, one pack in each: pull `i` holds pack `i`.
 * A real one, over the in-process channel, as in 'is withdrawn from a peer when Escape drops the tool
 * mid-drag' above.
 */
function hostPeer(room: string, count: number) {
  const peer = renderHook(() => useRouteDoc(SLUG, lookup.dungeon.mdtIndex))
  act(() => {
    const { actions } = peer.result.current
    for (let i = 1; i < count; i++) actions.addPull()
  })
  act(() => {
    for (let i = 0; i < count; i++) peer.result.current.actions.toggleClones(i, packs[i].members)
  })
  act(() => peer.result.current.joinRoom(room, 'host'))
  const edit = (run: (actions: RouteActions) => void) => act(() => run(peer.result.current.actions))
  /** Where the pull holding pack `i` is now, in the document as the peer reads it. */
  const placeOf = (i: number) => {
    const [{ enemyIdx, cloneIdx }] = packs[i].members
    return peer.result.current.route.pulls.findIndex((pull) =>
      pull.clones.some((ref) => ref.enemyIdx === enemyIdx && ref.cloneIdx === cloneIdx),
    )
  }
  return { peer, edit, placeOf }
}

/** The page as a guest of that peer, caught up with its route. */
async function joinPeer(room: string, count: number) {
  const host = hostPeer(room, count)
  const { container } = await openEn(at(`/d/${SLUG}/route?room=${room}`))
  fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
  fireEvent.click(screen.getByRole('button', { name: `Join room ${room}` }))
  await waitFor(() => expect(rows(container)).toHaveLength(count))
  return { container, ...host }
}

describe('Selecting several pulls', () => {
  const EMPTY = 'empty — click a pack on the map'
  const indices = (container: HTMLElement, selector: string) =>
    [...container.querySelectorAll(selector)].map((r) => Number(r.getAttribute('data-pull-row')))
  /** The selected rows, in the list's order. */
  const selected = (container: HTMLElement) => indices(container, '[data-pull-row][data-selected]')
  const current = (container: HTMLElement) => indices(container, '[data-pull-row][aria-current]')

  /** The route page with three empty pulls, the last one current, as `+ Pull` leaves it. */
  async function openThreePulls() {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByText('+ Pull'))
    fireEvent.click(screen.getByText('+ Pull'))
    expect(rows(container)).toHaveLength(3)
    expect(selected(container)).toEqual([2])
    return container
  }

  it('feeds the pull selected, once a peer has added one above it', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWADD', 3)
    fireEvent.click(row(container, 1))
    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(4))
    expect(selected(container)).toEqual([2])

    clickPack(container, 4)
    await waitFor(() => expect(placeOf(4)).toBe(placeOf(1)))
    expect(placeOf(1)).toBe(2)
    peer.unmount()
  })

  it('keeps the last pull current for a guest whose own route was longer, when a peer adds one below', async () => {
    const { peer, edit, placeOf } = hostPeer('FLWLNG', 2)
    const { container } = await openEn(at(`/d/${SLUG}/route?room=FLWLNG`))
    const dialog = await screen.findByRole('dialog')
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText('+ Pull'))
    const own = rows(container).length
    expect(own).toBeGreaterThan(3)
    expect(selected(container)).toEqual([own - 1])

    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join room FLWLNG' }))
    await waitFor(() => expect(rows(container)).toHaveLength(2))
    expect(selected(container)).toEqual([1])

    edit((actions) => actions.addPull())
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(selected(container)).toEqual([1])
    clickPack(container, 4)
    await waitFor(() => expect(placeOf(4)).toBe(1))
    peer.unmount()
  })

  it('stays on its pulls when a peer moves one of them, or another across them', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWMOV', 5)
    fireEvent.click(row(container, 3))
    fireEvent.click(row(container, 1), { ctrlKey: true })

    edit((actions) => actions.movePull(0, 4))
    await waitFor(() => expect(selected(container)).toEqual([0, 2]))
    expect(current(container)).toEqual([0])

    edit((actions) => actions.movePull(0, 3))
    await waitFor(() => expect(selected(container)).toEqual([1, 3]))
    expect([placeOf(3), placeOf(1)]).toEqual([1, 3])
    expect(current(container)).toEqual([3])
    peer.unmount()
  })

  it('drops for good a pull a peer deletes, whatever the peer adds next', async () => {
    const { container, peer, edit } = await joinPeer('FLWDEL', 4)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 3), { ctrlKey: true })

    edit((actions) => actions.removePull(3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    edit((actions) => actions.addPull())
    await waitFor(() => expect(rows(container)).toHaveLength(4))
    expect(selected(container)).toEqual([1])
    expect(current(container)).toEqual([1])
    peer.unmount()
  })

  it('makes the pull above current when a peer merges away the only one selected', async () => {
    const { container, peer, edit } = await joinPeer('FLWMRG', 4)
    fireEvent.click(row(container, 2))
    edit((actions) => actions.mergePull(2, 3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(selected(container)).toEqual([1])
    peer.unmount()
  })

  it('follows from where the reader’s own edit left it', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWOWN', 4)
    fireEvent.click(within(row(container, 0)).getByTitle('Move down'))
    expect(selected(container)).toEqual([1])
    await waitFor(() => expect(placeOf(0)).toBe(1))

    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(selected(container)).toEqual([2]))
    expect(placeOf(0)).toBe(2)
    peer.unmount()
  })

  it('finds its pulls again after a pause during which a peer reordered the route', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route?room=FLWPSE`))
    const dialog = await screen.findByRole('dialog')
    const setVisibility = (value: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    // Fake timers once the page is up and before either session opens, as in 'does not cry outage when
    // the session paused itself' above. The channel between the two delivers at once, so nothing waits.
    vi.useFakeTimers()
    try {
      const { peer, edit, placeOf } = hostPeer('FLWPSE', 4)
      fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
      fireEvent.click(screen.getByRole('button', { name: 'Join room FLWPSE' }))
      expect(rows(container)).toHaveLength(4)
      fireEvent.click(row(container, 2))

      setVisibility('hidden')
      act(() => void vi.advanceTimersByTime(5 * 60_000))
      expect(screen.getByText('paused — nobody was here')).toBeDefined()
      edit((actions) => actions.movePull(2, -2))
      expect(placeOf(2)).toBe(0)
      expect(selected(container)).toEqual([2])

      fireEvent.click(screen.getByRole('button', { name: 'Return to the room' }))
      act(() => peer.result.current.resumeRoom())
      expect(selected(container)).toEqual([0])
      peer.unmount()
    } finally {
      setVisibility('visible')
      vi.useRealTimers()
    }
  })

  it('feeds a pack clicked on the map to the pull selected last', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 2])
    expect(current(container)).toEqual([0])
    clickPack(container, 0)
    expect(row(container, 0).textContent).not.toContain(EMPTY)
    expect(row(container, 2).textContent).toContain(EMPTY)

    // Taken off the selection, it no longer takes what the map is clicked for.
    fireEvent.click(row(container, 0), { ctrlKey: true })
    expect(current(container)).toEqual([2])
    const before = row(container, 0).textContent
    clickPack(container, 1)
    expect(row(container, 2).textContent).not.toContain(EMPTY)
    expect(row(container, 0).textContent).toBe(before)
  })

  it('selects one pull when its outline is clicked on the map', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    clickPack(container, 0)
    fireEvent.click(row(container, 1), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 1, 2])

    fireEvent.click(container.querySelector('[data-pull="0"]')!)
    expect(selected(container)).toEqual([0])
  })

  it('keeps the current pull alone on joining a session and on leaving it', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByText('Open a session with this route'))
    expect(selected(container)).toEqual([0])

    fireEvent.click(row(container, 1), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 1])
    fireEvent.click(screen.getByText('Leave'))
    expect(selected(container)).toEqual([1])
  })

  it('keeps the pull on screen current on leaving, when a peer has deleted a selected one', async () => {
    const container = await openThreePulls()
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByText('Open a session with this route'))
    // This page is the host: the route it leaves with is its own three pulls. The room's code is
    // what its header shows.
    const room = container.querySelector('header')!.textContent!.match(/([A-Z2-9]{6}) · \d+/)![1]
    const peer = renderHook(() => useRouteDoc(SLUG, lookup.dungeon.mdtIndex))
    act(() => peer.result.current.joinRoom(room, 'guest'))
    await waitFor(() => expect(peer.result.current.route.pulls).toHaveLength(3))

    fireEvent.click(row(container, 0))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 2])

    act(() => peer.result.current.actions.removePull(2))
    await waitFor(() => expect(rows(container)).toHaveLength(2))
    expect(selected(container)).toEqual([0])
    expect(current(container)).toEqual([0])

    fireEvent.click(screen.getByText('Leave'))
    expect(rows(container)).toHaveLength(2)
    expect(selected(container)).toEqual([0])
    expect(current(container)).toEqual([0])

    clickPack(container, 0)
    expect(row(container, 0).textContent).not.toContain(EMPTY)
    expect(row(container, 1).textContent).toContain(EMPTY)
    peer.unmount()
  })

  it('never shows a pull a peer has deleted as selected', async () => {
    const { container, peer, edit } = await joinPeer('SELDEL', 3)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    expect(selected(container)).toEqual([1, 2])

    edit((actions) => actions.removePull(2))
    await waitFor(() => expect(rows(container)).toHaveLength(2))
    expect(selected(container)).toEqual([1])
    expect(current(container)).toEqual([1])

    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(1))
    expect(current(container)).toEqual([0])
    peer.unmount()
  })

  // The opened route reaches the screen one render after the selection naming its last pull is set,
  // so for that render the page holds five pulls' worth of selection over one pull.
  it('makes the last pull of a longer route current and alone selected once it is opened', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText('+ Pull'))
    expect(rows(container)).toHaveLength(5)

    const openList = () => fireEvent.click(screen.getByRole('button', { name: 'Routes' }))
    openList()
    fireEvent.click(screen.getByRole('button', { name: '+ New route' }))
    expect(rows(container)).toHaveLength(1)

    openList()
    fireEvent.click(within(screen.getByTestId('route-list')).getAllByRole('button')[0])
    expect(rows(container)).toHaveLength(5)
    expect(selected(container)).toEqual([4])
    expect(current(container)).toEqual([4])
  })

  it('closes the menu of several when a peer moves a pull, though the number of rows stays', async () => {
    const { container, peer, edit } = await joinPeer('MENUMV', 3)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    fireEvent.click(within(row(container, 1)).getByRole('button', { name: 'Pull actions' }))
    expect(within(screen.getByTestId('pull-menu')).getByRole('button', { name: 'Merge' })).toBeDefined()

    edit((actions) => actions.movePull(0, 2))
    await waitFor(() => expect(screen.queryByTestId('pull-menu')).toBeNull())
    expect(rows(container)).toHaveLength(3)
    peer.unmount()
  })
})

describe('Dragging a pull while a peer edits the list', () => {
  const dropTarget = (container: HTMLElement) => container.querySelector('[data-drop-target]')
  const current = (container: HTMLElement) => row(container, 0).parentElement!.querySelector('[aria-current]')

  it('moves the pull picked up, when a peer adds one above it', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('DRGADD', 4)
    fireEvent.dragStart(row(container, 1))
    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(5))

    // Its own row is where it already is, so nothing is marked there.
    fireEvent.dragOver(row(container, 2))
    expect(dropTarget(container)).toBeNull()
    fireEvent.dragOver(row(container, 4))
    expect(dropTarget(container)).toBe(row(container, 4))
    fireEvent.drop(row(container, 4))

    await waitFor(() => expect(placeOf(1)).toBe(4))
    expect([0, 2, 3].map(placeOf)).toEqual([1, 2, 3])
    expect(current(container)).toBe(row(container, 4))
    expect(dropTarget(container)).toBeNull()
    peer.unmount()
  })

  it('moves the pull picked up, when a peer’s deletions leave fewer rows than its own number', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('DRGEND', 4)
    fireEvent.dragStart(row(container, 3))
    edit((actions) => actions.removePulls([0, 1]))
    await waitFor(() => expect(rows(container)).toHaveLength(2))

    fireEvent.dragOver(row(container, 0))
    fireEvent.drop(row(container, 0))
    await waitFor(() => expect(placeOf(3)).toBe(0))
    expect(placeOf(2)).toBe(1)
    expect(dropTarget(container)).toBeNull()
    peer.unmount()
  })

  // A browser fires `dragend` on the element the drag started from, even once it has left the page. The list
  // has fewer rows here than the number that one had, so it has.
  it('forgets a drag abandoned outside the list, when a peer has shortened it meanwhile', async () => {
    const { container, peer, edit } = await joinPeer('DRGOUT', 4)
    const held = row(container, 3)
    fireEvent.dragStart(held)
    edit((actions) => actions.removePulls([0, 1]))
    await waitFor(() => expect(rows(container)).toHaveLength(2))

    fireEvent.dragEnd(held)
    // With no drag going on, a row lets the event through.
    expect(fireEvent.dragOver(row(container, 0))).toBe(true)
    peer.unmount()
  })

  it('moves nothing when a peer deletes the pull picked up', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('DRGDEL', 4)
    fireEvent.click(row(container, 0))
    fireEvent.dragStart(row(container, 1))
    fireEvent.dragOver(row(container, 2))
    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(dropTarget(container)).toBeNull()

    // A row with nothing to take lets the event through, which is how a browser knows to refuse the drop.
    expect(fireEvent.dragOver(row(container, 2))).toBe(true)
    fireEvent.drop(row(container, 2))
    expect([0, 2, 3].map(placeOf)).toEqual([0, 1, 2])
    expect(current(container)).toBe(row(container, 0))
    peer.unmount()
  })

  // As in Firefox, which fires no `dragend` for a row that has left the page.
  it('marks no row of a drag whose end was never heard, once another pull is picked up', async () => {
    const { container, peer, edit } = await joinPeer('DRGNXT', 4)
    fireEvent.dragStart(row(container, 1))
    fireEvent.dragOver(row(container, 2))
    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(3))

    fireEvent.dragStart(row(container, 0))
    expect(dropTarget(container)).toBeNull()
    peer.unmount()
  })
})

describe('Merging by dragging a pull’s number on the map', () => {
  const mouse = { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1 }
  const surfaceOf = (container: HTMLElement) => container.querySelector<HTMLElement>('.map-surface')!
  /** The map laid out at its own size, so a pixel on screen is a pixel of the map. */
  const layOutMap = (container: HTMLElement) => {
    Object.defineProperty(surfaceOf(container), 'clientWidth', { configurable: true, value: 1920 })
    Object.defineProperty(surfaceOf(container), 'clientHeight', { configurable: true, value: 1280 })
    fireEvent.click(screen.getByTitle('Fit'))
  }
  /** Where pull `i`'s number is drawn. */
  const numberOf = (container: HTMLElement, i: number) => {
    const disc = container.querySelector(`[data-map-canvas] [data-pull-number="${i}"] circle`)!
    return { clientX: Number(disc.getAttribute('cx')), clientY: Number(disc.getAttribute('cy')) }
  }
  const catchNumber = (container: HTMLElement, i: number) =>
    fireEvent.pointerDown(container.querySelector('[data-map-canvas]')!, { ...mouse, ...numberOf(container, i) })
  /** Carries the number onto pull `i`'s, and says where that is: a peer may delete the pull before the release. */
  const carryTo = (container: HTMLElement, i: number) => {
    const spot = numberOf(container, i)
    fireEvent.pointerMove(surfaceOf(container), { ...mouse, ...spot })
    return spot
  }
  const letGo = (container: HTMLElement, spot: ReturnType<typeof numberOf>) =>
    fireEvent.pointerUp(surfaceOf(container), { ...mouse, buttons: 0, ...spot })
  const label = () => screen.queryByTestId('carried-pull')?.querySelector('div')?.textContent ?? null
  const selected = (container: HTMLElement) =>
    rows(container).flatMap((li, i) => (li.hasAttribute('data-selected') ? [i] : []))

  it.each([
    ['down the list', 1, 3, 2],
    ['up the list', 3, 1, 1],
  ])('joins the two pulls in the target’s colour, dragged %s, and selects them alone', async (way, from, into, merged) => {
    const { container, peer, placeOf } = await joinPeer(way === 'up the list' ? 'MRGUPW' : 'MRGDWN', 5)
    layOutMap(container)
    const { color } = peer.result.current.route.pulls[into]
    fireEvent.click(row(container, 0))

    catchNumber(container, from)
    const spot = carryTo(container, into)
    expect(label()).toBe(`Merge into pull ${into + 1}`)
    letGo(container, spot)

    await waitFor(() => expect(peer.result.current.route.pulls).toHaveLength(4))
    const [target] = peer.result.current.route.pulls.slice(merged)
    expect([placeOf(from), placeOf(into)]).toEqual([merged, merged])
    expect(target.clones).toHaveLength(packs[from].members.length + packs[into].members.length)
    expect(target.color).toBe(color)
    expect(selected(container)).toEqual([merged])
    peer.unmount()
  })

  it('merges the dragged pull alone, out of several selected', async () => {
    const { container, peer, placeOf } = await joinPeer('MRGONE', 5)
    layOutMap(container)
    fireEvent.click(row(container, 0))
    fireEvent.click(row(container, 1), { ctrlKey: true })

    catchNumber(container, 1)
    const spot = carryTo(container, 4)
    letGo(container, spot)
    await waitFor(() => expect(placeOf(1)).toBe(placeOf(4)))
    expect([0, 2, 3, 4].map(placeOf)).toEqual([0, 1, 2, 3])
    expect(selected(container)).toEqual([3])
    peer.unmount()
  })

  it('catches no number while a tool is picked, and shows none in the Codex tab', async () => {
    const { container, peer } = await joinPeer('MRGTOL', 3)
    layOutMap(container)
    for (const tool of ['Select', 'Erase']) {
      fireEvent.click(screen.getByRole('button', { name: tool }))
      catchNumber(container, 0)
      const spot = carryTo(container, 2)
      expect(label()).toBeNull()
      letGo(container, spot)
      // The map panned instead: it is put back for the next press.
      fireEvent.click(screen.getByTitle('Fit'))
    }
    fireEvent.keyDown(document.body, { key: 'Escape' })
    catchNumber(container, 0)
    const spot = carryTo(container, 2)
    expect(label()).toBe('Merge into pull 3')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    letGo(container, spot)

    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    await waitFor(() => expect(container.querySelector('[data-pull-number]')).toBeNull())
    peer.unmount()
  })

  it('shows the card of the mob under a number a finger held and let go in place', async () => {
    layOutAt(375)
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    clickPack(container, 0)
    layOutMap(container)
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
    const before = rows(container).map((li) => li.textContent)
    const [{ enemyIdx, cloneIdx }] = packs[0].members
    const blip = container.querySelector(`[data-clone="${cloneKey(enemyIdx, cloneIdx)}"]`)!
    const finger = { ...mouse, pointerType: 'touch', ...numberOf(container, 0) }

    vi.useFakeTimers()
    try {
      fireEvent.pointerDown(blip, finger)
      act(() => void vi.advanceTimersByTime(HOLD_MS))
    } finally {
      vi.useRealTimers()
    }
    expect(label()).toBe('Pull 1')
    expect(pressed(group, 'Map')).toBe('true')
    fireEvent.pointerUp(surfaceOf(container), { ...finger, buttons: 0 })

    expect(pressed(group, 'Mob & tools')).toBe('true')
    const { enemy } = lookup.cloneByKey.get(cloneKey(enemyIdx, cloneIdx))!
    expect(screen.getByTestId('mob-panel').textContent).toContain(enemy.name)
    expect(rows(container).map((li) => li.textContent)).toEqual(before)

    // The browser had no mouse on that blip, so nothing would ever take a hover off it.
    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    await waitFor(() => expect(container.querySelector('[data-pull-number]')).toBeNull())
    expect(screen.queryByTestId('clone-tooltip')).toBeNull()
  })

  it('merges nothing when a peer deletes the pull being dragged', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGSRC', 4)
    layOutMap(container)
    catchNumber(container, 1)
    const spot = carryTo(container, 3)
    expect(label()).toBe('Merge into pull 4')
    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(label()).toBeNull()

    letGo(container, spot)
    expect([0, 2, 3].map(placeOf)).toEqual([0, 1, 2])
    expect(rows(container)).toHaveLength(3)
    peer.unmount()
  })

  it('aims at nothing once a peer has deleted the pull aimed at', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGDST', 4)
    layOutMap(container)
    catchNumber(container, 1)
    const spot = carryTo(container, 3)
    edit((actions) => actions.removePull(3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(label()).toBe('Pull 2')

    letGo(container, spot)
    expect([0, 1, 2].map(placeOf)).toEqual([0, 1, 2])
    peer.unmount()
  })

  it('merges the two pulls it showed, when a peer has added one above both', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGADD', 4)
    layOutMap(container)
    catchNumber(container, 1)
    const spot = carryTo(container, 3)
    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(5))
    expect(label()).toBe('Merge into pull 5')

    letGo(container, spot)
    await waitFor(() => expect(placeOf(1)).toBe(placeOf(3)))
    expect([0, 2, 3].map(placeOf)).toEqual([1, 2, 3])
    expect(selected(container)).toEqual([3])
    peer.unmount()
  })
})

describe('An open briefing', () => {
  /** The row whose briefing is open, if any, with the mobs it lists. */
  const briefed = (container: HTMLElement) =>
    rows(container).flatMap((li, i) =>
      within(li).queryByText('▾ Hide') ? [{ row: i, mobs: [...li.querySelectorAll('[data-mob]')].map((m) => m.textContent) }] : [],
    )
  const openBriefing = (container: HTMLElement, i: number) => {
    fireEvent.click(within(row(container, i)).getByText('▸ Briefing'))
    const [{ mobs }] = briefed(container)
    expect(mobs.length).toBeGreaterThan(0)
    return mobs
  }

  it('stays on its pull when a peer adds one above it, or moves it', async () => {
    const { container, peer, edit } = await joinPeer('BRFMOV', 4)
    const mobs = openBriefing(container, 1)

    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(5))
    expect(briefed(container)).toEqual([{ row: 2, mobs }])

    edit((actions) => actions.movePull(2, 2))
    await waitFor(() => expect(briefed(container)).toEqual([{ row: 4, mobs }]))
    peer.unmount()
  })

  it('closes when a peer deletes its pull, and stays closed', async () => {
    const { container, peer, edit } = await joinPeer('BRFDEL', 4)
    openBriefing(container, 1)

    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(briefed(container)).toEqual([])
    edit((actions) => actions.addPull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(4))
    expect(briefed(container)).toEqual([])
    peer.unmount()
  })

  it('follows its pull through the reader’s own move', async () => {
    const { container, peer } = await joinPeer('BRFOWN', 3)
    const mobs = openBriefing(container, 0)
    fireEvent.click(within(row(container, 0)).getByTitle('Move down'))
    expect(briefed(container)).toEqual([{ row: 1, mobs }])
    peer.unmount()
  })

  // The first pull on screen stands for a document that holds none yet: the first pack makes it a real one.
  it('opened on the empty pull of a fresh route, lists the first pack put in it', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(within(row(container, 0)).getByText('▸ Briefing'))
    clickPack(container, 0)
    const [open] = briefed(container)
    expect(open.row).toBe(0)
    expect(open.mobs.length).toBeGreaterThan(0)
  })
})

describe('The route list', () => {
  it('makes a new route from the route panel and opens it', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Routes' }))
    fireEvent.click(screen.getByRole('button', { name: '+ New route' }))
    expect(screen.getByDisplayValue('New route 2')).toBeDefined()
  })
})

describe('A route exported again', () => {
  const uidOf = (mdt: string) => decodeMdtString(mdt).table.get('uid')
  const written: string[] = []

  beforeEach(() => {
    written.length = 0
    // Only the clipboard is replaced: it is all a copy can be seen by, and jsdom has none.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void written.push(text) },
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('keeps the uid its first export gave it, through an edit and whichever button copies it', async () => {
    const pack = [...lookup.packs.values()][0]
    const route = { ...emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Week 5'), pulls: [{ color: nextColor(0), clones: pack.members }] }
    writeRouteString(SLUG, 'aaaaaaaa', encodeMdtString(routeToLua(route)))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa'] })
    await openEn(at(`/d/${SLUG}/route`))
    await loaded()

    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy (1)' }))
    await waitFor(() => expect(written).toHaveLength(1))
    const uid = uidOf(written[0])
    expect(uid).toMatch(/^[a-zA-Z0-9()]{11}$/)

    // The document is saved over the stored route here: a uid it did not know would be lost.
    fireEvent.change(screen.getByDisplayValue('Week 5'), { target: { value: 'Week 6' } })
    const saved = readRouteString(SLUG, 'aaaaaaaa')!
    expect(decodeMdtString(saved).table.get('text')).toBe('Week 6')
    expect(uidOf(saved)).toBe(uid)

    fireEvent.click(screen.getByRole('button', { name: 'Copy MDT string' }))
    await waitFor(() => expect(written).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Copy a link to this route' }))
    await waitFor(() => expect(written).toHaveLength(3))
    const linked = new URLSearchParams(written[2].split('?')[1]).get('route')!
    expect([uidOf(written[1]), uidOf(linked)]).toEqual([uid, uid])
  })
})

describe('A route’s briefing', () => {
  const briefing = (container: HTMLElement) => container.querySelector('[data-testid="route-briefing"]')
  const blocks = (container: HTMLElement) => [...container.querySelectorAll('[data-pull-block]')]

  /** The route page with three pulls of one pack each, built on the map as a reader builds them. */
  const withThreePulls = async () => {
    const opened = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    for (const i of [0, 1, 2]) {
      if (i > 0) fireEvent.click(screen.getByRole('button', { name: '+ Pull' }))
      clickPack(opened.container, i)
    }
    return opened
  }

  it('takes the map’s place at its address, without the left column, beside the route panel', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route/briefing`))
    await loaded()
    expect(briefing(container)).not.toBeNull()
    expect(container.querySelector('.map-surface')).toBeNull()
    expect(container.querySelector('[data-testid="mob-panel"]')).toBeNull()
    expect(screen.getByText('PULLS · 1')).toBeDefined()
  })

  it('is one link away from the map, and back, with the route kept', async () => {
    const { container } = await withThreePulls()
    expect(briefing(container)).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(blocks(container)).toHaveLength(3)
    expect(container.querySelector('.map-surface')).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Map' }))
    expect(briefing(container)).toBeNull()
    expect(container.querySelector('.map-surface')).not.toBeNull()
    expect(rows(container)).toHaveLength(3)
  })

  it('follows an edit made in the route panel', async () => {
    const { container } = await withThreePulls()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Pull' }))
    expect(blocks(container)).toHaveLength(4)
    expect(blocks(container)[3].textContent).toContain('empty — click a pack on the map')
  })

  it('scrolls to the block of a pull chosen in the list', async () => {
    const { container } = await withThreePulls()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))

    const scrolled: Element[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this as Element)
    }
    try {
      // The last pull built is the current one.
      fireEvent.click(row(container, 0))
    } finally {
      Element.prototype.scrollIntoView = original
    }
    expect(scrolled).toEqual([blocks(container)[0]])
  })

  it('copies a link to itself from the route panel', async () => {
    await withThreePulls()
    expect(screen.getByText('Copy a link to this route')).toBeDefined()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(screen.getByText('Copy a link to this briefing')).toBeDefined()
    expect(screen.queryByText('Copy a link to this route')).toBeNull()
  })

  it('keeps the room in the address on the way to the briefing and back, so a reload still offers it', async () => {
    await openEn(at(`/d/${SLUG}/route?room=ABC123`))
    await screen.findByRole('dialog')

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    // Each link reads the room from the address it stands on: the next one shows the last one kept it.
    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('href')).toBe(`/d/${SLUG}/route?room=ABC123`)
    expect(screen.getByRole('link', { name: 'Back to the map' }).getAttribute('href')).toBe(
      `/d/${SLUG}/route?room=ABC123`,
    )

    // Awaited for the reason given in 'drops the drawing tool on the way'.
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Back to the map' })))
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe(
      `/d/${SLUG}/route/briefing?room=ABC123`,
    )
  })

  it('drops the drawing tool on the way', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBe('true')

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    // Awaited, unlike the other clicks on this link, though nothing suspends: `act` takes work left after a
    // render that called `use()`, as `DungeonPage` does each time, for a suspension, and warns when it was
    // not awaited. The work left is a second render of the map's layers, for the `setDragging(null)` their
    // mount effect queues (`useObjectDrag`) and the map's first fit skips; with no tool to drop, the
    // briefing's `setTool(null)` is still queued on the page, and React takes both in the fit's render.
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Map' })))
    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBeUndefined()
  })

  it('leaves Delete nothing to remove from the map it has replaced', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 40, clientY: 60, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 40, clientY: 60, pointerId: 1 })
    // Placing a note selects it: its editor is up, and Delete would remove it.
    expect(screen.getByLabelText('Note text')).toBeDefined()

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    fireEvent.keyDown(document, { key: 'Delete' })
    // Awaited for the reason given in the test above.
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Map' })))
    expect(container.querySelector('[data-testid="note-pin-0"]')).not.toBeNull()
  })

  it('says that the relay is not answering, and lets the reader leave the session from there', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route/briefing?room=STALL1`))
    const dialog = await screen.findByRole('dialog')

    // Fake timers once the page is up and before the session opens, as in 'does not cry outage when
    // the session paused itself': the notice's grace has to arm on the clock this test advances.
    vi.useFakeTimers()
    try {
      fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
      fireEvent.click(screen.getByRole('button', { name: /join room stall1/i }))
      expect(screen.queryByText(/not answering/i)).toBeNull()

      // SilentSocket never opens, so the session is unsynced: this is the outage.
      act(() => void vi.advanceTimersByTime(5000))
      const notice = screen.getByText(/not answering/i).closest<HTMLElement>('[role="status"]')!
      // Over the briefing and not inside it: the briefing's own root is what scrolls, and a notice
      // in it would leave the screen with the first pull.
      expect(briefing(container)!.contains(notice)).toBe(false)
      expect(briefing(container)!.parentElement!.contains(notice)).toBe(true)

      fireEvent.click(within(notice).getByRole('button', { name: 'Leave' }))
      expect(screen.queryByText(/not answering/i)).toBeNull()
      expect(screen.getByRole('button', { name: /open a session/i })).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('takes the reader’s cursor off a peer’s map when the address changes under the pointer', async () => {
    const { container, peer } = await joinPeer('BRFCUR', 2)
    // jsdom lays the map out at zero, and a point reported from it would be `NaN`, which a peer
    // reads as no cursor at all: the size and the fit 'is withdrawn from a peer when Escape drops
    // the tool mid-drag' gives the map.
    const map = container.querySelector('.map-surface')!
    Object.defineProperty(map, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(map, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))
    fireEvent.pointerMove(map, { clientX: 120, clientY: 80, pointerId: 1 })
    const cursorsSeen = () => peer.result.current.collab.peers.filter((p) => !p.isSelf && p.cursor)
    await waitFor(() => expect(cursorsSeen()).toHaveLength(1))

    // No `pointerleave` comes before the map goes: that is Back or Forward under a pointer resting
    // on the map, and a click dispatched here fires none either.
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(briefing(container)).not.toBeNull()
    await waitFor(() => expect(cursorsSeen()).toHaveLength(0))
    peer.unmount()
  })

  describe('on a phone', () => {
    beforeEach(() => layOutAt(375))

    it('offers the briefing and the route panel, and no mob column', async () => {
      await openEn(at(`/d/${SLUG}/route/briefing`))
      const group = await viewSwitch()
      expect(labelsOf(group)).toEqual(['Briefing', 'Route'])
      expect(pressed(group, 'Route')).toBe('true')
    })

    it('comes to the front when the panel’s link is followed, and so does the map on the way back', async () => {
      const { container } = await openEn(at(`/d/${SLUG}/route`))
      const group = await viewSwitch()
      expect(pressed(group, 'Route')).toBe('true')

      fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
      expect(labelsOf(group)).toEqual(['Briefing', 'Route'])
      expect(pressed(group, 'Briefing')).toBe('true')
      expect(briefing(container)).not.toBeNull()

      // The panel is folded away, and the briefing carries its own way back.
      fireEvent.click(screen.getByRole('link', { name: 'Back to the map' }))
      expect(labelsOf(group)).toEqual(['Mob & tools', 'Map', 'Route'])
      expect(pressed(group, 'Map')).toBe('true')
    })

    it('opens the Codex tab on its panel when the briefing is left for it', async () => {
      await openEn(at(`/d/${SLUG}/route/briefing`))
      const group = await viewSwitch()
      fireEvent.click(within(group).getByRole('button', { name: 'Briefing' }))
      fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
      expect(pressed(await viewSwitch(), 'Codex')).toBe('true')
    })
  })
})

describe('The title of a dungeon page', () => {
  /** Rav'i, the first boss of Altar of Fangs. */
  const RAVI = 259445
  /** A mob of the same dungeon whose name, unlike Rav'i's, is not the same in French. */
  const COIL = 259446
  const mobName = (id: number, locale: 'en' | 'fr') =>
    getNpcLabel(lookup.dungeon.enemies.find((enemy) => enemy.id === id)!, locale).name

  // jsdom keeps one document for the whole file: a title left by an earlier test would answer for this one.
  beforeEach(() => {
    document.title = 'a title from before'
  })

  it('names the dungeon and the codex', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`))
  })

  it('names the mob whose card is open, first', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/${RAVI}`))
    await waitFor(() =>
      expect(document.title).toBe(`${mobName(RAVI, 'en')} — ${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`),
    )
  })

  it('names the mob and the dungeon in the reader’s language', async () => {
    await openFr(at(`/d/${SLUG}/codex/mob/${COIL}`))
    await waitFor(() =>
      expect(document.title).toBe(
        `${mobName(COIL, 'fr')} — ${dungeonName(SLUG, 'fr')} · ${fr['tab.codex']} — Keystone Codex`,
      ),
    )
  })

  it('retitles the page as a mob’s card opens on it', async () => {
    await openEn(withLink(`/d/${SLUG}/codex`, `/d/${SLUG}/codex/mob/${RAVI}`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`))

    fireEvent.click(screen.getByRole('button', { name: 'follow link' }))
    await waitFor(() =>
      expect(document.title).toBe(`${mobName(RAVI, 'en')} — ${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`),
    )
  })

  it('retitles the page as the reader switches language', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/${COIL}`))
    await waitFor(() =>
      expect(document.title).toBe(`${mobName(COIL, 'en')} — ${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`),
    )

    // Awaited: the page suspends on its French load before it shows again.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    })
    await waitFor(() =>
      expect(document.title).toBe(
        `${mobName(COIL, 'fr')} — ${dungeonName(SLUG, 'fr')} · ${fr['tab.codex']} — Keystone Codex`,
      ),
    )
  })

  it('names the codex alone for a mob the dungeon does not hold', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/1`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`))
  })

  it('names the route', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Route — Keystone Codex`))
  })

  it('names a route’s briefing', async () => {
    await openEn(at(`/d/${SLUG}/route/briefing`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Briefing — Keystone Codex`))
  })
})
