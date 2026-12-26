// ABOUTME: Tests the route panel: forces, pull list, briefings, import, export and sharing.
// ABOUTME: Passes a recorder in place of the actions and asserts a click reaches the document.

// @vitest-environment jsdom
import { useState, type ReactElement } from 'react'
import { cleanup, createEvent, fireEvent, screen, waitFor, within, type RenderOptions } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { dungeonList, getLookup, getNpcLabel, registerDungeon } from '../../lib/data'
import { emptyRoute, luaToRoute, nextColor, routeToLua, type Route } from '../../lib/mdt/route'
import { decodeMdtString, encodeMdtString } from '../../lib/mdt/string'
import { MdtUserError } from '../../lib/mdt/errors'
import { readRouteString, writeIndex, writeRouteString } from '../../lib/mdt/routeStore'
import { decodeRoutes } from '../../lib/mdt/routeBatch'
import type { LuaValue } from '../../lib/mdt/cbor'
import type { Peer } from '../../lib/collab/presence'
import type { CollabState, ImportResult, RouteActions, RouteList, RouteListActions } from '../../lib/mdt/useRouteDoc'
import { keyAt } from '../../test/keystone'
import { listedTwice } from '../../test/listedTwice'
import { renderEn as renderEnBare, renderFr as renderFrBare } from '../../test/render'
import { DEFAULT_KEY_LEVEL, pullHealth } from '../../lib/health'
import { formatHealth } from '../../lib/i18n/format'
import { KeyLevelProvider } from '../../lib/keyLevel'
import RoutePanel, { LINK_LIMIT, briefingLink, routeLink, sessionLink } from './RoutePanel'

afterEach(cleanup)

// The pull list's heading links to the route's briefing, and a `Link` needs a router: every render
// in this file gets one.
const renderEn = (ui: ReactElement, options?: RenderOptions) =>
  renderEnBare(ui, { ...options, wrapper: MemoryRouter })
const renderFr = (ui: ReactElement, options?: RenderOptions) =>
  renderFrBare(ui, { ...options, wrapper: MemoryRouter })
/** The panel at an address of the page: the heading's link keeps the room that address carries. */
const renderAt =
  (address: string): typeof renderEn =>
  (ui, options) =>
    renderEnBare(ui, {
      ...options,
      wrapper: ({ children }) => <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>,
    })

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await Promise.all([loadDungeon(SLUG, 'en'), loadDungeon(SLUG, 'fr')])
const lookup = getLookup(SLUG)!
const MDT_INDEX = lookup.dungeon.mdtIndex
const packs = [...lookup.packs.values()]

/** The uid the recorded document gives the route: the panel has to put it in the strings it writes. */
const GIVEN_UID = 'Given(1)Uid'

/**
 * The panel is a controlled view: it owns no route state, it calls `actions`. Recording the
 * calls is the point — it is what proves a click reaches the document — and a recorder is
 * not a mock of behaviour under test, since the actions themselves are covered by
 * `useRouteDoc.test.tsx`.
 */
