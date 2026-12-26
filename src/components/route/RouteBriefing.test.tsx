// ABOUTME: Tests a route's briefing page on the route MDT exported: a block per pull with its numbers, every
// ABOUTME: mob listed with its trap open, the empty pull, the route with no mob, and the scroll to the current pull.

// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { useState } from 'react'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { loadDungeon } from '../../lib/codex'
import { getLookup } from '../../lib/data'
import { pullHealth } from '../../lib/health'
import { formatHealth, formatPercent } from '../../lib/i18n/format'
import { KeyLevelProvider } from '../../lib/keyLevel'
import { emptyRoute, luaToRoute, nextColor, routeStats, routeToLua, type Route } from '../../lib/mdt/route'
import { legacyKey } from '../../lib/mdt/routeStore'
import { decodeMdtString, encodeMdtString } from '../../lib/mdt/string'
import { useRouteDoc } from '../../lib/mdt/useRouteDoc'
import { currentOf } from '../../lib/pullSelection'
import { usePullSelection } from '../../routes/usePullSelection'
import { keyAt } from '../../test/keystone'
import { renderEn, renderFr } from '../../test/render'
import RouteBriefing from './RouteBriefing'
import RoutePanel from './RoutePanel'

afterEach(cleanup)

beforeAll(() => {
  // jsdom does not implement scrollIntoView; the briefing calls it to follow the current pull.
  Element.prototype.scrollIntoView = () => {}
})

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await Promise.all([loadDungeon(SLUG, 'en'), loadDungeon(SLUG, 'fr')])
const lookup = getLookup(SLUG)!

/** The route MDT exported in `real-export.txt`: fifteen pulls of Altar of Fangs, named "weekly route". */
const exported = fs
  .readFileSync(path.join(__dirname, '..', '..', 'lib', 'mdt', '__fixtures__', 'real-export.txt'), 'utf8')
  .trim()
const route = luaToRoute(decodeMdtString(exported).table)

const briefingOf = (shown: Route, current = 0) => (
  <RouteBriefing slug={SLUG} lookup={lookup} route={shown} current={current} />
)
const mount = (shown: Route = route, current = 0) => renderEn(briefingOf(shown, current), { wrapper: MemoryRouter })
const blocks = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-pull-block]')]

/** Runs `act` and gives the elements it scrolled to, in place of the `beforeAll` no-op stub. */
function scrollsOf(act: () => void): Element[] {
  const scrolled: Element[] = []
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this as Element)
  }
  try {
    act()
  } finally {
    Element.prototype.scrollIntoView = original
  }
  return scrolled
}

describe('The top of the briefing', () => {
  it('names the route', () => {
    mount()
    expect(screen.getByRole('heading', { level: 2, name: 'weekly route' })).toBeDefined()
  })

  it('links back to the map', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Back to the map' }).getAttribute('href')).toBe(`/d/${SLUG}/route`)
  })

  it('keeps the room the address carries on the way back to the map', () => {
    renderEn(briefingOf(route), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={[`/d/${SLUG}/route/briefing?room=ABC123`]}>{children}</MemoryRouter>
      ),
    })
    expect(screen.getByRole('link', { name: 'Back to the map' }).getAttribute('href')).toBe(
      `/d/${SLUG}/route?room=ABC123`,
    )
  })

  it('says which key level the damage is given at', () => {
    renderEn(<KeyLevelProvider level={12}>{briefingOf(route)}</KeyLevelProvider>, { wrapper: MemoryRouter })
    expect(screen.getByText('Damage at +12, before armour and defensives')).toBeDefined()
  })
})