function recorder() {
  const calls: string[] = []
  const log = (name: string) => (...args: unknown[]) => {
    calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`)
  }
  const actions = {
    setName: log('setName'),
    addPull: log('addPull'),
    removePull: log('removePull'),
    movePull: log('movePull'),
    mergePull: log('mergePull'),
    clearPull: log('clearPull'),
    mergePulls: log('mergePulls'),
    clearPulls: log('clearPulls'),
    removePulls: log('removePulls'),
    setPullColor: log('setPullColor'),
    toggleClones: log('toggleClones'),
    importRoute: log('importRoute'),
    reset: log('reset'),
    ensureUid: () => {
      log('ensureUid')()
      return GIVEN_UID
    },
  } as unknown as RouteActions
  // A list action answers with the route it leaves on screen: an empty one here.
  const answer = (name: string) => (...args: unknown[]) => {
    log(name)(...args)
    return emptyRoute(SLUG, MDT_INDEX)
  }
  const listActions: RouteListActions = {
    open: answer('open'),
    create: answer('create'),
    duplicate: answer('duplicate'),
    remove: answer('remove'),
    add: answer('add'),
    importRoutes: (...args: unknown[]) => {
      log('importRoutes')(...args)
      return { opened: emptyRoute(SLUG, MDT_INDEX), outcomes: [] }
    },
    keepCopy: (...args: unknown[]) => {
      log('keepCopy')(...args)
      return 'Kept route'
    },
  }
  return { calls, actions, listActions }
}

const oneRoute: RouteList = { entries: [{ id: 'a', name: 'Test route' }], current: 'a', locked: false }

/** Stand-ins for connected participants: only the count is under test here, not who they are. */
const peersOf = (n: number): Peer[] =>
  Array.from({ length: n }, (_, i) => ({
    clientId: i,
    name: `Peer-${i}`,
    color: '#000',
    isSelf: i === 0,
  }))

const offline: CollabState = {
  status: 'off',
  room: null,
  peers: [],
  identity: 'Player-1234',
  synced: false,
  mode: null,
}

const routeWith = (packCount: number): Route => ({
  ...emptyRoute(SLUG, MDT_INDEX, 'Test route'),
  pulls: packs.slice(0, packCount).map((pack, i) => ({
    color: nextColor(i),
    clones: pack.members,
  })),
})

/** Every clone in the dungeon, in one pull — more forces than the dungeon requires. */
const fullRoute = (): Route => ({
  ...emptyRoute(SLUG, MDT_INDEX),
  pulls: [
    {
      color: nextColor(0),
      clones: [...lookup.cloneByKey.keys()].map((k) => {
        const [enemyIdx, cloneIdx] = k.split(':').map(Number)
        return { enemyIdx, cloneIdx }
      }),
    },
  ],
})

/**
 * A route carrying freehand strokes, which is the only thing that makes a share link long.
 * `MdtStroke` as the codec defines it, so this exercises the real serialisation rather than a
 * shape invented for the test.
 */
const drawnRoute = (strokes: number): Route => ({
  ...routeWith(2),
  objects: Array.from({ length: strokes }, (_, i) => ({
    kind: 'stroke' as const,
    points: Array.from({ length: 20 }, (_, p) => ({ x: i * 3 + p, y: p * 2 })),
    sublevel: 1,
    color: 'ff0000',
    size: 3,
    smooth: false,
    layer: 0,
    isArrow: false,
  })),
})

/** What the panel is given unless a test says otherwise. */
const defaultsWith = ({ actions, listActions }: ReturnType<typeof recorder>): React.ComponentProps<typeof RoutePanel> => ({
  slug: SLUG,
  lookup,
  route: routeWith(2),
  actions,
  routeList: oneRoute,
  listActions,
  selection: [0],
  onSelectionChange: () => {},
  hoveredPull: null,
  onHoverPull: () => {},
  onFocusMob: () => {},
  onHoverMob: () => {},
  collab: offline,
  onJoinRoom: () => {},
  onLeaveRoom: () => {},
  onResumeRoom: () => {},
  onSetIdentity: () => {},
  pendingRoom: null,
})

const mount = (
  over: Partial<React.ComponentProps<typeof RoutePanel>> = {},
  render: typeof renderEn = renderEn,
) => {
  const recorded = recorder()
  const result = render(<RoutePanel {...defaultsWith(recorded)} {...over} />)
  return { ...result, calls: recorded.calls }
}

/**
 * The panel with its selection held the way the page holds it, so one click builds on the last.
 * `asked` lists every selection the panel asked for.
 */
const mountSelecting = (
  initial: number[],
  over: Partial<React.ComponentProps<typeof RoutePanel>> = {},
  render: typeof renderEn = renderEn,
) => {
  const recorded = recorder()
  const asked: number[][] = []
  function Held() {
    const [selection, setSelection] = useState(initial)
    return (
      <RoutePanel
        {...defaultsWith(recorded)}
        {...over}
        selection={selection}
        onSelectionChange={(next) => {
          asked.push(next)
          setSelection(next)
        }}
      />
    )
  }
  return { ...render(<Held />), calls: recorded.calls, asked }
}

describe('Route summary', () => {
  it('shows the name in an editable field', () => {
    mount()
    expect(screen.getByDisplayValue('Test route')).toBeDefined()
  })

  it('reports the edited name through the actions', () => {
    const { calls } = mount()
    fireEvent.change(screen.getByDisplayValue('Test route'), { target: { value: 'Week 5' } })
    expect(calls).toContain('setName("Week 5")')
  })

  it('shows accumulated forces against the required total', () => {
    const { container } = mount()
    const total = packs.slice(0, 2).reduce((n, p) => n + p.count, 0)
    expect(container.textContent).toContain(String(total))
    expect(container.textContent).toContain(String(lookup.dungeon.totalCount))
  })

  it('caps the progress bar at 100% even when the route over-pulls', () => {
    const { container } = mount({ route: fullRoute() })
    const bar = container.querySelector<HTMLElement>('[data-standing]')!
    expect(bar.style.width).toBe('100%')
  })

  it('leaves the bar short of the requirement on a partial route', () => {
    const { container } = mount()
    expect(container.querySelector('[data-standing]')?.getAttribute('data-standing')).toBe('short')
  })

  it('turns the bar red once the route pulls more than it needs', () => {
    // Every clone in Altar of Fangs is 963 forces against 817 required — 117.9%, well past
    // the margin. That the dungeon offers more than it asks for is the point of routing.
    const { container } = mount({ route: fullRoute() })
    const bar = container.querySelector('[data-standing]')!
    expect(bar.getAttribute('data-standing')).toBe('over')
    expect(bar.className).toContain('bg-threat-lethal')
  })
})

describe('Pull list', () => {
  it('counts the pulls in its heading', () => {
    mount()
    expect(screen.getByText('PULLS · 2')).toBeDefined()
  })

  it('lists each pull with its mobs and unit counts', () => {
    const { container } = mount()
    const items = container.querySelectorAll('ol > li')
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toMatch(/\d+× /)
  })

  it('names those mobs in the reader’s language', () => {
    // The pull line is the one place a mob name appears without its card next to it, so an
    // untranslated one here reads as a bug rather than as missing content.
    const first = lookup.enemyByIdx.get(packs[0].members[0].enemyIdx)!
    const { container } = mount({}, renderFr)
    expect(container.querySelector('ol > li')!.textContent).toContain(getNpcLabel(first, 'fr').name)
  })

  it('says a pull is empty rather than showing a blank line', () => {
    const { container } = mount({ route: emptyRoute(SLUG, MDT_INDEX) })
    expect(container.textContent).toContain('empty — click a pack on the map')
  })

  it('marks the current pull', () => {
    const { container } = mount({ selection: [1] })
    const items = container.querySelectorAll('ol > li')
    expect(items[1].className).toContain('border-gold-500')
    expect(items[0].className).not.toContain('border-gold-500')
  })

  it('selects a pull when it is clicked', () => {
    const picked: number[][] = []
    const { container } = mount({ onSelectionChange: (s) => picked.push(s) })
    fireEvent.click(container.querySelectorAll('ol > li')[1])
    expect(picked).toEqual([[1]])
  })

  it('reports hover, so the map can highlight the pull', () => {
    const hovered: (number | null)[] = []
    const { container } = mount({ onHoverPull: (i: number | null) => hovered.push(i) })
    const item = container.querySelectorAll('ol > li')[0]
    fireEvent.mouseEnter(item)
    fireEvent.mouseLeave(item)
    expect(hovered).toEqual([0, null])
  })

  it('gives each pull its total health at the level on the page', () => {
    const { container } = mount()
    const rows = container.querySelectorAll('ol > li')
    packs.slice(0, 2).forEach((pack, i) => {
      // `pullHealth` is pinned against MDT's numbers in health.test.ts; this proves the row sums
      // its own pull's clones, at the page's level, and names the unit.
      const total = pullHealth(pack.members, lookup, keyAt(DEFAULT_KEY_LEVEL))
      expect(total).toBeGreaterThan(0)
      expect(within(rows[i] as HTMLElement).getByTestId('pull-health').textContent).toBe(
        `${formatHealth('en', total)} HP`,
      )
    })
  })

  it('recomputes the totals at the level the page provides', () => {
    const { container } = mount({}, (ui) => renderEn(<KeyLevelProvider level={18}>{ui}</KeyLevelProvider>))
    const first = container.querySelector('ol > li') as HTMLElement
    expect(within(first).getByTestId('pull-health').textContent).toBe(
      `${formatHealth('en', pullHealth(packs[0].members, lookup, keyAt(18)))} HP`,
    )
  })

  it('shows no health on an empty pull', () => {
    const { container } = mount({ route: emptyRoute(SLUG, MDT_INDEX) })
    expect(container.querySelector('[data-testid="pull-health"]')).toBeNull()
  })
})

describe('Reordering pulls by dragging', () => {
  /** Four pulls, so a drag can cross more than one position — the arrows only ever move one. */
  const four = () => mount({ route: routeWith(4) })
  const items = (container: HTMLElement) => container.querySelectorAll('ol > li')

  const drag = (container: HTMLElement, from: number, to: number) => {
    const list = items(container)
    fireEvent.dragStart(list[from])
    fireEvent.dragOver(list[to])
    fireEvent.drop(list[to])
  }

  it('moves a pull to where it was dropped, in one call', () => {
    const { container, calls } = four()
    drag(container, 0, 2)
    expect(calls).toContain('movePull(0, 2)')
  })

  it('moves a pull backwards with a negative delta', () => {
    const { container, calls } = four()
    drag(container, 3, 1)
    expect(calls).toContain('movePull(3, -2)')
  })

  it('follows the pull that moved, so the selection does not jump to a neighbour', () => {
    const picked: number[][] = []
    const { container } = mount({
      route: routeWith(4),
      onSelectionChange: (s) => picked.push(s),
    })
    drag(container, 0, 2)
    expect(picked).toEqual([[2]])
  })

  it('does nothing when a pull is dropped on itself', () => {
    const { container, calls } = four()
    drag(container, 1, 1)
    expect(calls.filter((c) => c.startsWith('movePull'))).toEqual([])
  })

  it('does nothing when a drop arrives with no drag in progress', () => {
    const { container, calls } = four()
    fireEvent.drop(items(container)[2])
    expect(calls.filter((c) => c.startsWith('movePull'))).toEqual([])
  })

  it('marks the row the pull would land on, and stops marking it once dropped', () => {
    const { container } = four()
    const list = items(container)
    fireEvent.dragStart(list[0])
    fireEvent.dragOver(list[2])
    expect(list[2].getAttribute('data-drop-target')).toBe('true')
    expect(list[1].getAttribute('data-drop-target')).toBeNull()
    fireEvent.drop(list[2])
    expect(container.querySelector('[data-drop-target]')).toBeNull()
  })

  it('forgets the drag when it is abandoned outside the list', () => {
    const { container, calls } = four()
    const list = items(container)
    fireEvent.dragStart(list[0])
    fireEvent.dragOver(list[2])
    fireEvent.dragEnd(list[0])
    expect(container.querySelector('[data-drop-target]')).toBeNull()
    fireEvent.drop(list[2])
    expect(calls.filter((c) => c.startsWith('movePull'))).toEqual([])
  })
})

describe('Pull actions', () => {
  it('adds a pull', () => {
    const { calls } = mount()
    fireEvent.click(screen.getByText('+ Pull'))
    expect(calls).toContain('addPull()')
  })

  it('moves a pull up and down', () => {
    const { calls } = mount()
    fireEvent.click(screen.getAllByTitle('Move up')[1])
    fireEvent.click(screen.getAllByTitle('Move down')[0])
    expect(calls).toContain('movePull(1, -1)')
    expect(calls).toContain('movePull(0, 1)')
  })

  it('deletes a pull', () => {
    const { calls } = mount()
    fireEvent.click(screen.getAllByText('Delete')[0])
    expect(calls).toContain('removePull(0)')
  })

  it('does not select the pull when acting on its buttons', () => {
    // The buttons sit inside the clickable row; without stopPropagation every delete would
    // also change the current pull.
    const picked: number[][] = []
    mount({ onSelectionChange: (s) => picked.push(s) })
    fireEvent.click(screen.getAllByTitle('Move up')[1])
    expect(picked).toEqual([[0]]) // only the move's own correction, not the row click
  })
})

describe('Selecting several pulls', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelector(`[data-pull-row="${i}"]`) as HTMLElement
  const five = { route: routeWith(5) }
  const selectSeveral = () => screen.getByRole('button', { name: 'Select several' })

  it('adds a pull with Ctrl+click, and takes it off with another', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(rowOf(container, 3), { ctrlKey: true })
    fireEvent.click(rowOf(container, 1), { ctrlKey: true })
    fireEvent.click(rowOf(container, 3), { ctrlKey: true })
    expect(asked).toEqual([[0, 3], [0, 3, 1], [0, 1]])
  })

  it('reads Cmd as Ctrl, for a Mac', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(rowOf(container, 2), { metaKey: true })
    expect(asked).toEqual([[0, 2]])
  })

  it('selects a range with Shift+click, from the current pull', () => {
    const { container, asked } = mountSelecting([0, 4], five)
    fireEvent.click(rowOf(container, 2), { shiftKey: true })
    expect(asked).toEqual([[0, 4, 3, 2]])
  })

  it('goes back to one pull on a plain click', () => {
    const { container, asked } = mountSelecting([0, 4], five)
    fireEvent.click(rowOf(container, 4))
    expect(asked).toEqual([[4]])
  })

  it('keeps a Shift+click from selecting the text between two rows, and leaves other presses alone', () => {
    const { container } = mountSelecting([0], five)
    // `fireEvent` answers false when a handler prevented the event's default.
    expect(fireEvent.mouseDown(rowOf(container, 2), { shiftKey: true })).toBe(false)
    expect(fireEvent.mouseDown(rowOf(container, 2))).toBe(true)
  })

  it('shows the current pull apart from the other selected ones', () => {
    const { container } = mountSelecting([2, 0], five)
    const [current, selected, neither] = [0, 2, 1].map((i) => rowOf(container, i))

    expect(current.className).toContain('border-gold-500')
    expect(current.className).toContain('bg-gold-500/10')
    expect(current.getAttribute('data-selected')).toBe('true')
    expect(current.getAttribute('aria-current')).toBe('true')

    expect(selected.className).toContain('border-gold-500')
    expect(selected.className).not.toContain('bg-gold-500/10')
    expect(selected.getAttribute('data-selected')).toBe('true')
    expect(selected.getAttribute('aria-current')).toBeNull()

    expect(neither.className).not.toContain('border-gold-500')
    expect(neither.getAttribute('data-selected')).toBeNull()
  })

  it('selects by plain clicks while Select several is on, for a reader with no keyboard', () => {
    const { container, asked } = mountSelecting([0], five)
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(selectSeveral())
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(rowOf(container, 3))
    fireEvent.click(rowOf(container, 0))
    expect(asked).toEqual([[0, 3], [3]])
  })

  it('still selects a range with Shift while Select several is on', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(selectSeveral())
    fireEvent.click(rowOf(container, 2), { shiftKey: true })
    expect(asked).toEqual([[0, 1, 2]])
  })

  it('keeps the selection when Select several is turned off, and the next click selects one pull', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(selectSeveral())
    fireEvent.click(rowOf(container, 3))
    fireEvent.click(selectSeveral())
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('false')
    expect(asked).toEqual([[0, 3]])
    expect(container.querySelectorAll('[data-pull-row][data-selected]')).toHaveLength(2)

    fireEvent.click(rowOf(container, 1))
    expect(asked.at(-1)).toEqual([1])
  })

  it.each([
    ['+ Pull', () => fireEvent.click(screen.getByText('+ Pull')), [5]],
    ['Move up', () => fireEvent.click(screen.getAllByTitle('Move up')[2]), [1]],
    ['Move down', () => fireEvent.click(screen.getAllByTitle('Move down')[2]), [3]],
    ['Delete', () => fireEvent.click(screen.getAllByText('Delete')[2]), [1]],
  ])('goes back to one pull after %s, which acts on one', (_name, press, left) => {
    const { asked } = mountSelecting([0, 4], five)
    press()
    expect(asked).toEqual([left])
  })

  it('says how in the reader’s language', () => {
    mountSelecting([0], five, renderFr)
    expect(screen.getByRole('button', { name: 'Sélectionner plusieurs' })).toBeDefined()
    expect(screen.getByText(/pull courant.*Ctrl\+clic et Shift\+clic/)).toBeDefined()
  })
})

describe('Pull menu', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelectorAll('ol > li')[i] as HTMLElement
  const openMenu = (container: HTMLElement, i: number) =>
    fireEvent.click(within(rowOf(container, i)).getByRole('button', { name: 'Pull actions' }))
  const { actions, listActions } = recorder()
  const panelOf = (route: Route, selection = [0]) => (
    <RoutePanel
      slug={SLUG}
      lookup={lookup}
      route={route}
      actions={actions}
      routeList={oneRoute}
      listActions={listActions}
      selection={selection}
      onSelectionChange={() => {}}
      hoveredPull={null}
      onHoverPull={() => {}}
      onFocusMob={() => {}}
      onHoverMob={() => {}}
      collab={offline}
      onJoinRoom={() => {}}
      onLeaveRoom={() => {}}
      onResumeRoom={() => {}}
      onSetIdentity={() => {}}
      pendingRoom={null}
    />
  )

  it('gives every pull a menu', () => {
    mount({ route: routeWith(3) })
    expect(screen.getAllByRole('button', { name: 'Pull actions' })).toHaveLength(3)
  })

  it('names each row by its pull, for the end-to-end suite to find', () => {
    const { container } = mount({ route: routeWith(3) })
    expect([...container.querySelectorAll('[data-pull-row]')].map((r) => r.getAttribute('data-pull-row'))).toEqual([
      '0',
      '1',
      '2',
    ])
  })

  it('opens on a right-click anywhere on the row, in place of the browser’s own menu', () => {
    const { container } = mount({ route: routeWith(3) })
    const row = rowOf(container, 1)
    const event = createEvent.contextMenu(row)
    fireEvent(row, event)
    expect(event.defaultPrevented).toBe(true)
    expect(within(row).getByTestId('pull-menu')).toBeDefined()
  })

  it('keeps one menu open at a time', () => {
    const { container } = mount({ route: routeWith(3) })
    openMenu(container, 0)
    openMenu(container, 2)
    expect(screen.getAllByTestId('pull-menu')).toHaveLength(1)
    expect(within(rowOf(container, 2)).getByTestId('pull-menu')).toBeDefined()
  })

  it('selects the pull its menu opens on, in place of the one selected', () => {
    const { container, asked } = mountSelecting([0], { route: routeWith(3) })
    openMenu(container, 2)
    expect(asked).toEqual([[2]])
    expect(within(rowOf(container, 2)).getByRole('button', { name: 'Merge up' })).toBeDefined()
  })

  it('asks for no other selection when it opens on the pull already selected', () => {
    const { container, asked } = mountSelecting([2], { route: routeWith(3) })
    openMenu(container, 2)
    expect(asked).toEqual([])
  })

  // The pull current afterwards is the one MDT selects (`Modules/Pulls.lua:330`, `339`, `402`):
  // the inserted pull, the merged pull — which sits where the upper of the two was — or the
  // cleared pull. Only that one: a row click on top would report the row's own index as well.
  it.each([
    ['Insert before', 'addPull(1)', 1],
    ['Insert after', 'addPull(2)', 2],
    ['Merge up', 'mergePull(1, 0)', 0],
    ['Merge down', 'mergePull(1, 2)', 1],
    ['Clear pull', 'clearPull(1)', 1],
  ])('%s on the second pull reaches the document and makes the right pull current', (entry, call, current) => {
    const picked: number[][] = []
    const { container, calls } = mount({
      route: routeWith(3),
      selection: [1],
      onSelectionChange: (s) => picked.push(s),
    })
    openMenu(container, 1)
    fireEvent.click(within(rowOf(container, 1)).getByRole('button', { name: entry }))
    expect(calls).toEqual([call])
    expect(picked).toEqual([[current]])
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  // The menu's index means a row only while the list stays as it was. A row removed without a press
  // outside (a keyboard click on its Delete fires none) or by a peer must not leave the menu to open
  // on whichever row next takes that place, and take focus from wherever the reader is typing.
  it('does not reopen on a new row once the list has changed under it', () => {
    const { container, rerender } = renderEn(panelOf(routeWith(3)))
    openMenu(container, 2)
    expect(screen.getAllByTestId('pull-menu')).toHaveLength(1)

    const name = screen.getByLabelText(/your name/i) as HTMLInputElement
    name.focus()
    expect(document.activeElement).toBe(name)

    rerender(panelOf(routeWith(2)))
    rerender(panelOf(routeWith(3)))

    expect(screen.queryByTestId('pull-menu')).toBeNull()
    expect(document.activeElement).toBe(name)
  })

  // A move deletes a pull and inserts it elsewhere in one transaction: the number of pulls stays,
  // and the menu's index now names another row than the ones selected.
  it('closes the menu of several when the pulls come back in another order', () => {
    const route = routeWith(4)
    const { container, rerender } = renderEn(panelOf(route, [2, 3]))
    openMenu(container, 2)
    expect(screen.getAllByTestId('pull-menu')).toHaveLength(1)

    rerender(panelOf({ ...route, pulls: [...route.pulls.slice(1), route.pulls[0]] }, [2, 3]))

    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  // Every document update hands the panel a new `pulls` array, a peer's drawing included: the
  // menu closes on what the rows hold, not on the array being another one.
  it('keeps the menu open when the pulls come back equal, in objects built anew', () => {
    const route = routeWith(4)
    const { container, rerender } = renderEn(panelOf(route, [2, 3]))
    openMenu(container, 2)

    rerender(panelOf({ ...route, pulls: structuredClone(route.pulls) }, [2, 3]))

    expect(screen.getAllByTestId('pull-menu')).toHaveLength(1)
  })
})

describe('The menu of several pulls', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelector(`[data-pull-row="${i}"]`) as HTMLElement
  const openMenu = (container: HTMLElement, i: number) =>
    fireEvent.click(within(rowOf(container, i)).getByRole('button', { name: 'Pull actions' }))
  // Scoped to the menu: every row carries a *Delete* button of its own.
  const entry = (name: string) => within(screen.getByTestId('pull-menu')).getByRole('button', { name })
  const five = { route: routeWith(5) }

  // Pulls 7, 3, 1 and 5 selected in that order, the menu open on 3: the clicked pull (3), the
  // current one (5), the highest (7) and the lowest (1) all differ, so each result tells which of
  // them the panel acted on.
  it.each([
    ['Insert before', 'addPull(3)', 3],
    ['Insert after', 'addPull(4)', 4],
    ['Merge', 'mergePulls([7,1,5], 3)', 2],
    ['Clear pulls', 'clearPulls([7,3,1,5])', 5],
    ['Delete', 'removePulls([7,3,1,5])', 1],
  ])('%s acts on the selection and leaves one pull selected', (name, call, left) => {
    const { container, calls, asked } = mountSelecting([7, 3, 1, 5], { route: routeWith(8) })
    openMenu(container, 3)
    fireEvent.click(entry(name))
    expect(calls).toEqual([call])
    expect(asked).toEqual([[left]])
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('takes in the pull a right-click opens it on, when several are selected already', () => {
    const { container, calls, asked } = mountSelecting([1, 4], five)
    fireEvent.contextMenu(rowOf(container, 3))
    expect(asked).toEqual([[1, 4, 3]])
    fireEvent.click(entry('Merge'))
    expect(calls).toEqual(['mergePulls([1,4], 3)'])
    expect(asked.at(-1)).toEqual([2])
  })

  it('turns Select several off once an entry is chosen, and not before', () => {
    const { container } = mountSelecting([0], five)
    const selectSeveral = screen.getByRole('button', { name: 'Select several' })
    fireEvent.click(selectSeveral)
    fireEvent.click(rowOf(container, 1))
    openMenu(container, 1)
    expect(selectSeveral.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(entry('Merge'))
    expect(selectSeveral.getAttribute('aria-pressed')).toBe('false')
  })
})

describe('Pull briefing', () => {
  it('stays closed until asked', () => {
    const { container } = mount()
    expect(container.textContent).toContain('▸ Briefing')
    expect(container.textContent).not.toContain('▾ Hide')
  })

  it('opens on one pull at a time', () => {
    const { container } = mount()
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    expect(container.textContent).toContain('▾ Hide')
    expect(screen.getAllByText('▸ Briefing')).toHaveLength(1)
  })

  it('closes again', () => {
    const { container } = mount()
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    fireEvent.click(screen.getByText('▾ Hide'))
    expect(container.textContent).not.toContain('▾ Hide')
  })

  /**
   * A pull holding Ula'tek's Chosen, whose Toxic Surge is the repo's `tag: frontal`. A frontal
   * is positional and the whole group has to react to it, which is why it earns briefing space
   * where `dodge` and `soak` do not.
   */
  const frontalRoute: Route = {
    ...emptyRoute(SLUG, MDT_INDEX, 'Frontal route'),
    pulls: [{ color: nextColor(0), clones: [{ enemyIdx: 8, cloneIdx: 1 }] }],
  }

  it('names the frontals of a pull', () => {
    const { container } = mount({ route: frontalRoute })
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    expect(container.textContent).toContain('frontal: Toxic Surge')
  })

  it('leaves the frontal line out when the pull has none', () => {
    const { container } = mount()
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    expect(container.textContent).not.toContain('frontal:')
  })

  it('reports the mob a briefing line is hovered over', () => {
    const hovered: number[] = []
    const { container } = mount({ onHoverMob: (id: number) => hovered.push(id) })
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    const line = container.querySelector('[data-mob]')!
    fireEvent.mouseEnter(line)
    expect(hovered.map((idx) => lookup.enemyByIdx.get(idx)!.id)).toEqual([Number(line.getAttribute('data-mob'))])
  })

  it('gives each entry of a mob MDT lists twice a line of its own', () => {
    const { dungeon, first, second } = listedTwice(lookup.dungeon)
    registerDungeon({ ...dungeon, slug: 'listed-twice' })
    const clones = [first, second].map((e) => ({ enemyIdx: e.mdtIdx, cloneIdx: e.clones[0].mdtIdx }))
    const hovered: number[] = []
    const { container } = mount({
      lookup: getLookup('listed-twice')!,
      route: { ...emptyRoute(SLUG, MDT_INDEX), pulls: [{ color: nextColor(0), clones }] },
      onHoverMob: (idx: number) => hovered.push(idx),
    })
    fireEvent.click(screen.getByText('▸ Briefing'))
    const lines = [...container.querySelectorAll('[data-mob]')]
    // The heavier entry first, as in any pull.
    expect(lines.map((l) => l.querySelector('span')!.textContent)).toEqual([`1× ${second.name}`, `1× ${first.name}`])
    lines.forEach((line) => fireEvent.mouseEnter(line))
    expect(hovered).toEqual([second.mdtIdx, first.mdtIdx])
  })

  it('focuses the mob when a briefing line is clicked', () => {
    const focused: number[] = []
    const { container } = mount({ onFocusMob: (id: number) => focused.push(id) })
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    const line = container.querySelector('ol > li > div:nth-of-type(2) > div')!
    fireEvent.click(line)
    expect(focused).toHaveLength(1)
    expect(typeof focused[0]).toBe('number')
  })
})

describe('Import', () => {
  const mdt = (route: Route) => encodeMdtString(routeToLua(route))

  it('disables the button while the field is empty', () => {
    mount()
    expect(screen.getByText('Import').closest('button')!.disabled).toBe(true)
  })

  it('adds a pasted route to the list', () => {
    const { calls } = mount()
    const text = mdt(routeWith(1))
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string/), { target: { value: text } })
    fireEvent.click(screen.getByText('Import'))
    expect(calls.some((c) => c.startsWith('add('))).toBe(true)
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(false)
  })

  it('replaces the shared route with a pasted one during a session, for everyone', () => {
    const { calls } = mount({ collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true } })
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string/), { target: { value: mdt(routeWith(1)) } })
    fireEvent.click(screen.getByText('Import'))
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(true)
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })

  it('translates a codec error into a sentence instead of leaking it raw', () => {
    const { actions, listActions } = recorder()
    renderEn(
      <RoutePanel
        slug={SLUG}
        lookup={lookup}
        route={routeWith(1)}
        actions={actions}
        routeList={oneRoute}
        listActions={{
          ...listActions,
          add: () => {
            throw new (class extends Error {})('boom')
          },
        }}
        selection={[0]}
        onSelectionChange={() => {}}
        hoveredPull={null}
        onHoverPull={() => {}}
        onFocusMob={() => {}}
        onHoverMob={() => {}}
        collab={offline}
        onJoinRoom={() => {}}
        onLeaveRoom={() => {}}
        onResumeRoom={() => {}}
        onSetIdentity={() => {}}
        pendingRoom={null}
      />,
    )
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string/), { target: { value: mdt(routeWith(1)) } })
    fireEvent.click(screen.getByText('Import'))
    expect(screen.getByText('boom')).toBeDefined()
  })

  /**
   * The user-facing half of the guard in `importRoute`. Pasting another dungeon's string used
   * to be accepted, filling pulls with references that land on entirely different mobs; the
   * panel now has to say which dungeon it was for, or the refusal is a dead end. The guard hands
   * over the dungeon's slug, and the panel names it in the reader's language. Outside a session, another
   * dungeon's route is offered in the import list instead (`RouteImportDialog`); the refusal is a session's.
   */
  const importForeign = (render: typeof renderEn, placeholder: RegExp, button: string) => {
    const { actions, listActions } = recorder()
    render(
      <RoutePanel
        slug={SLUG}
        lookup={lookup}
        route={routeWith(1)}
        actions={{
          ...actions,
          importRoute: () => {
            throw new MdtUserError('wrongDungeon', { slug: 'murder-row' })
          },
        }}
        routeList={oneRoute}
        listActions={listActions}
        selection={[0]}
        onSelectionChange={() => {}}
        hoveredPull={null}
        onHoverPull={() => {}}
        onFocusMob={() => {}}
        onHoverMob={() => {}}
        collab={{ ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true }}
        onJoinRoom={() => {}}
        onLeaveRoom={() => {}}
        onResumeRoom={() => {}}
        onSetIdentity={() => {}}
        pendingRoom={null}
      />,
    )
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: mdt(routeWith(1)) } })
    fireEvent.click(screen.getByText(button))
  }

  it('names the dungeon when a session’s import is for a different one', () => {
    importForeign(renderEn, /Paste an MDT string/, 'Import')
    expect(screen.getByText(/This route is for Murder Row\./)).toBeDefined()
  })

  it('names that dungeon in the reader’s language', () => {
    importForeign(renderFr, /Colle ici une string MDT/, 'Importer')
    expect(screen.getByText(/Cette route concerne Allée du meurtre\./)).toBeDefined()
  })

  it('clears the route', () => {
    const { calls } = mount()
    fireEvent.click(screen.getByText('Clear'))
    expect(calls).toContain('reset()')
  })
})

describe('Export', () => {
  it('copies a re-importable MDT string to the clipboard', async () => {
    const written: string[] = []
    vi.stubGlobal('navigator', {
      clipboard: { writeText: async (s: string) => void written.push(s) },
    })

    mount()
    fireEvent.click(screen.getByText('Copy MDT string'))
    await screen.findByText(/MDT string copied/)

    expect(written).toHaveLength(1)
    expect(written[0].startsWith('!~MDT2~')).toBe(true)
    vi.unstubAllGlobals()
  })

  it('carries the uid the document gives the route, for MDT to recognise it by', async () => {
    const written = clipboard()
    mount()
    fireEvent.click(screen.getByText('Copy MDT string'))
    await screen.findByText(/MDT string copied/)
    expect(uidOf(written[0])).toBe(GIVEN_UID)
    vi.unstubAllGlobals()
  })

  it('copies the route without a uid when the document gives none, to a guest still alone', async () => {
    const written = clipboard()
    mount({ actions: { ...recorder().actions, ensureUid: () => undefined } })
    fireEvent.click(screen.getByText('Copy MDT string'))
    await screen.findByText(/MDT string copied/)
    expect(decodeMdtString(written[0]).table.has('uid')).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('Copying several routes', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  beforeAll(() => loadDungeon(OTHER, 'en'))

  /** A route as the app stores it, with a pack of its dungeon in its one pull, so it is worth sharing. */
  const storedRoute = (slug: string, mdtIndex: number, name: string) => {
    const pack = [...getLookup(slug)!.packs.values()][0]
    return encodeMdtString(
      routeToLua({ ...emptyRoute(slug, mdtIndex, name), pulls: [{ color: nextColor(0), clones: pack.members }] }),
    )
  }
  const mine: RouteList = { entries: [{ id: 'aaaaaaaa', name: 'Mine' }], current: 'aaaaaaaa', locked: false }
  const dialog = () => screen.getByRole('dialog', { name: 'Copy several routes' })
  const box = (name: RegExp) => within(dialog()).getByRole('checkbox', { name }) as HTMLInputElement

  beforeEach(() => {
    localStorage.clear()
    writeRouteString(SLUG, 'aaaaaaaa', storedRoute(SLUG, MDT_INDEX, 'Mine'))
    writeRouteString(SLUG, 'bbbbbbbb', encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Untouched'))))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa', 'bbbbbbbb'] })
    writeRouteString(OTHER, 'cccccccc', storedRoute(OTHER, OTHER_INDEX, 'Theirs'))
    writeIndex(OTHER, { current: 'cccccccc', order: ['cccccccc'] })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('lists the season’s routes worth sharing from storage, the open one ticked', () => {
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    expect(box(/^Mine ·/).checked).toBe(true)
    expect(box(/^Theirs ·/).checked).toBe(false)
    expect(within(dialog()).queryByRole('checkbox', { name: /^Untouched/ })).toBeNull()
    expect(box(/^Murder Row \(0\/1\)$/)).toBeDefined()
  })

  it('copies the ticked routes as one string the import reads back, and says so', async () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(box(/^Theirs ·/))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (2)' }))
    await screen.findByText('2 routes copied as one MDT string. Paste it into MDT in game (Import).')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written).toHaveLength(1)
    const read = decodeRoutes(written[0])
    expect(read.batch).toBe(true)
    expect(read.routes.map((r) => [r.slug, r.name])).toEqual([
      [SLUG, 'Mine'],
      [OTHER, 'Theirs'],
    ])
  })

  it('copies a lone route as a single-route MDT2 string, the stored one, with the single copy’s message', async () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText(/MDT string copied/)
    expect(written).toEqual([readRouteString(SLUG, 'aaaaaaaa')])
  })

  it('gives each ticked route a uid of its own, kept in storage for the next export', async () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(box(/^Theirs ·/))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (2)' }))
    await screen.findByText(/2 routes copied/)
    const uids = decodeRoutes(written[0]).routes.map((r) => r.uid)
    for (const uid of uids) expect(uid).toMatch(/^[a-zA-Z0-9()]{11}$/)
    expect(new Set(uids).size).toBe(2)
    expect([readRouteString(SLUG, 'aaaaaaaa'), readRouteString(OTHER, 'cccccccc')].map((mdt) => uidOf(mdt!))).toEqual(uids)
  })

  it('has the document give the open route its uid, and only that one', async () => {
    const written = clipboard()
    const { calls } = mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(box(/^Mine ·/))
    fireEvent.click(box(/^Theirs ·/))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText(/MDT string copied/)
    expect(calls).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await waitFor(() => expect(written).toHaveLength(2))
    expect(calls).toEqual(['ensureUid()'])
    expect(uidOf(written[1])).toBe(GIVEN_UID)
  })

  it('leaves the room’s route alone when a guest copies their own, the one they had open included', async () => {
    const written = clipboard()
    const guest: CollabState = { ...offline, status: 'connected', room: 'ABC123', peers: peersOf(2), synced: true, mode: 'guest' }
    const { calls } = mount({ routeList: { ...mine, locked: true }, collab: guest })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(box(/^Mine ·/))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText(/MDT string copied/)
    expect(calls).toEqual([])
    expect(uidOf(written[0])).toMatch(/^[a-zA-Z0-9()]{11}$/)
    expect(uidOf(readRouteString(SLUG, 'aaaaaaaa')!)).toBe(uidOf(written[0]))
  })

  it('starts a guest with nothing ticked: the route on screen is the room’s', () => {
    const guest: CollabState = { ...offline, status: 'connected', room: 'ABC123', peers: peersOf(2), synced: true, mode: 'guest' }
    mount({ routeList: { ...mine, locked: true }, collab: guest })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    expect(box(/^Mine ·/).checked).toBe(false)
    expect((within(dialog()).getByRole('button', { name: 'Copy (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('closes on Cancel, copying nothing', () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written).toEqual([])
  })

  it('reports a refused clipboard write', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: async () => {
          throw new Error('denied')
        },
      },
    })
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText('denied')
  })
})

describe('Collaborative session', () => {
  it('offers to open or join one while offline', () => {
    mount()
    expect(screen.getByText('EDIT TOGETHER')).toBeDefined()
    expect(screen.getByText('Open a session with this route')).toBeDefined()
  })

  it('says that joining leaves the reader’s own routes as they are', () => {
    mount()
    expect(screen.getByText(/leaves your own routes as they are/)).toBeDefined()
  })

  it('opens a session with a six-character code, as host', () => {
    const joined: [string, string][] = []
    mount({ onJoinRoom: (room: string, mode: string) => joined.push([room, mode]) })
    fireEvent.click(screen.getByText('Open a session with this route'))
    expect(joined).toHaveLength(1)
    expect(joined[0][0]).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    expect(joined[0][1]).toBe('host')
  })

  it('refuses to join on a code too short to be real', () => {
    mount()
    const join = screen.getByText('Join').closest('button')!
    expect(join.disabled).toBe(true)

    fireEvent.change(screen.getByPlaceholderText('CODE'), { target: { value: 'abc' } })
    expect(join.disabled).toBe(true)
  })

  it('uppercases the typed code and joins as guest', () => {
    const joined: [string, string][] = []
    mount({ onJoinRoom: (room: string, mode: string) => joined.push([room, mode]) })
    fireEvent.change(screen.getByPlaceholderText('CODE'), { target: { value: 'ab3k9z' } })
    expect(screen.getByDisplayValue('AB3K9Z')).toBeDefined()

    fireEvent.click(screen.getByText('Join'))
    expect(joined).toEqual([['AB3K9Z', 'guest']])
  })

  it('shows the room, the peer count and the identity once connected', () => {
    // `status` and `synced` are independent — a connected socket that hasn't synced is the
    // very state this task's `synced` field exists to name. This fixture just isn't that case:
    // it stands for the ordinary run of a session that reached the room and heard back.
    const connected: CollabState = {
      status: 'connected',
      room: 'AB3K9Z',
      peers: peersOf(3),
      identity: 'Player-1234',
      synced: true,
      mode: 'guest',
    }
    const { container } = mount({ collab: connected })
    const section = within(container.querySelector('.border-threat-low\\/40') as HTMLElement)
    expect(section.getByText('SHARED SESSION')).toBeDefined()
    expect(section.getByText('AB3K9Z')).toBeDefined()
    expect(section.getByText('3 connected')).toBeDefined()
    expect((section.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('Player-1234')
  })

  it('says it is connecting before the peers answer', () => {
    const { container } = mount({
      collab: {
        status: 'connecting',
        room: 'AB3K9Z',
        peers: [],
        identity: 'Player-1234',
        synced: false,
        mode: 'guest',
      },
    })
    expect(container.textContent).toContain('connecting…')
  })

  it('leaves the session', () => {
    let left = false
    mount({
      collab: {
        status: 'connected',
        room: 'AB3K9Z',
        peers: peersOf(2),
        identity: 'Player-1234',
        synced: true,
        mode: 'guest',
      },
      onLeaveRoom: () => {
        left = true
      },
    })
    fireEvent.click(screen.getByText('Leave'))
    expect(left).toBe(true)
  })
})

describe('A paused session', () => {
  it('says so, rather than looking like a session still going', () => {
    mount({ collab: { ...offline, status: 'paused', room: 'ABCDEF' } })
    expect(screen.getByText(/paused/i)).toBeDefined()
  })

  it('offers the way back', () => {
    const onResumeRoom = vi.fn()
    mount({ collab: { ...offline, status: 'paused', room: 'ABCDEF' }, onResumeRoom })
    fireEvent.click(screen.getByRole('button', { name: /return to the room/i }))
    expect(onResumeRoom).toHaveBeenCalled()
  })

  it('offers nothing to come back from while the session is live', () => {
    mount({
      collab: { ...offline, status: 'connected', room: 'ABCDEF', peers: peersOf(1) },
    })
    expect(screen.queryByRole('button', { name: /return to the room/i })).toBeNull()
  })
})

describe('Awaiting the room’s route', () => {
  // A guest whose document has joined the room but not yet received anything: an empty route
  // (nothing has arrived) mounted with `synced: false` (the provider hasn't caught up). That
  // pairing is exactly the ambiguity this task removes — but only for a guest. A host's
  // document already is the room's, so the same pairing on a host must never read as the same
  // ambiguity, however empty its route happens to be.
  const connected = (mode: 'host' | 'guest', synced: boolean): CollabState => ({
    status: 'connected',
    room: 'AB3K9Z',
    peers: peersOf(2),
    identity: 'Player-1234',
    synced,
    mode,
  })

  it('tells a guest the room’s route is on its way rather than showing an empty one', () => {
    mount({ route: emptyRoute(SLUG, MDT_INDEX), collab: connected('guest', false) })
    expect(screen.getByText(/fetching the room/i)).toBeDefined()
  })

  it('shows the route once it has arrived', () => {
    mount({ route: routeWith(2), collab: connected('guest', true) })
    expect(screen.queryByText(/fetching the room/i)).toBeNull()
  })

  it('does not tell a host holding its own empty route that one is coming', () => {
    // The real distinction is `mode`, not how many clones the route happens to hold: a host
    // with nothing pulled yet — a normal way to start a session — must not be told a route is
    // on its way, because there is nothing to fetch. Its document is the room.
    mount({ route: emptyRoute(SLUG, MDT_INDEX), collab: connected('host', false) })
    expect(screen.queryByText(/fetching the room/i)).toBeNull()
  })

  it('goes quiet when a guest loses the relay over a route it already holds', () => {
    // `y-websocket` resets `synced` when the socket drops, so a mid-session outage would
    // otherwise announce a fetch above the route already on screen. What is coming then is a
    // reconnection, and the notice on the map is what says so.
    mount({ route: routeWith(2), collab: connected('guest', false) })
    expect(screen.queryByText(/fetching the room/i)).toBeNull()
  })

  it('stays quiet during a pause, even for a guest with nothing pulled yet', () => {
    // A pause also sets `synced: false`, because the socket really is closed — but a pause is
    // a decision, not a failure, and there is nothing in flight to report.
    mount({
      route: emptyRoute(SLUG, MDT_INDEX),
      collab: { ...connected('guest', false), status: 'paused' },
    })
    expect(screen.queryByText(/fetching the room/i)).toBeNull()
  })
})

describe('Choosing a name', () => {
  it('refuses to open or join a session until a name is given', () => {
    mount({ collab: { ...offline, identity: null } })
    fireEvent.change(screen.getByPlaceholderText('CODE'), { target: { value: 'AB3K9Z' } })
    expect(screen.getByRole('button', { name: /open a session/i }).closest('button')!.disabled).toBe(true)
    expect(screen.getByRole('button', { name: /^join$/i }).closest('button')!.disabled).toBe(true)
  })

  it('offers the name already remembered', () => {
    mount({ collab: { ...offline, identity: 'Rwl' } })
    expect((screen.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('Rwl')
  })

  it('reports a name as it is typed', () => {
    const onSetIdentity = vi.fn()
    mount({ collab: { ...offline, identity: null }, onSetIdentity })
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'R' } })
    expect(onSetIdentity).toHaveBeenCalledWith('R')
  })

  it('still offers the name while a session is open, so it can be changed', () => {
    const connected: CollabState = {
      status: 'connected',
      room: 'AB3K9Z',
      peers: peersOf(1),
      identity: 'Rwl',
      synced: true,
      mode: 'host',
    }
    mount({ collab: connected })
    expect((screen.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('Rwl')
  })

  it('keeps the space while a multi-word name is typed one character at a time', () => {
    // `setIdentity` (`useRouteDoc.ts`) trims on every call and the trimmed value comes
    // straight back down as `collab.identity` — this mirrors that round trip, the same way a
    // real session does through `useRouteDoc`, rather than a recorder that never echoes back.
    let identity: string | null = null
    const onSetIdentity = (name: string) => {
      identity = name.trim()
      rerender(renderPanel())
    }
    const { actions, listActions } = recorder()
    const renderPanel = () => (
      <RoutePanel
        slug={SLUG}
        lookup={lookup}
        route={routeWith(2)}
        actions={actions}
        routeList={oneRoute}
        listActions={listActions}
        selection={[0]}
        onSelectionChange={() => {}}
        hoveredPull={null}
        onHoverPull={() => {}}
        onFocusMob={() => {}}
        onHoverMob={() => {}}
        collab={{ ...offline, identity }}
        onJoinRoom={() => {}}
        onLeaveRoom={() => {}}
        onResumeRoom={() => {}}
        onSetIdentity={onSetIdentity}
        pendingRoom={null}
      />
    )
    const { rerender } = renderEn(renderPanel())

    // Each keystroke appends to the field's own current value, exactly as a real keypress
    // would land after whatever the previous render left on screen — reusing a string tracked
    // separately in the test would silently paper over the bug this pins.
    const input = screen.getByLabelText(/your name/i) as HTMLInputElement
    for (const ch of 'AB CD') {
      fireEvent.change(input, { target: { value: input.value + ch } })
    }

    expect((screen.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('AB CD')
  })
})

describe('Traps in the briefing', () => {
  it('renders them as markdown, exactly as the codex card does', () => {
    const { container } = mount()
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    // Any pull holding a mob with a written trap will do; the emphasis is what is under test.
    const traps = [...container.querySelectorAll('.text-threat-lethal')].map((el) => el.innerHTML)
    expect(traps.length, 'the opened briefing lists no trap').toBeGreaterThan(0)
    expect(traps.some((html) => html.includes('<strong>'))).toBe(true)
  })

  it('gives their damage at the level of the page', () => {
    const chieftain = lookup.enemyById.get(270_306)!
    const clones = [{ enemyIdx: chieftain.mdtIdx, cloneIdx: chieftain.clones[0].mdtIdx }]
    const { container } = mount(
      { route: { ...emptyRoute(SLUG, MDT_INDEX), pulls: [{ color: nextColor(0), clones }] } },
      (ui) => renderEn(<KeyLevelProvider level={12}>{ui}</KeyLevelProvider>),
    )
    fireEvent.click(screen.getAllByText('▸ Briefing')[0])
    // Its trap quotes Dismember at 581k: 581,000 × 1.2 × 1.07^9 × 1.1^2 = 1,550,946
    expect(container.querySelector('.text-threat-lethal')!.textContent).toContain('1.55M')
  })
})

describe('sessionLink', () => {
  it('puts the room inside the hash, where a static host can still route it', () => {
    expect(sessionLink('altar-of-fangs', 'ABC123')).toBe(
      `${location.origin}${location.pathname}#/d/altar-of-fangs/route?room=ABC123`,
    )
  })
})