describe('A pull’s block', () => {
  it('draws one block per pull, in route order', () => {
    const { container } = mount()
    expect(blocks(container).map((block) => block.querySelector('h3 span')!.textContent)).toEqual(
      route.pulls.map((_, i) => `Pull ${i + 1}`),
    )
  })

  it('heads a pull with its number on its colour', () => {
    const { container } = mount()
    const number = within(blocks(container)[0]).getByText('Pull 1')
    // The export's first pull is `ff3eff`.
    expect(number.style.background).toBe('rgb(255, 62, 255)')
  })

  it('gives a pull’s forces, the share of the dungeon reached with it, and its health', () => {
    const { cumulative, required } = routeStats(route, lookup)
    const { container } = mount()
    const [first, second] = blocks(container)
    expect(first.querySelector('[data-pull-forces]')!.textContent).toBe(
      `+${cumulative[0]} · ${formatPercent('en', (cumulative[0] / required) * 100)}`,
    )
    // The forces are the pull's own; the share is the route's so far.
    expect(second.querySelector('[data-pull-forces]')!.textContent).toBe(
      `+${cumulative[1] - cumulative[0]} · ${formatPercent('en', (cumulative[1] / required) * 100)}`,
    )
    // With no provider the page's level is +10.
    expect(first.querySelector('[data-pull-health]')!.textContent).toBe(
      `${formatHealth('en', pullHealth(route.pulls[0].clones, lookup, keyAt(10)))} HP`,
    )
  })

  it('gives a pull’s health at the key level of the page', () => {
    const { container } = renderEn(<KeyLevelProvider level={15}>{briefingOf(route)}</KeyLevelProvider>, {
      wrapper: MemoryRouter,
    })
    expect(blocks(container)[0].querySelector('[data-pull-health]')!.textContent).toBe(
      `${formatHealth('en', pullHealth(route.pulls[0].clones, lookup, keyAt(15)))} HP`,
    )
  })

  it('lists every mob of the pull with its unit count, a low one included', () => {
    const { container } = mount()
    const rows = [...blocks(container)[0].querySelectorAll('[data-mob]')]
    expect(rows.map((row) => `${row.querySelector('[data-count]')!.textContent} ${row.querySelector('a')!.textContent}`)).toEqual([
      '3× Primal Serpent',
      '1× Ritual Chieftain',
      '9× Ravenous Descendant',
      '1× Twinfang Harrower',
      '3× Venom Leech',
    ])
    expect(within(rows[4] as HTMLElement).getByText('Harmless')).toBeDefined()
  })

  it('shows every trap sentence open', () => {
    const { container } = mount()
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.length).toBeGreaterThan(0)
    expect(traps.every((trap) => trap.open)).toBe(true)
  })

  it('gives a trap’s damage at the key level of the page', () => {
    const { container } = renderEn(<KeyLevelProvider level={12}>{briefingOf(route)}</KeyLevelProvider>, {
      wrapper: MemoryRouter,
    })
    // Ritual Chieftain's trap quotes 581k: 581,000 × 1.2 × 1.07^9 × 1.1^2 = 1,550,946
    expect(blocks(container)[0].querySelector('[data-trap="270306"] p')!.textContent).toContain('1.55M')
  })

  it('marks the boss of a pull', () => {
    const { container } = mount()
    expect(within(blocks(container)[8]).getByText('BOSS')).toBeDefined()
  })

  it('says an empty pull is empty, with its heading and no health', () => {
    const withEmpty: Route = { ...route, pulls: [...route.pulls, { color: nextColor(15), clones: [] }] }
    const { container } = mount(withEmpty)
    const last = blocks(container)[15]
    expect(within(last).getByText('Pull 16')).toBeDefined()
    expect(last.textContent).toContain('empty — click a pack on the map')
    expect(last.querySelector('[data-mob]')).toBeNull()
    expect(last.querySelector('[data-pull-health]')).toBeNull()
  })
})

describe('A route with no mob in any pull', () => {
  const fresh = emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Fresh route')

  it('says so in one sentence, and draws no block', () => {
    const { container } = mount(fresh)
    expect(screen.getByText(/This route holds no mob yet/)).toBeDefined()
    expect(blocks(container)).toHaveLength(0)
    expect(screen.queryByText(/Damage at/)).toBeNull()
  })

  it('still names the route and links to the map', () => {
    mount(fresh)
    expect(screen.getByRole('heading', { level: 2, name: 'Fresh route' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Back to the map' })).toBeDefined()
  })
})

describe('Following the current pull', () => {
  /** The export's pulls under the ids a document gives them. */
  const held: Route = { ...route, pulls: route.pulls.map((pull, i) => ({ ...pull, id: `pull-${i}` })) }

  it('does not scroll on arrival', () => {
    expect(scrollsOf(() => void mount(route, 7))).toEqual([])
  })

  it('scrolls to the block of the pull that becomes current', () => {
    const { container, rerender } = mount(route, 0)
    const scrolled = scrollsOf(() => rerender(briefingOf(route, 3)))
    expect(scrolled).toEqual([blocks(container)[3]])
  })

  it('stays where it is when a peer’s edit moves the current pull down the route', () => {
    const { rerender } = mount(held, 2)
    const pushed: Route = { ...held, pulls: [{ id: 'theirs', color: nextColor(15), clones: [] }, ...held.pulls] }
    expect(scrollsOf(() => rerender(briefingOf(pushed, 3)))).toEqual([])
  })

  it('scrolls when another pull becomes current at the same place', () => {
    const { container, rerender } = mount(held, 2)
    const without: Route = { ...held, pulls: held.pulls.filter((pull) => pull.id !== 'pull-2') }
    const scrolled = scrollsOf(() => rerender(briefingOf(without, 2)))
    expect(scrolled).toEqual([blocks(container)[2]])
  })

  // A document shows a stub pull before its route, which only the real hooks reproduce.
  describe('over a document', () => {
    afterEach(() => localStorage.clear())

    /** The page's share of the document: the briefing and the route panel, wired as `DungeonPage` wires them. */
    function Page({ link }: { link: string | null }) {
      const doc = useRouteDoc(SLUG, lookup.dungeon.mdtIndex)
      const [selection, setSelection] = usePullSelection(doc.route.pulls)
      const [pendingRoute, setPendingRoute] = useState(link)
      return (
        <>
          <RouteBriefing slug={SLUG} lookup={lookup} route={doc.route} current={currentOf(selection)} />
          <RoutePanel
            slug={SLUG}
            lookup={lookup}
            route={doc.route}
            actions={doc.actions}
            routeList={doc.routeList}
            listActions={doc.listActions}
            selection={selection}
            onSelectionChange={setSelection}
            hoveredPull={null}
            onHoverPull={() => {}}
            onFocusMob={() => {}}
            onHoverMob={() => {}}
            collab={doc.collab}
            onJoinRoom={doc.joinRoom}
            onLeaveRoom={doc.leaveRoom}
            onResumeRoom={doc.resumeRoom}
            onSetIdentity={doc.setIdentity}
            pendingRoom={null}
            pendingRoute={pendingRoute}
            onRouteLoaded={() => setPendingRoute(null)}
            onDeclineRoute={() => setPendingRoute(null)}
          />
        </>
      )
    }
    const open = (link: string | null = null) => renderEn(<Page link={link} />, { wrapper: MemoryRouter })
    const load = () => fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))

    it('does not scroll on arrival at a stored route', () => {
      localStorage.setItem(legacyKey(SLUG), exported)
      let container!: HTMLElement
      const scrolled = scrollsOf(() => void ({ container } = open()))
      expect(blocks(container)).toHaveLength(route.pulls.length)
      expect(scrolled).toEqual([])
    })

    it('does not scroll when a reader with no route loads a linked one', () => {
      const { container } = open(exported)
      expect(blocks(container)).toHaveLength(0)
      const scrolled = scrollsOf(load)
      expect(blocks(container)).toHaveLength(route.pulls.length)
      expect(scrolled).toEqual([])
    })

    it('reads a linked route from its top, whatever route it replaces', () => {
      const longer: Route = {
        ...emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Longer route'),
        pulls: [...lookup.packs.values()].slice(0, 20).map((pack, i) => ({ color: nextColor(i), clones: pack.members })),
      }
      localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(longer)))
      const { container } = open(exported)
      expect(blocks(container)).toHaveLength(20)
      const column = screen.getByTestId('route-briefing')
      column.scrollTop = 400
      expect(column.scrollTop).toBe(400)

      const scrolled = scrollsOf(load)

      expect(screen.getByRole('heading', { level: 2, name: route.name })).toBeDefined()
      const shown = blocks(container)
      expect(shown).toHaveLength(route.pulls.length)
      // The pulls of the route left behind may be scrolled to, one render before they go.
      expect(shown.filter((block) => scrolled.includes(block))).toEqual([])
      expect(column.scrollTop).toBe(0)
    })
  })
})