describe('routeLink', () => {
  it('carries the origin, the host’s own path, the dungeon and the payload', () => {
    const link = routeLink('altar-of-fangs', 'ABC')
    expect(link.startsWith(`${location.origin}${location.pathname}`)).toBe(true)
    expect(link).toContain('#/d/altar-of-fangs/route?route=')
  })

  it('encodes the payload, so an MDT string survives being a query value', () => {
    // MDT strings are base64-ish: `+`, `/` and `=` all mean something else inside a URL.
    const payload = 'a+b/c=d&e?f'
    const link = routeLink('altar-of-fangs', payload)
    expect(new URLSearchParams(link.split('?')[1]).get('route')).toBe(payload)
  })

  it('round-trips a real MDT export unchanged', () => {
    const real = encodeMdtString(routeToLua(routeWith(3)))
    const link = routeLink('altar-of-fangs', real)
    expect(new URLSearchParams(link.split('?')[1]).get('route')).toBe(real)
  })
})

/** Records what the panel put on the clipboard, which is the only observable of a copy. */
const clipboard = () => {
  const written: string[] = []
  vi.stubGlobal('navigator', { clipboard: { writeText: async (s: string) => void written.push(s) } })
  return written
}

/** The uid a string carries. */
const uidOf = (mdt: string) => decodeMdtString(mdt).table.get('uid')

describe('Copying a link to the route', () => {
  it('carries the uid the document gives the route, as the string does', async () => {
    const written = clipboard()
    mount()
    fireEvent.click(screen.getByText('Copy a link to this route'))
    await screen.findByText('Link copied.')
    expect(uidOf(new URLSearchParams(written[0].split('?')[1]).get('route')!)).toBe(GIVEN_UID)
  })

  it('writes a link carrying this route to the clipboard', async () => {
    const written = clipboard()
    mount()
    fireEvent.click(screen.getByText('Copy a link to this route'))
    await screen.findByText('Link copied.')
    expect(written).toHaveLength(1)
    expect(written[0]).toContain('#/d/altar-of-fangs/route?route=')
  })

  it('copies a link that imports back to the same pulls', async () => {
    const written = clipboard()
    mount({ route: routeWith(3) })
    fireEvent.click(screen.getByText('Copy a link to this route'))
    await screen.findByText('Link copied.')

    const payload = new URLSearchParams(written[0].split('?')[1]).get('route')!
    expect(luaToRoute(decodeMdtString(payload).table).pulls).toHaveLength(3)
  })

  it('says nothing about length for a route that fits anywhere', async () => {
    clipboard()
    mount({ route: routeWith(3) })
    fireEvent.click(screen.getByText('Copy a link to this route'))
    expect(await screen.findByText('Link copied.')).toBeDefined()
    expect(screen.queryByText(/too long/)).toBeNull()
  })

  it('still copies an over-long link, and says how long it is', async () => {
    // Drawing is what overflows, not routing. Measured: every clone in the dungeon in one pull
    // is a 416-character link, while thirty freehand strokes reach about 3860 — which is why a
    // route of pulls alone cannot exercise this branch, however large it is.
    const written = clipboard()
    mount({ route: drawnRoute(30) })
    fireEvent.click(screen.getByText('Copy a link to this route'))

    const link = written[0]
    expect(link.length).toBeGreaterThan(LINK_LIMIT)
    expect(await screen.findByText(/too long for a Discord message/)).toBeDefined()
    // The length is in the sentence: "too long" without a number is not actionable.
    expect(screen.getByText(new RegExp(String(link.length)))).toBeDefined()
  })
})