describe('In French', () => {
  it('names the mobs, the link and the damage line in French', () => {
    const { container } = renderFr(briefingOf(route), { wrapper: MemoryRouter })
    expect(screen.getByRole('link', { name: 'Retour à la carte' })).toBeDefined()
    expect(screen.getByText('Dégâts en +10, avant armure et défensifs')).toBeDefined()
    expect(blocks(container)[0].querySelector('[data-mob] a')!.textContent).toBe('Chef du rituel')
  })

  it('says a route holds no mob', () => {
    renderFr(briefingOf(emptyRoute(SLUG, lookup.dungeon.mdtIndex)), { wrapper: MemoryRouter })
    expect(screen.getByText(/Cette route ne contient encore aucun mob/)).toBeDefined()
  })
})

describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  /** Twinfang Harrower's row in pull 1 of the export: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`. */
  const twinfang = (container: HTMLElement) => blocks(container)[0].querySelector<HTMLElement>('[data-mob="261554"]')!
  const chipOf = (row: HTMLElement, name: string) => within(row).getByRole('link', { name }).closest('[data-chip]')!

  it('offers the tags of the route under its name, and dims nothing until one is picked', () => {
    const { container } = mount()
    const group = screen.getByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'TANK' }).getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('[data-dimmed]')).toBeNull()
    // Under the title, above the first pull.
    const title = screen.getByRole('heading', { level: 2, name: 'weekly route' })
    expect(title.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(group.compareDocumentPosition(blocks(container)[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('dims the chips outside a picked tag, and keeps every pull and every mob', () => {
    const { container } = mount()
    const rows = container.querySelectorAll('[data-mob]').length

    fireEvent.click(within(screen.getByRole('group', { name: 'Put forward' })).getByRole('button', { name: 'TANK' }))

    expect(chipOf(twinfang(container), 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang(container), 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    expect(blocks(container)).toHaveLength(route.pulls.length)
    expect(container.querySelectorAll('[data-mob]')).toHaveLength(rows)
  })

  it('opens on the pick the Overview made', () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = mount()
    const group = screen.getByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'DISPEL' }).getAttribute('aria-pressed')).toBe('true')
    expect(chipOf(twinfang(container), 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang(container), 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('draws no button on a route that holds no mob, whatever was picked', () => {
    localStorage.setItem('keystone-tags', 'tank')
    mount(emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Fresh route'))
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('names the row in French', () => {
    renderFr(briefingOf(route), { wrapper: MemoryRouter })
    expect(screen.getByRole('group', { name: 'Mettre en avant' })).toBeDefined()
  })
})