describe('briefingLink', () => {
  it('is the route’s link but for its path', () => {
    const payload = 'a+b/c=d&e?f'
    expect(briefingLink('altar-of-fangs', payload)).toBe(
      routeLink('altar-of-fangs', payload).replace('/route?route=', '/route/briefing?route='),
    )
  })

  it('round-trips a real MDT export unchanged', () => {
    const real = encodeMdtString(routeToLua(routeWith(3)))
    const link = briefingLink('altar-of-fangs', real)
    expect(link).toContain('#/d/altar-of-fangs/route/briefing?route=')
    expect(new URLSearchParams(link.split('?')[1]).get('route')).toBe(real)
  })
})

describe('The way to the briefing', () => {
  it('links the pull list’s heading to the route’s briefing, beside Select several', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe('/d/altar-of-fangs/route/briefing')
    expect(screen.getByRole('button', { name: 'Select several' })).toBeDefined()
  })

  it('links back to the map from the briefing', () => {
    mount({ view: 'briefing' })
    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('href')).toBe('/d/altar-of-fangs/route')
    expect(screen.queryByRole('link', { name: 'Briefing' })).toBeNull()
  })

  it('keeps the room the address carries, on the way to the briefing and back', () => {
    mount({}, renderAt('/d/altar-of-fangs/route?room=ABC123'))
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe(
      '/d/altar-of-fangs/route/briefing?room=ABC123',
    )
    cleanup()
    mount({ view: 'briefing' }, renderAt('/d/altar-of-fangs/route/briefing?room=ABC123'))
    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('href')).toBe('/d/altar-of-fangs/route?room=ABC123')
  })

  it('carries nothing else of the query: a route to import and a tip to focus belong to the arrival', () => {
    mount({}, renderAt('/d/altar-of-fangs/route?room=ABC123&route=!abc&focus=1'))
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe(
      '/d/altar-of-fangs/route/briefing?room=ABC123',
    )
    cleanup()
    mount({}, renderAt('/d/altar-of-fangs/route?route=!abc'))
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe('/d/altar-of-fangs/route/briefing')
  })

  it('names both in French', () => {
    mount({}, renderFr)
    expect(screen.getByRole('link', { name: 'Briefing' })).toBeDefined()
    cleanup()
    mount({ view: 'briefing' }, renderFr)
    expect(screen.getByRole('link', { name: 'Carte' })).toBeDefined()
  })

  it('leaves each pull its own briefing to unfold, in either view', () => {
    mount()
    expect(screen.getAllByText('▸ Briefing')).toHaveLength(2)
    cleanup()
    mount({ view: 'briefing' })
    expect(screen.getAllByText('▸ Briefing')).toHaveLength(2)
  })
})

describe('Copying a link to the briefing', () => {
  it('names the route on the map, and the briefing on the briefing', () => {
    mount()
    expect(screen.getByText('Copy a link to this route')).toBeDefined()
    expect(screen.queryByText('Copy a link to this briefing')).toBeNull()
    cleanup()
    mount({ view: 'briefing' })
    expect(screen.getByText('Copy a link to this briefing')).toBeDefined()
    expect(screen.queryByText('Copy a link to this route')).toBeNull()
  })

  it('copies the briefing’s address, carrying the route under the uid the document gives it', async () => {
    const written = clipboard()
    mount({ view: 'briefing', route: routeWith(3) })
    fireEvent.click(screen.getByText('Copy a link to this briefing'))
    await screen.findByText('Link copied.')
    expect(written).toHaveLength(1)
    expect(written[0]).toContain('#/d/altar-of-fangs/route/briefing?route=')
    const payload = new URLSearchParams(written[0].split('?')[1]).get('route')!
    expect(uidOf(payload)).toBe(GIVEN_UID)
    expect(luaToRoute(decodeMdtString(payload).table).pulls).toHaveLength(3)
  })

  it('still copies an over-long link, and says how long it is', async () => {
    const written = clipboard()
    mount({ view: 'briefing', route: drawnRoute(30) })
    fireEvent.click(screen.getByText('Copy a link to this briefing'))
    expect(written[0].length).toBeGreaterThan(LINK_LIMIT)
    expect(await screen.findByText(/too long for a Discord message/)).toBeDefined()
    expect(screen.getByText(new RegExp(String(written[0].length)))).toBeDefined()
  })

  it('names the briefing in French', () => {
    mount({ view: 'briefing' }, renderFr)
    expect(screen.getByText('Copier un lien vers ce briefing')).toBeDefined()
  })
})

describe('An invitation carried by a link', () => {
  it("names the room and says the reader's routes stay as they are", () => {
    const { container } = mount({ pendingRoom: 'ABC123' })
    expect(container.textContent).toContain('ABC123')
    expect(container.textContent).toMatch(/stay as they are/i)
  })

  it('joins nothing until the invitation is accepted', () => {
    const onJoinRoom = vi.fn()
    mount({ pendingRoom: 'ABC123', onJoinRoom })
    expect(onJoinRoom).not.toHaveBeenCalled()
  })

  it('joins as a guest once accepted', () => {
    const onJoinRoom = vi.fn()
    mount({ collab: { ...offline, identity: 'Rwl' }, pendingRoom: 'ABC123', onJoinRoom })
    fireEvent.click(screen.getByRole('button', { name: /join room abc123/i }))
    expect(onJoinRoom).toHaveBeenCalledWith('ABC123', 'guest')
  })

  it('refuses to join until a name is given, same as the other two entry points', () => {
    mount({ pendingRoom: 'ABC123', collab: { ...offline, identity: null } })
    expect(screen.getByRole('button', { name: /join room abc123/i }).closest('button')!.disabled).toBe(true)
  })

  it('offers a link to copy while a session is open', () => {
    const connected: CollabState = {
      status: 'connected',
      room: 'ABC123',
      peers: peersOf(1),
      identity: 'Player-1234',
      synced: true,
      mode: 'guest',
    }
    mount({ collab: connected })
    expect(screen.getByRole('button', { name: /copy the link/i })).toBeDefined()
  })

  it('reports a refused clipboard write instead of leaving it an unhandled rejection', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: async () => {
          throw new Error('denied')
        },
      },
    })
    try {
      const connected: CollabState = {
        status: 'connected',
        room: 'ABC123',
        peers: peersOf(1),
        identity: 'Player-1234',
        synced: true,
        mode: 'guest',
      }

      mount({ collab: connected })
      fireEvent.click(screen.getByRole('button', { name: /copy the link/i }))
      await screen.findByText('denied')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('The route list', () => {
  const twoRoutes: RouteList = {
    entries: [
      { id: 'a', name: 'Test route' },
      { id: 'b', name: 'Other route' },
    ],
    current: 'a',
    locked: false,
  }
  const openList = () => fireEvent.click(screen.getByRole('button', { name: 'Routes' }))

  it('sits beside the name, counting the routes', () => {
    mount({ routeList: twoRoutes })
    expect(screen.getByRole('button', { name: 'Routes' }).textContent).toContain('2')
  })

  it('opens a route chosen from it, on that route’s last pull', () => {
    const { calls, actions, listActions } = recorder()
    const pulls: number[][] = []
    mount({
      routeList: twoRoutes,
      actions,
      listActions: { ...listActions, open: (id) => (calls.push(`open("${id}")`), routeWith(3)) },
      onSelectionChange: (s) => pulls.push(s),
    })
    openList()
    fireEvent.click(within(screen.getByTestId('route-list')).getByRole('button', { name: 'Other route' }))
    expect(calls).toContain('open("b")')
    expect(pulls).toEqual([[2]])
  })

  // Scoped to the list: every pull row carries a *Delete* button of its own.
  const inList = (name: string) => within(screen.getByTestId('route-list')).getByRole('button', { name })

  it('creates, duplicates and deletes through the list’s actions', () => {
    const { calls } = mount({ routeList: twoRoutes })
    openList()
    fireEvent.click(inList('+ New route'))
    openList()
    fireEvent.click(inList('Duplicate'))
    openList()
    fireEvent.click(inList('Delete…'))
    fireEvent.click(inList('Delete'))
    expect(calls).toEqual(expect.arrayContaining(['create()', 'duplicate()', 'remove()']))
  })

  it('shows the message of a list action that refuses', () => {
    const { actions, listActions } = recorder()
    mount({
      routeList: twoRoutes,
      actions,
      listActions: {
        ...listActions,
        create: () => {
          throw new MdtUserError('wrongDungeon', { slug: 'murder-row' })
        },
      },
    })
    openList()
    fireEvent.click(inList('+ New route'))
    expect(screen.getByText(/This route is for Murder Row\./)).toBeDefined()
  })

  it('is frozen during a session', () => {
    mount({ routeList: { ...twoRoutes, locked: true } })
    expect((screen.getByRole('button', { name: 'Routes' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Keeping a copy of the room’s route', () => {
  const asGuest: CollabState = { ...offline, status: 'connected', room: 'ABC123', mode: 'guest', synced: true }

  it('is offered to a guest, and says what it kept', async () => {
    const { calls } = mount({ collab: asGuest })
    fireEvent.click(screen.getByRole('button', { name: 'Keep a copy' }))
    expect(calls).toContain('keepCopy()')
    expect(await screen.findByText('“Kept route” added to your routes.')).toBeDefined()
  })

  it('is not offered before the room’s route has arrived', () => {
    mount({
      collab: { ...asGuest, status: 'connecting', synced: false },
      route: emptyRoute(SLUG, MDT_INDEX),
    })
    expect(screen.queryByRole('button', { name: 'Keep a copy' })).toBeNull()
  })

  it('is offered to a paused guest, who holds the route though not synced', () => {
    mount({
      collab: { ...asGuest, status: 'paused', synced: false },
      route: emptyRoute(SLUG, MDT_INDEX),
    })
    expect(screen.getByRole('button', { name: 'Keep a copy' })).toBeDefined()
  })

  it('is not offered to a host, whose route is already its own', () => {
    mount({ collab: { ...asGuest, mode: 'host' } })
    expect(screen.queryByRole('button', { name: 'Keep a copy' })).toBeNull()
  })
})

describe('A route carried by a link', () => {
  const link = encodeMdtString(routeToLua(routeWith(1)))

  it('joins the list outside a session', () => {
    const { calls } = mount({ pendingRoute: link })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(calls.some((c) => c.startsWith('add('))).toBe(true)
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(false)
  })

  it('replaces the shared route during a session, for everyone', () => {
    const { calls } = mount({
      pendingRoute: link,
      collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(true)
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })
})

describe('Importing through the list', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  const inSession: CollabState = { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true }
  const mdt = (route: Route) => encodeMdtString(routeToLua(route))
  const here = (name: string, uid?: string) => mdt({ ...emptyRoute(SLUG, MDT_INDEX, name), ...(uid && { uid }) })
  const there = (name: string) => mdt(emptyRoute(OTHER, OTHER_INDEX, name))
  /** MDT's wrapper around routes this app wrote: the panel's wiring is under test here, not the codec. */
  const batchOf = (...routes: Route[]) =>
    encodeMdtString(
      new Map<string | number, LuaValue>([
        ['routeBatch', 1],
        ['routes', new Map(routes.map((r, i) => [i + 1, routeToLua(r)]))],
      ]),
    )
  const twoDungeons = () => batchOf(emptyRoute(SLUG, MDT_INDEX, 'Here'), emptyRoute(OTHER, OTHER_INDEX, 'There'))
  const paste = (text: string, button = 'Import') => {
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string|Colle ici une string MDT/), { target: { value: text } })
    fireEvent.click(screen.getByText(button))
  }
  const field = () => screen.getByPlaceholderText(/Paste an MDT string/) as HTMLTextAreaElement

  beforeEach(() => localStorage.clear())

  it('imports a route of this dungeon that matches nothing at once, as before', () => {
    const { calls } = mount()
    paste(here('Mine'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((c) => c.startsWith('add('))).toBe(true)
  })

  it('offers Replace for a route the reader already has', () => {
    writeRouteString(SLUG, 'aaaaaaaa', here('Stored', 'U'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa'] })
    const { calls } = mount()
    paste(here('Theirs', 'U'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Replace “Stored”' }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    expect(calls.find((c) => c.startsWith('importRoutes('))).toContain('"overwrite":true')
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })

  it('lists a route of another dungeon instead of refusing it', () => {
    const { calls } = mount()
    paste(there('There'))
    expect(screen.getByRole('heading', { level: 3, name: 'Murder Row' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(true)
  })

  it('lists every route of a batch, and empties the field once imported', () => {
    mount()
    paste(twoDungeons())
    expect(screen.getByText('This string holds 2 routes. Pick the ones to import.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field().value).toBe('')
  })

  it('keeps the pasted text when the list is cancelled', () => {
    const { calls } = mount()
    const text = twoDungeons()
    paste(text)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field().value).toBe(text)
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(false)
  })

  it('refuses a batch during a session, saying why', () => {
    const { calls } = mount({ collab: inSession })
    paste(twoDungeons())
    expect(screen.getByText(/This string carries several routes\. In a session/)).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(false)
  })

  it('reports every route, links the other dungeons and counts what stayed out', () => {
    const result: ImportResult = {
      opened: routeWith(3),
      outcomes: [
        { slug: SLUG, id: 'a', name: 'Here', replaced: 'Old here' },
        { slug: OTHER, id: 'b', name: 'There' },
        { slug: OTHER, id: 'c', name: 'Mine 2', copyOf: 'Mine' },
      ],
    }
    const { listActions } = recorder()
    const pulls: number[][] = []
    mount({ listActions: { ...listActions, importRoutes: () => result }, onSelectionChange: (s) => pulls.push(s) })
    paste(batchOf(emptyRoute(SLUG, MDT_INDEX, 'Here'), emptyRoute(OTHER, OTHER_INDEX, 'There'), emptyRoute(OTHER, OTHER_INDEX, 'Skipped')))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Skipped/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    const report = within(screen.getByTestId('import-report'))
    expect(report.getByText('“Here” replaced “Old here”.')).toBeDefined()
    expect(report.getByText('“There” added.')).toBeDefined()
    expect(report.getByText('“Mine 2” added as a copy: you already had “Mine”.')).toBeDefined()
    expect(report.getByText('Not imported: 1 unticked.')).toBeDefined()
    expect(report.getByRole('link', { name: 'Open Murder Row' }).getAttribute('href')).toBe('#/d/murder-row/route')
    expect(report.queryByRole('link', { name: 'Open Altar of Fangs' })).toBeNull()
    expect(pulls.at(-1)).toEqual([2])
  })

  it('counts the unticked and the uncovered routes together in the report', () => {
    const elsewhere = routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'Elsewhere')) as Map<string, LuaValue>
    const value = new Map(elsewhere.get('value') as Map<string, LuaValue>)
    value.set('currentDungeonIdx', 9999)
    elsewhere.set('value', value)
    const text = encodeMdtString(
      new Map<string | number, LuaValue>([
        ['routeBatch', 1],
        [
          'routes',
          new Map<number, LuaValue>([
            [1, routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Here'))],
            [2, routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'There'))],
            [3, elsewhere],
          ]),
        ],
      ]),
    )
    const { listActions } = recorder()
    const result: ImportResult = { opened: null, outcomes: [{ slug: SLUG, id: 'a', name: 'Here' }] }
    mount({ listActions: { ...listActions, importRoutes: () => result } })
    paste(text)
    fireEvent.click(screen.getByRole('checkbox', { name: /^There/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    expect(
      within(screen.getByTestId('import-report')).getByText(
        'Not imported: 1 unticked, 1 for a dungeon this codex does not cover.',
      ),
    ).toBeDefined()
  })

  it('reports in French', () => {
    const { listActions } = recorder()
    const result: ImportResult = { opened: null, outcomes: [{ slug: OTHER, id: 'b', name: 'There' }] }
    mount({ listActions: { ...listActions, importRoutes: () => result } }, renderFr)
    paste(there('There'), 'Importer')
    fireEvent.click(screen.getByRole('button', { name: 'Importer (1)' }))
    const report = within(screen.getByTestId('import-report'))
    expect(report.getByText('« There » ajoutée.')).toBeDefined()
    expect(report.getByRole('link', { name: 'Ouvrir Allée du meurtre' })).toBeDefined()
  })
})

describe('A batch carried by a link', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  const link = encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', 1],
      ['routes', new Map([[1, routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Here'))], [2, routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'There'))]])],
    ]),
  )

  beforeEach(() => localStorage.clear())

  it('shows the list in place of the route card', () => {
    mount({ pendingRoute: link })
    expect(screen.getByRole('dialog', { name: 'Import routes' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Load this route' })).toBeNull()
  })

  it('turns the offer down when the list is cancelled', () => {
    const onDeclineRoute = vi.fn()
    mount({ pendingRoute: link, onDeclineRoute })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onDeclineRoute).toHaveBeenCalledOnce()
  })

  it('drops the parameter once imported', () => {
    const onRouteLoaded = vi.fn()
    const { calls } = mount({ pendingRoute: link, onRouteLoaded })
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(true)
    expect(onRouteLoaded).toHaveBeenCalledOnce()
  })

  it('drops the offer and closes the list when the import fails', () => {
    const onDeclineRoute = vi.fn()
    const { listActions } = recorder()
    mount({
      pendingRoute: link,
      onDeclineRoute,
      listActions: {
        ...listActions,
        importRoutes: () => {
          throw new MdtUserError('batchEmpty')
        },
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(screen.getByText('This string holds no route.')).toBeDefined()
    expect(onDeclineRoute).toHaveBeenCalledOnce()
  })

  it('is refused during a session, and the offer dropped', () => {
    const onDeclineRoute = vi.fn()
    mount({
      pendingRoute: link,
      onDeclineRoute,
      collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(screen.getByText(/This string carries several routes/)).toBeDefined()
    expect(onDeclineRoute).toHaveBeenCalledOnce()
  })
})
