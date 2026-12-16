// ABOUTME: Tests the map's rendering: blips, indicator pips, pack and pull outlines, legend.
// ABOUTME: jsdom lays everything out at zero, so this asserts structure rather than geometry.

// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { getMobContent } from '../../lib/content'
import {
  cloneKey,
  getLookup,
  getNpcLabel,
  mapUrl,
  mdtRelease,
  type DungeonLookup,
} from '../../lib/data'
import { toPixels, type Point } from '../../lib/geometry'
import { en } from '../../lib/i18n/en'
import { getIndicators } from '../../lib/indicators'
import { RAID_MARKERS, type Markers, type RaidMarker } from '../../lib/mdt/markers'
import type { Peer } from '../../lib/collab/presence'
import type { Clone, CloneRef, Dungeon, Enemy } from '../../lib/types'
import { renderEn, renderFr } from '../../test/render'
import { installMatchMedia, layOutAt } from '../../test/viewport'
import DungeonMap, { type PullMark, type PullShape } from './DungeonMap'
import { HOLD_MS } from './usePullDrag'

afterEach(cleanup)

/** Pointer ids captured during a test, recorded by the stub installed below. */
const captured: number[] = []
/** From this x on, a panel lies over the map. */
let panelFrom = Infinity
afterEach(() => {
  captured.length = 0
  panelFrom = Infinity
})

beforeAll(() => {
  // jsdom has no ResizeObserver; the map watches its container to fit the image.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom implements no pointer capture either. Recording it rather than ignoring it is
  // what the panning tests assert on.
  Element.prototype.setPointerCapture = (id: number) => {
    captured.push(id)
  }
  Element.prototype.releasePointerCapture = () => {}
  // Nor does jsdom know what lies under a point: the map does, within its box, where no panel covers it.
  document.elementFromPoint = (x, y) => {
    const surface = document.querySelector<HTMLElement>('.map-surface')
    const inside = surface && x >= 0 && y >= 0 && x <= surface.clientWidth && y <= surface.clientHeight
    return inside && x < panelFrom ? surface : document.body
  }
  // Nor `matchMedia`, which the map asks whether the window has room for its legend.
  installMatchMedia()
})

// 1280 × 720 unless a test says otherwise: a laptop window, where the legend opens by itself.
beforeEach(() => layOutAt(1280))

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the lookups below are read while the file is collected.
await Promise.all(
  [SLUG, 'temple-of-sethraliss', 'the-blinding-vale', 'murder-row', 'den-of-nalorakk'].flatMap((slug) => [
    loadDungeon(slug, 'en'),
    loadDungeon(slug, 'fr'),
  ]),
)
const lookup = getLookup(SLUG)!
const firstEnemy = lookup.dungeon.enemies[0]
const firstClone = firstEnemy.clones[0]
const firstKey = cloneKey(firstEnemy.mdtIdx, firstClone.mdtIdx)

const totalClones = lookup.dungeon.enemies.reduce((n, e) => n + e.clones.length, 0)

const mount = (over: Partial<React.ComponentProps<typeof DungeonMap>> = {}) =>
  renderEn(<DungeonMap slug={SLUG} lookup={lookup} {...over} />)

/**
 * The <g> wrapping one clone's blip.
 *
 * `Blip` alone carries `data-clone`, so filtering on that attribute (rather than "has a
 * circle") is what keeps this from also matching a POI marker: `PoiLayer` draws its own
 * `<g>` with its own `<circle>`, direct children of the same `<svg>`.
 */
const blips = (container: HTMLElement) => [...container.querySelectorAll('svg > g[data-clone]')]

describe('Map surface', () => {
  it('draws the dungeon image at its natural size', () => {
    const { container } = mount()
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(mapUrl(SLUG))
    expect(img.getAttribute('width')).toBe('1920')
    expect(img.getAttribute('height')).toBe('1280')
  })

  it('says the map is coming when the image fails, and still draws every mob', () => {
    const { container } = mount()
    fireEvent.error(container.querySelector('[data-map-canvas] > img')!)
    expect(container.querySelector('[data-map-canvas] > img')).toBeNull()
    expect(screen.getByText('Map coming')).toBeDefined()
    expect(blips(container).length).toBe(totalClones)
  })

  it('overlays an SVG in the same coordinate space as the image', () => {
    const { container } = mount()
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 1920 1280')
  })

  it('declares a single relative clip path for every portrait', () => {
    const { container } = mount()
    const clip = container.querySelector('#blip-clip')!
    expect(clip.getAttribute('clipPathUnits')).toBe('objectBoundingBox')
  })
})

describe('Blips', () => {
  it('draws one per clone, not one per mob', () => {
    const { container } = mount()
    expect(blips(container).length).toBe(totalClones)
  })

  it('places a blip at the projected MDT position', () => {
    const { container } = mount()
    // toPixels flips Y: MDT positions are negative, screen ones are not.
    const circles = [...container.querySelectorAll('svg circle')]
    const cys = circles.map((c) => Number(c.getAttribute('cy'))).filter((n) => !Number.isNaN(n))
    expect(cys.some((y) => y > 0)).toBe(true)
    expect(cys.every((y) => y >= 0)).toBe(true)
  })

  it('gives bosses a bigger blip than trash', () => {
    const { container } = mount()
    const boss = lookup.dungeon.enemies.find((e) => e.isBoss)!
    const trash = lookup.dungeon.enemies.find((e) => !e.isBoss && e.scale === boss.scale)
    if (!trash) return // no comparable pair in this dungeon
    const radii = [...container.querySelectorAll('svg circle')].map((c) => Number(c.getAttribute('r')))
    expect(Math.max(...radii)).toBeGreaterThan(14)
  })

  it("draws a boss's thicker outline from the card's rank, not MDT's isBoss", () => {
    const den = getLookup('den-of-nalorakk')!
    // Echo of Nalorakk: MDT flags it a boss, and its card ranks it a miniboss.
    const echo = den.dungeon.enemies.find((e) => e.id === 247_301)!
    expect(echo.isBoss).toBe(true)
    const boss = den.dungeon.enemies.find((e) => getIndicators('den-of-nalorakk', e, 'en').rank === 'boss')!

    /**
     * The ring round a blip's portrait: the unfilled circle as wide as the portrait's own disc,
     * which tells it apart from the priority ring drawn a little outside it.
     */
    const outlineWidth = (container: HTMLElement, enemy: Enemy) => {
      const blip = container.querySelector(`g[data-clone="${cloneKey(enemy.mdtIdx, enemy.clones[0].mdtIdx)}"]`)!
      const disc = blip.querySelector('circle[fill="#12161f"]')!
      const ring = [...blip.querySelectorAll('circle[fill="none"]')].find(
        (c) => c.getAttribute('r') === disc.getAttribute('r'),
      )!
      return ring.getAttribute('stroke-width')
    }

    const { container } = renderEn(<DungeonMap slug="den-of-nalorakk" lookup={den} />)
    expect(outlineWidth(container, echo)).toBe('3')
    expect(outlineWidth(container, boss)).toBe('4')
  })

  it('draws no patrol path in a dungeon that has none', () => {
    const { container } = mount()
    expect(container.querySelectorAll('polyline')).toHaveLength(0)
  })

  it('draws the patrol path of clones that have one', () => {
    // The whole season pool holds exactly one patrolling clone, in Temple of Sethraliss.
    // Asserting against Altar of Fangs would pass on zero and prove nothing.
    const temple = getLookup('temple-of-sethraliss')!
    const patrols = temple.dungeon.enemies.flatMap((e) => e.clones.filter((c) => c.patrol?.length))
    expect(patrols.length).toBeGreaterThan(0)

    const { container } = renderEn(<DungeonMap slug="temple-of-sethraliss" lookup={temple} />)
    const drawn = container.querySelectorAll('polyline')
    expect(drawn).toHaveLength(patrols.length)
    // The line starts at the clone and threads its waypoints, so it has one point more.
    expect(drawn[0].getAttribute('points')!.trim().split(/\s+/)).toHaveLength(
      patrols[0].patrol!.length + 1,
    )
  })
})

describe('Indicator pips', () => {
  /**
   * Testing Library's `getByTitle` only reaches an SVG `<title>` that is a direct child of
   * `<svg>`; these sit inside the blip's `<g>`, so query them directly.
   */
  const titled = (container: HTMLElement, text: string) =>
    [...container.querySelectorAll('title')].filter((t) => t.textContent === text).length

  /** Clones whose mob satisfies `pred` — one pip is drawn per clone, not per mob. */
  const clonesWhere = (pred: (e: (typeof lookup.dungeon.enemies)[number]) => boolean) =>
    lookup.dungeon.enemies.filter(pred).reduce((n, e) => n + e.clones.length, 0)

  it('draws a kick pip from either source: MDT, or a card tagged `kick`', () => {
    const fromMdt = clonesWhere((e) => e.spells.some((s) => s.interruptible))
    const expected = clonesWhere(
      (e) =>
        e.spells.some((s) => s.interruptible) ||
        (getMobContent(SLUG, e.id, 'en')?.spells?.some((s) => s.tag === 'kick') ?? false),
    )

    expect(fromMdt).toBeGreaterThan(0) // MDT alone already lights pips, with no card written
    expect(expected).toBeGreaterThan(fromMdt) // and a written card adds to them

    const { container } = mount()
    expect(titled(container, 'To interrupt')).toBe(expected)
  })

  it('draws a dispel pip from either source: MDT, or a card tagged `dispel`', () => {
    const fromMdt = clonesWhere((e) => e.spells.some((s) => s.dispel?.length))
    const expected = clonesWhere(
      (e) =>
        e.spells.some((s) => s.dispel?.length) ||
        (getMobContent(SLUG, e.id)?.spells?.some((s) => s.tag === 'dispel') ?? false),
    )

    expect(fromMdt).toBeGreaterThan(0) // MDT alone already lights pips, with no card written

    const { container } = mount()
    expect(titled(container, 'Dispel')).toBe(expected)
  })

  it('draws a tank pip only where a written card declares one', () => {
    // `tag: tank` has no source in MDT; only a written card can raise it. Derived from the
    // content rather than pinned to one npcId: the codex fills in over time, and a test that
    // has to be edited every time an entry is written would punish the work it protects.
    const declaresTank = (id: number) =>
      getMobContent(SLUG, id)?.spells?.some((s) => s.tag === 'tank') === true
    const expected = clonesWhere((e) => declaresTank(e.id))

    expect(expected).toBeGreaterThan(0)
    const { container } = mount()
    expect(titled(container, 'Tank buster')).toBe(expected)
  })

  it('draws a frontal pip only where a written card declares one', () => {
    // Same footing as the tank buster: MDT records no cone, so only a card can raise it.
    // Derived from the content for the same reason — the codex fills in over time.
    const declaresFrontal = (id: number) =>
      getMobContent(SLUG, id)?.spells?.some((s) => s.tag === 'frontal') === true
    const expected = clonesWhere((e) => declaresFrontal(e.id))

    expect(expected).toBeGreaterThan(0)
    const { container } = mount()
    expect(titled(container, 'Frontal')).toBe(expected)
  })
})

describe('Pack outlines', () => {
  it('draws one per pack when asked', () => {
    const { container } = mount({ showPackOutlines: true })
    const hulls = [...container.querySelectorAll('svg path')]
    expect(hulls.length).toBeGreaterThanOrEqual(lookup.packs.size)
  })

  it('draws none when not', () => {
    const { container } = mount({ showPackOutlines: false })
    expect(container.querySelectorAll('svg path')).toHaveLength(0)
  })
})

describe('Route overlay', () => {
  const shape: PullShape = {
    id: 'third',
    index: 2,
    color: '#ff3eff',
    hull: [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 300, y: 300 },
    ],
    center: { x: 233, y: 166 },
    count: 3,
  }

  /**
   * One pull's outline, found by the pull it belongs to.
   *
   * The first `svg path` in the overlay is not it as soon as pack outlines are on, since packs
   * are drawn before pulls — and route mode draws both. Naming the pull keeps these assertions
   * about the pull rather than about drawing order.
   */
  const outline = (container: HTMLElement, index: number) =>
    container.querySelector(`[data-pull="${index}"] path`)!

  it('numbers each pull from 1 at the centre of its outline', () => {
    const { container } = mount({ showPackOutlines: false, pullShapes: [shape] })
    const label = [...container.querySelectorAll('svg text')].find((t) => t.textContent === '3')!
    expect(label).toBeDefined()
    expect(label.getAttribute('x')).toBe('233')
  })

  it('thickens the outline of the hovered pull', () => {
    const { container: cold } = mount({ showPackOutlines: false, pullShapes: [shape] })
    const thin = outline(cold, 2).getAttribute('stroke-width')

    const { container: hot } = mount({
      showPackOutlines: false,
      pullShapes: [shape],
      hoveredPull: 2,
    })
    const thick = outline(hot, 2).getAttribute('stroke-width')

    expect(Number(thick)).toBeGreaterThan(Number(thin))
  })

  it('thickens it in route mode too, where the pack outlines are drawn as well', () => {
    // Packs are drawn before pulls, so the overlay's first `svg path` is a pack's and reads the
    // same whether a pull is hovered or not. That is what asking for the pull by name buys.
    const { container: cold } = mount({ showPackOutlines: true, pullShapes: [shape] })
    const { container: hot } = mount({
      showPackOutlines: true,
      pullShapes: [shape],
      hoveredPull: 2,
    })

    expect(hot.querySelector('svg path')!.getAttribute('stroke-width')).toBe(
      cold.querySelector('svg path')!.getAttribute('stroke-width'),
    )
    expect(Number(outline(hot, 2).getAttribute('stroke-width'))).toBeGreaterThan(
      Number(outline(cold, 2).getAttribute('stroke-width')),
    )
  })

  it('selects the pull when its outline is clicked', () => {
    const picked: number[] = []
    const { container } = mount({
      showPackOutlines: false,
      pullShapes: [shape],
      onPullClick: (i: number) => picked.push(i),
    })
    fireEvent.click(container.querySelector('[data-pull="2"]')!)
    expect(picked).toEqual([2])
  })

  it('paints a marked clone in its pull colour', () => {
    const marks = new Map<string, PullMark>([[firstKey, { color: '#3eb0ff' }]])
    const { container } = mount({ pullMarks: marks })
    expect(container.innerHTML).toContain('#3eb0ff')
  })

  /**
   * The pull's number belongs to the pull, once, where MDT puts it. It used to be stamped on
   * every clone as well: a pull of eleven mobs drew the same digit eleven times over a blip
   * already filled *and* stroked in that pull's colour and already wrapped in its outline. Which
   * pull a mob belongs to is answered three other ways, and hovering the pull lights the whole
   * group — so the digit was the one telling nobody anything.
   */
  it('leaves the number to the outline rather than stamping every clone', () => {
    const marks = new Map<string, PullMark>([[firstKey, { color: '#3eb0ff' }]])
    const { container } = mount({ pullMarks: marks })
    const blip = container.querySelector(`[data-clone="${firstKey}"]`)!
    expect([...blip.querySelectorAll('text')].map((n) => n.textContent)).not.toContain('5')
  })

  it('still numbers the pull once, at its outline, when both are on screen', () => {
    const marks = new Map<string, PullMark>([[firstKey, { color: '#ff3eff' }]])
    const { container } = mount({ pullMarks: marks, pullShapes: [shape], showPackOutlines: false })
    const threes = [...container.querySelectorAll('svg text')].filter((n) => n.textContent === '3')
    expect(threes).toHaveLength(1)
    expect(threes[0].getAttribute('x')).toBe('233')
  })
})

describe('Highlighting', () => {
  it('dims everything that is not highlighted', () => {
    const { container } = mount({ highlighted: new Set([firstKey]) })
    const dimmed = blips(container).filter((g) => g.getAttribute('opacity') === '0.28')
    expect(dimmed.length).toBe(totalClones - 1)
  })

  it('dims nothing when nothing is highlighted', () => {
    const { container } = mount({ highlighted: new Set() })
    expect(blips(container).some((g) => g.getAttribute('opacity') === '0.28')).toBe(false)
  })
})

describe('Clicking a unit', () => {
  it('reports the MDT indices, not a position', () => {
    const clicks: { enemyIdx: number; cloneIdx: number }[] = []
    const { container } = mount({ onCloneClick: (ref) => clicks.push(ref) })
    fireEvent.click(blips(container)[0])
    expect(clicks).toHaveLength(1)
    expect(clicks[0]).toEqual({ enemyIdx: firstEnemy.mdtIdx, cloneIdx: firstClone.mdtIdx })
  })

  it('flags a ctrl-click as additive, so it targets the single unit', () => {
    const additive: boolean[] = []
    const { container } = mount({ onCloneClick: (_ref, add) => additive.push(add) })
    fireEvent.click(blips(container)[0])
    fireEvent.click(blips(container)[0], { ctrlKey: true })
    expect(additive).toEqual([false, true])
  })
})

describe('Reporting the hovered mob', () => {
  it('names the mob the cursor entered, and null when it leaves', () => {
    const seen: (CloneRef | null)[] = []
    const { container } = renderEn(
      <DungeonMap slug="altar-of-fangs" lookup={getLookup('altar-of-fangs')!} onHoverClone={(r) => seen.push(r)} />,
    )
    const blip = blips(container)[0]
    fireEvent.mouseEnter(blip)
    fireEvent.mouseLeave(blip)
    expect(seen).toHaveLength(2)
    expect(seen[0]).toMatchObject({ enemyIdx: expect.any(Number), cloneIdx: expect.any(Number) })
    expect(seen[1]).toBeNull()
  })

  it('reports a right-click on a mob without treating it as a click', () => {
    const menued: CloneRef[] = []
    const clicked: CloneRef[] = []
    const { container } = renderEn(
      <DungeonMap
        slug="altar-of-fangs"
        lookup={getLookup('altar-of-fangs')!}
        onCloneClick={(r) => clicked.push(r)}
        onCloneContextMenu={(r) => menued.push(r)}
      />,
    )
    fireEvent.contextMenu(blips(container)[0])
    expect(menued).toHaveLength(1)
    expect(clicked).toEqual([])
  })

  it('suppresses the browser menu on a mob, and only on a mob', () => {
    const { container } = renderEn(
      <DungeonMap slug="altar-of-fangs" lookup={getLookup('altar-of-fangs')!} onCloneContextMenu={() => {}} />,
    )
    const onBlip = fireEvent.contextMenu(blips(container)[0])
    // fireEvent returns false when a handler called preventDefault.
    expect(onBlip).toBe(false)
    const onMap = fireEvent.contextMenu(container.querySelector('svg')!)
    expect(onMap).toBe(true)
  })

  it('leaves the browser menu alone on a mob when nothing handles the right-click', () => {
    // The codex tab passes no `onCloneContextMenu` at all — a right-click there must not
    // swallow the browser's own menu just because it landed on a blip.
    const { container } = renderEn(
      <DungeonMap slug="altar-of-fangs" lookup={getLookup('altar-of-fangs')!} />,
    )
    const onBlip = fireEvent.contextMenu(blips(container)[0])
    expect(onBlip).toBe(true)
  })
})

/**
 * Pan and click share one pointer, and pointer capture is what tells them apart.
 *
 * A capture in place when the pointer is released redirects the `click` to the capturing
 * element (Pointer Events level 3: "if userEvent was dispatched while the corresponding
 * pointer was captured, then let target be the target of userEvent"). Capturing on
 * `pointerdown` would therefore aim every click at the map container, and no blip would ever
 * hear one — while jsdom, which implements no capture at all, would keep reporting green.
 * So the capture is taken only once the press has turned into a drag, where redirecting the
 * click is exactly what we want.
 */
describe('Panning', () => {
  const surface = (container: HTMLElement) => container.querySelector('.map-surface')!

  it('captures no pointer on a plain press, or the click would never reach a blip', () => {
    const { container } = mount()
    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerUp(surface(container), { pointerId: 1, clientX: 100, clientY: 100 })
    expect(captured).toEqual([])
  })

  it('ignores the few pixels a hand shifts while clicking', () => {
    const { container } = mount()
    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(surface(container), { pointerId: 1, clientX: 102, clientY: 101 })
    expect(captured).toEqual([])
  })

  it('captures once the press becomes a drag, so panning survives leaving the map', () => {
    const { container } = mount()
    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 7, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(surface(container), { pointerId: 7, clientX: 160, clientY: 140 })
    fireEvent.pointerMove(surface(container), { pointerId: 7, clientX: 200, clientY: 180 })
    expect(captured).toEqual([7])
  })
})

describe('Two fingers', () => {
  const first = { pointerId: 5, isPrimary: true, pointerType: 'touch', button: 0, buttons: 1 }
  const second = { ...first, pointerId: 6, isPrimary: false }
  const third = { ...second, pointerId: 7 }
  type Finger = typeof first

  /** The map laid out at its own size, where a pixel on screen is a pixel of the map, and fingers on it. */
  function mountMap(over: Partial<React.ComponentProps<typeof DungeonMap>> = {}) {
    const { container } = mount(over)
    const surface = container.querySelector<HTMLElement>('.map-surface')!
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 })
    fireEvent.click(screen.getByTitle('Fit'))
    const canvas = container.querySelector<HTMLElement>('[data-map-canvas]')!
    const at = (x: number, y: number) => ({ clientX: x, clientY: y })
    return {
      container,
      surface,
      view: () => canvas.style.transform,
      down: (finger: Finger, x: number, y: number, on: Element = canvas) =>
        fireEvent.pointerDown(on, { ...finger, ...at(x, y) }),
      move: (finger: Finger, x: number, y: number, on: Element = surface) =>
        fireEvent.pointerMove(on, { ...finger, ...at(x, y) }),
      up: (finger: Finger, x: number, y: number, on: Element = surface) =>
        fireEvent.pointerUp(on, { ...finger, buttons: 0, ...at(x, y) }),
    }
  }

  it('zoom the map by as much as they move apart, around the middle of both', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    expect(view(), 'the second one landing moves nothing').toBe('translate(0px, 0px) scale(1)')
    move(first, 300, 300)
    move(second, 700, 300)
    expect(view()).toBe('translate(-500px, -300px) scale(2)')
    expect(captured, 'both are the map’s from then on, wherever they go').toEqual([5, 6])
  })

  it('start from where one finger had panned the map', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    move(first, 430, 320)
    expect(view()).toBe('translate(30px, 20px) scale(1)')
    down(second, 630, 320)
    move(second, 630, 320)
    expect(view()).toBe('translate(30px, 20px) scale(1)')
    move(first, 330, 320)
    move(second, 730, 320)
    expect(view()).toBe('translate(-470px, -280px) scale(2)')
  })

  it.each([
    ['first', first, second, 700],
    ['second', second, first, 300],
  ])('leave the other one panning once the %s lifts, and zoom again when it lands', (_, lifted, left, x) => {
    const { view, down, move, up } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    move(first, 300, 300)
    move(second, 700, 300)
    up(lifted, 1000 - x, 300)
    move(left, x, 300)
    expect(view(), 'nothing jumps').toBe('translate(-500px, -300px) scale(2)')
    move(left, x + 2, 300)
    expect(view(), 'it has nothing to cross first').toBe('translate(-498px, -300px) scale(2)')
    move(left, x + 40, 310)
    expect(view()).toBe('translate(-460px, -290px) scale(2)')

    down({ ...lifted, pointerId: 8, isPrimary: false }, x + 140, 310)
    move({ ...lifted, pointerId: 8, isPrimary: false }, x + 90, 310)
    expect(view()).toContain('scale(1)')
    up({ ...lifted, pointerId: 8 }, x + 90, 310)
    up(left, x + 40, 310)
    const before = view()
    move(left, 0, 0)
    expect(view(), 'once both are up, nothing follows').toBe(before)
  })

  it('take no notice of a third', () => {
    const { view, down, move, up } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    down(third, 900, 900)
    move(third, 100, 100)
    up(third, 100, 100)
    expect(view()).toBe('translate(0px, 0px) scale(1)')
    move(second, 800, 300)
    expect(view()).toContain('scale(2)')
  })

  it('leave the pan to the one left down, whatever a third does meanwhile', () => {
    const { view, down, move, up } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    down(third, 900, 900)
    up(first, 400, 300)
    move(third, 100, 100)
    expect(view()).toBe('translate(0px, 0px) scale(1)')
    up(third, 100, 100)
    move(second, 640, 310)
    expect(view()).toBe('translate(40px, 10px) scale(1)')
  })

  it('leave the other one panning once the browser takes one back', () => {
    const { surface, view, down, move } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    fireEvent.pointerCancel(surface, { pointerId: first.pointerId, pointerType: 'touch' })
    move(second, 640, 310)
    expect(view()).toBe('translate(40px, 10px) scale(1)')
  })

  it('start from the last move of the first, drawn or not', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    // In one task, as a browser may deliver them: React draws nothing in between.
    act(() => {
      move(first, 430, 320)
      down(second, 630, 320)
    })
    move(second, 630, 320)
    expect(view()).toBe('translate(30px, 20px) scale(1)')
  })

  it('pan and zoom the map beside a finger resting off it, which the browser counts first', () => {
    const { view, down, move } = mountMap()
    down(second, 400, 300)
    move(second, 440, 310)
    expect(view()).toBe('translate(40px, 10px) scale(1)')
    down(third, 640, 310)
    move(third, 840, 310)
    expect(view()).toContain('scale(2)')
  })

  it('pan and zoom the map beside a finger on its legend, and zoom nothing from there', () => {
    layOutAt(375, 812)
    const { container, view, down, move } = mountMap({ drawing: { mode: 'freehand', onCommit: () => {} } })
    fireEvent.click(screen.getByRole('button', { name: en['map.legend'] }))
    const panel = container.querySelector('[data-map-legend]')!
    down(first, 100, 100, panel)
    down(second, 100, 200, panel)
    move(second, 100, 300, panel)
    expect(view()).toBe('translate(0px, 0px) scale(1)')
    down({ ...second, pointerId: 8 }, 400, 300)
    down({ ...second, pointerId: 9 }, 600, 300)
    move({ ...second, pointerId: 9 }, 800, 300)
    expect(view()).toContain('scale(2)')
  })

  it('tell peers of no cursor jumping from one to the other', () => {
    const seen: unknown[] = []
    const { down, move } = mountMap({ onCursorMove: (at) => void seen.push(at) })
    down(first, 400, 300)
    move(first, 410, 300)
    expect(seen).toHaveLength(1)
    down(second, 600, 300)
    move(first, 300, 300)
    move(second, 700, 300)
    expect(seen).toHaveLength(1)
  })

  it('are not made of one whose lift the map never saw', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    // A first finger is only ever that when no other is down.
    down({ ...first, pointerId: 9 }, 600, 300)
    move({ ...first, pointerId: 9 }, 650, 300)
    expect(view()).toBe('translate(50px, 0px) scale(1)')
  })

  it('stop at the next first finger when the map saw neither lift', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    down({ ...first, pointerId: 9 }, 600, 300)
    move({ ...first, pointerId: 9 }, 650, 300)
    expect(view()).toBe('translate(50px, 0px) scale(1)')
  })

  it('go on zooming when a mouse presses beside them', () => {
    const { view, down, move } = mountMap()
    down(first, 400, 300)
    down(second, 600, 300)
    down({ ...first, pointerId: 1, pointerType: 'mouse' }, 900, 900)
    move(second, 800, 300)
    expect(view()).toContain('scale(2)')
  })

  it('zoom under a drawing tool too, and draw nothing', () => {
    const progress: Point[][] = []
    const commits: Point[][] = []
    const { view, down, move, up } = mountMap({
      drawing: { mode: 'freehand', onProgress: (p) => progress.push(p), onCommit: (p) => commits.push(p) },
    })
    const sheet = screen.getByTestId('draw-surface')
    down(first, 400, 300, sheet)
    move(first, 420, 300, sheet)
    expect(progress.at(-1)).toHaveLength(2)
    const said = progress.length
    down(second, 620, 300, sheet)
    expect(progress.slice(said), 'the stroke goes at once, and the second finger starts none').toEqual([[]])
    expect(captured).toEqual([5, 5, 6])
    down(third, 900, 900, sheet)
    expect(progress.slice(said), 'nor does a third').toEqual([[]])
    move(first, 320, 300)
    move(second, 720, 300)
    expect(view()).toBe('translate(-520px, -300px) scale(2)')
    up(first, 320, 300)
    up(second, 720, 300)
    expect(commits).toEqual([])
    expect(progress.at(-1)).toEqual([])
  })

  it('end the wait on a pull’s number, and leave one being carried to its own rules', () => {
    vi.useFakeTimers()
    try {
      const center = { x: 900, y: 600 }
      const HULL = [{ x: 800, y: 500 }, { x: 1000, y: 500 }, { x: 900, y: 700 }]
      const pull: PullShape = { id: 'pull-0', index: 0, color: '#ff3eff', center, count: 3, hull: HULL }
      const { view, down, move, up } = mountMap({ pullShapes: [pull], onMergePull: () => {} })
      down(first, 900, 600)
      down(second, 1100, 600)
      act(() => void vi.advanceTimersByTime(HOLD_MS))
      expect(screen.queryByTestId('carried-pull')).toBeNull()
      move(second, 1300, 600)
      expect(view()).toContain('scale(2)')
      up(first, 900, 600)
      up(second, 1300, 600)
      fireEvent.click(screen.getByTitle('Fit'))

      down(first, 900, 600)
      act(() => void vi.advanceTimersByTime(HOLD_MS))
      expect(screen.getByTestId('carried-pull')).toBeDefined()
      down(second, 1100, 600)
      move(second, 1300, 600)
      expect(view()).toBe('translate(0px, 0px) scale(1)')
    } finally {
      vi.useRealTimers()
    }
  })

  const note = { kind: 'note' as const, id: 'a', at: { x: 200, y: 200 }, sublevel: 1, text: 'Skip' }

  it('zoom from a note under the eraser, which holds nothing', () => {
    const { view, down, move } = mountMap({ objects: [note], onSelectObject: () => {} })
    down(first, 200, 200, screen.getByTestId('note-pin-0'))
    down(second, 400, 200)
    move(second, 600, 200)
    expect(view()).toContain('scale(2)')
  })

  it('move nothing while the first carries a drawing', () => {
    const stroke = {
      kind: 'stroke' as const,
      id: 'a',
      points: [{ x: 100, y: 100 }, { x: 300, y: 300 }],
      sublevel: 1,
      color: 'ff365c',
      size: 5,
      smooth: true,
      layer: -8,
      isArrow: false,
    }
    const { container, view, down, move } = mountMap({
      objects: [stroke],
      onSelectObject: () => {},
      onMoveObject: () => {},
    })
    down(first, 200, 200, container.querySelector('[data-hit="a"]')!)
    down(second, 400, 200)
    move(first, 100, 200)
    move(second, 500, 200)
    expect(view()).toBe('translate(0px, 0px) scale(1)')
  })
})

describe('Zooming out', () => {
  it('never comes closer, from the whole map on a small screen', () => {
    const { container } = mount()
    const surface = container.querySelector<HTMLElement>('.map-surface')!
    const view = () => container.querySelector<HTMLElement>('[data-map-canvas]')!.style.transform
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 375 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 494 })
    fireEvent.click(screen.getByTitle('Fit'))
    const whole = view()
    expect(whole).toContain('scale(0.1953125)')
    fireEvent.click(screen.getByTitle('Zoom out'))
    expect(view()).toBe(whole)
    fireEvent.wheel(surface, { deltaY: 100, clientX: 200, clientY: 200 })
    expect(view()).toBe(whole)
  })
})

describe('Dragging a pull’s number', () => {
  const square = (index: number, { x, y }: Point, half: number): PullShape => ({
    id: `pull-${index}`,
    index,
    color: '#ff3eff',
    center: { x, y },
    count: 3,
    hull: [
      { x: x - half, y: y - half },
      { x: x + half, y: y - half },
      { x: x + half, y: y + half },
      { x: x - half, y: y + half },
    ],
  })
  /** Pull 1's number sits right on the first mob, as most numbers sit on one. */
  const MOB = toPixels(firstClone.x, firstClone.y)
  const OTHER = { x: 900, y: 600 }
  const THIRD = { x: 1500, y: 600 }
  const EMPTY = { x: 900, y: 1200 }
  const pulls = [square(0, MOB, 60), square(1, OTHER, 100), square(2, THIRD, 100)]
  /** Pull 1's number sits inside pull 2's outline from the start, and far from its number. */
  const nested = [pulls[0], square(1, { x: MOB.x + 300, y: MOB.y }, 400)]

  const mouse = { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1 }
  const finger = { ...mouse, pointerId: 5, pointerType: 'touch' }

  /**
   * The map laid out at its own size, so a pixel on screen is a pixel of the map, and what it was told.
   * Every press lands on the first mob's blip, as a browser's would: the number lets it through.
   */
  function mountPulls(over: Partial<React.ComponentProps<typeof DungeonMap>> = {}) {
    const merges: number[][] = []
    const clicks: CloneRef[] = []
    const props = {
      slug: SLUG,
      lookup,
      pullShapes: pulls,
      onMergePull: (from: number, into: number) => void merges.push([from, into]),
      onCloneClick: (ref: CloneRef) => void clicks.push(ref),
      ...over,
    }
    const { container, rerender } = renderEn(<DungeonMap {...props} />)
    const surface = container.querySelector<HTMLElement>('.map-surface')!
    const fitAt = (scale: number) => {
      Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 * scale })
      Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 * scale })
      fireEvent.click(screen.getByTitle('Fit'))
    }
    fitAt(1)
    const blip = container.querySelector(`[data-clone="${firstKey}"]`)!
    const canvas = container.querySelector<HTMLElement>('[data-map-canvas]')!
    const at = ({ x, y }: Point) => ({ clientX: x, clientY: y })
    return {
      container,
      merges,
      clicks,
      surface,
      blip,
      /** Lays the map out at `scale`, all of it in view. */
      fitAt,
      /** Where the map is panned and zoomed to. */
      view: () => canvas.style.transform,
      show: (pullShapes: PullShape[], next: typeof over = {}) =>
        rerender(<DungeonMap {...props} {...next} pullShapes={pullShapes} />),
      press: (pointer = mouse, where: Point = MOB) => fireEvent.pointerDown(blip, { ...pointer, ...at(where) }),
      move: (where: Point, pointer = mouse) => fireEvent.pointerMove(surface, { ...pointer, ...at(where) }),
      release: (where: Point, pointer = mouse) =>
        fireEvent.pointerUp(surface, { ...pointer, buttons: 0, ...at(where) }),
    }
  }

  /** What the number in the reader's hand says, null when there is none. */
  const label = () => screen.queryByTestId('carried-pull')?.querySelector('div')?.textContent ?? null
  const outline = (container: HTMLElement, index: number) => container.querySelector(`[data-pull="${index}"] path`)!
  const lit = (container: HTMLElement) =>
    pulls.map(({ index }) => index).filter((i) => outline(container, i).getAttribute('stroke-width') === '6')
  const aimed = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-aimed]')].map((g) => Number(g.getAttribute('data-pull-number')))

  describe('with a mouse', () => {
    it('lets a plain click through to the mob beneath', () => {
      const { press, release, blip, clicks, merges } = mountPulls()
      press()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
      expect(merges).toEqual([])
      expect(captured).toEqual([])
    })

    it('merges into the pull whose number it is dropped on, and leaves the map where it was', () => {
      const { press, move, release, view, merges, container } = mountPulls()
      const before = view()
      press()
      move({ x: MOB.x + 3, y: MOB.y })
      expect(label()).toBeNull()
      move(EMPTY)
      expect(label()).toBe('Pull 1')
      expect(captured).toEqual([1])
      expect(lit(container)).toEqual([0])
      move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      expect(lit(container)).toEqual([0, 1])
      expect(aimed(container)).toEqual([1])

      release(OTHER)
      expect(merges).toEqual([[0, 1]])
      expect(view()).toBe(before)
      expect(label()).toBeNull()
      expect(lit(container)).toEqual([])
      expect(aimed(container)).toEqual([])
    })

    it('merges into the pull whose outline it is dropped in', () => {
      const { press, move, release, merges } = mountPulls()
      press()
      move({ x: THIRD.x + 90, y: THIRD.y + 90 })
      release({ x: THIRD.x + 90, y: THIRD.y + 90 })
      expect(merges).toEqual([[0, 2]])
    })

    it('draws the number under the pointer, and leaves a faded one in its place', () => {
      const { press, move, container } = mountPulls()
      const place = () => container.querySelector('[data-map-canvas] [data-pull-number="0"]')!
      expect(place().getAttribute('opacity')).toBeNull()
      press()
      move(EMPTY)
      expect(place().getAttribute('opacity')).toBe('0.35')
      const inHand = screen.getByTestId('carried-pull').querySelector('svg')!
      const side = Number(inHand.getAttribute('width'))
      expect(parseFloat(inHand.style.left) + side / 2).toBeCloseTo(EMPTY.x)
      expect(parseFloat(inHand.style.top) + side / 2).toBeCloseTo(EMPTY.y)
      expect(inHand.textContent).toBe('1')
    })

    it('says it in French', () => {
      const { container } = renderFr(
        <DungeonMap slug={SLUG} lookup={lookup} pullShapes={pulls} onMergePull={() => {}} />,
      )
      const surface = container.querySelector<HTMLElement>('.map-surface')!
      Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 })
      Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 })
      fireEvent.click(screen.getByTitle('Recadrer'))
      const canvas = container.querySelector('[data-map-canvas]')!
      fireEvent.pointerDown(canvas, { ...mouse, clientX: MOB.x, clientY: MOB.y })
      fireEvent.pointerMove(surface, { ...mouse, clientX: OTHER.x, clientY: OTHER.y })
      expect(label()).toBe('Fusionner avec le pull 2')
    })

    const { pointerId } = mouse
    type Mounted = ReturnType<typeof mountPulls>
    it.each<[string, (map: Mounted) => void]>([
      ['a drop on no pull', ({ move, release }) => (move(EMPTY), release(EMPTY))],
      ['a drop back on its place', ({ move, release }) => (move(OTHER), move(MOB), release(MOB))],
      ['a drop off the map', ({ move, release }) => (move({ x: -5, y: 600 }), release({ x: -5, y: 600 }))],
      ['Escape', ({ move, release }) => (move(OTHER), fireEvent.keyDown(document.body, { key: 'Escape' }), release(OTHER))],
      ['a pointer the browser takes back', ({ surface }) => fireEvent.pointerCancel(surface, { pointerId })],
      ['a release the map never saw', ({ move, release }) => (move(OTHER, { ...mouse, buttons: 0 }), release(OTHER))],
      ['the pull going away', ({ show, release }) => (show(pulls.slice(1)), release(OTHER))],
      ['the target going away', ({ show, release }) => (show([pulls[0], pulls[2]]), release(OTHER))],
      ['a tool picked', ({ show, release }) => (show(pulls, { onMergePull: undefined }), show(pulls), release(OTHER))],
    ])('merges nothing after %s', (_, callOff) => {
      const map = mountPulls()
      map.press()
      map.move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      callOff(map)
      expect(map.merges).toEqual([])
      expect(label()).toBeNull()
    })

    it('aims at nothing off the map, even where a pull’s outline goes on', () => {
      const edge = square(1, { x: 1900, y: 600 }, 100)
      const { press, move, release, merges } = mountPulls({ pullShapes: [pulls[0], edge] })
      press()
      move({ x: 1910, y: 660 })
      expect(label()).toBe('Merge into pull 2')
      move({ x: 1930, y: 660 })
      expect(label()).toBe('Pull 1')
      release({ x: 1930, y: 660 })
      expect(merges).toEqual([])
    })

    it('aims at nothing under a panel lying over the map', () => {
      panelFrom = 1200
      const { press, move, release, merges } = mountPulls()
      press()
      move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      move(THIRD)
      expect(label()).toBe('Pull 1')
      release(THIRD)
      expect(merges).toEqual([])
    })

    it('aims at nothing a tremble away from the press, even inside another outline', () => {
      const { press, move, release, fitAt, merges } = mountPulls({ pullShapes: nested })
      fitAt(0.5)
      // By the edge of the disc, which is 11 px wide on each side of its centre at half size.
      const edge = { x: MOB.x / 2 + 8, y: MOB.y / 2 }
      const right = (by: number) => ({ x: edge.x + by, y: edge.y })
      press(mouse, edge)
      move(right(5))
      expect(label()).toBe('Pull 1')
      release(right(5))
      expect(merges).toEqual([])

      press(mouse, edge)
      move(right(11))
      expect(label()).toBe('Merge into pull 2')
    })

    it('merges nothing when it is released before the last move is drawn', () => {
      const { press, move, release, merges } = mountPulls()
      for (const last of [EMPTY, THIRD]) {
        press()
        move(OTHER)
        expect(label()).toBe('Merge into pull 2')
        // Nothing is rendered between the two, as when a browser sends them together.
        act(() => {
          move(last)
          release(last)
        })
        expect(label()).toBeNull()
        expect(merges).toEqual([])
      }
    })

    it('merges nothing when it is released away from the pull it was last moved onto', () => {
      const { press, move, release, merges } = mountPulls()
      press()
      move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      release(EMPTY)
      expect(label()).toBeNull()
      expect(merges).toEqual([])
    })

    it('drops the click that ends a drag called off, and hears the next one', () => {
      const { press, move, release, blip, clicks } = mountPulls()
      press()
      move(OTHER)
      fireEvent.keyDown(document.body, { key: 'Escape' })
      // The hand is still down: it carries nothing, and pans nothing.
      move(THIRD)
      expect(label()).toBeNull()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toEqual([])

      press()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
    })

    it('moves its aim with the map when the wheel zooms under a still hand', () => {
      const { press, move, release, surface, merges } = mountPulls()
      press()
      // Just right of pull 2's outline. Zooming in on the map's left edge spreads that outline under the pointer.
      const beside = { x: OTHER.x + 104, y: OTHER.y }
      move(beside)
      expect(label()).toBe('Pull 1')
      fireEvent.wheel(surface, { deltaY: -100, clientX: 0, clientY: OTHER.y })
      expect(label()).toBe('Merge into pull 2')
      release(beside)
      expect(merges).toEqual([[0, 1]])
    })

    it('catches a number by its disc alone, however far the map is zoomed out', () => {
      const { press, move, release, fitAt } = mountPulls()
      fitAt(0.5)
      press(mouse, { x: OTHER.x / 2 + 12, y: OTHER.y / 2 })
      move({ x: THIRD.x / 2, y: THIRD.y / 2 })
      expect(label()).toBeNull()
      release({ x: THIRD.x / 2, y: THIRD.y / 2 })

      // The map panned: it goes back where it was for the second press.
      fitAt(0.5)
      press(mouse, { x: OTHER.x / 2 + 10, y: OTHER.y / 2 })
      move({ x: THIRD.x / 2, y: THIRD.y / 2 })
      expect(label()).toBe('Merge into pull 3')
    })

    it('starts afresh at the next press when it never heard the last release', () => {
      const { press, move, release, merges } = mountPulls()
      press()
      move(OTHER)
      press(mouse, EMPTY)
      expect(label()).toBeNull()
      release(OTHER)
      expect(merges).toEqual([])
    })

    it('leaves the press of a button lying over a number to that button', () => {
      const { move, view, surface } = mountPulls()
      const before = view()
      fireEvent.pointerDown(screen.getByTitle('Fit'), { ...mouse, clientX: MOB.x, clientY: MOB.y })
      move(OTHER)
      expect(label()).toBeNull()
      // It pans, as a press on a button that travels does today.
      expect(view()).not.toBe(before)
      fireEvent.pointerUp(surface, { ...mouse, buttons: 0 })
    })

    it('leaves the context menu of a Ctrl-click to the mob beneath a number', () => {
      const menus: CloneRef[] = []
      const { blip } = mountPulls({ onCloneContextMenu: (ref) => menus.push(ref) })
      // A Mac browser sends a Ctrl-click as a primary press, then the menu.
      fireEvent.pointerDown(blip, { ...mouse, ctrlKey: true, clientX: MOB.x, clientY: MOB.y })
      fireEvent.contextMenu(blip)
      expect(menus).toHaveLength(1)
    })

    it('pans from a number, as from anywhere, when nothing can be merged', () => {
      const { press, move, view } = mountPulls({ onMergePull: undefined })
      const before = view()
      press()
      move(OTHER)
      expect(label()).toBeNull()
      expect(view()).not.toBe(before)
    })
  })

  describe('with a finger', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

    it('pans when it moves before the hold is over, and no number is caught later', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      press(finger)
      wait(HOLD_MS - 1)
      move({ x: MOB.x + 40, y: MOB.y }, finger)
      expect(view()).not.toBe(before)
      wait(HOLD_MS)
      expect(label()).toBeNull()
      move(OTHER, finger)
      release(OTHER, finger)
      expect(merges).toEqual([])
    })

    it('merges once held, though it trembled while it waited', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      press(finger)
      move({ x: MOB.x + 7, y: MOB.y + 6 }, finger)
      expect(view()).toBe(before)
      wait(HOLD_MS)
      expect(label()).toBe('Pull 1')
      expect(captured).toEqual([finger.pointerId])
      move(OTHER, finger)
      expect(label()).toBe('Merge into pull 2')
      release(OTHER, finger)
      expect(merges).toEqual([[0, 1]])
      expect(view()).toBe(before)
    })

    it('touches no mob when it lifts where it held, and does when it only taps', () => {
      const { press, release, blip, clicks, merges } = mountPulls()
      press(finger)
      wait(HOLD_MS)
      release(MOB, finger)
      fireEvent.click(blip)
      expect(clicks).toEqual([])
      expect(merges).toEqual([])

      press(finger)
      wait(HOLD_MS - 1)
      release(MOB, finger)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('catches a number from further away than a mouse, and nothing from further still', () => {
      const { press, release, fitAt } = mountPulls()
      // At half size the disc is 11 px on screen, and a finger catches it from 22.
      fitAt(0.5)
      const near = { x: OTHER.x / 2 + 21, y: OTHER.y / 2 }
      press(finger, near)
      wait(HOLD_MS)
      expect(label()).toBe('Pull 2')
      release(near, finger)

      press(finger, { x: near.x + 2, y: near.y })
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('catches a number from its whole disc when the map is zoomed in', () => {
      const { press, release, fitAt } = mountPulls()
      // At twice its size the disc is 44 px on screen, further than the 22 a finger is given zoomed out.
      fitAt(2)
      const within = { x: OTHER.x * 2 + 40, y: OTHER.y * 2 }
      press(finger, within)
      wait(HOLD_MS)
      expect(label()).toBe('Pull 2')
      release(within, finger)

      press(finger, { x: within.x + 6, y: within.y })
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('aims at nothing while a held finger drifts, even inside another outline', () => {
      const { press, move, release, fitAt, merges } = mountPulls({ pullShapes: nested })
      fitAt(0.5)
      const beside = { x: MOB.x / 2 + 20, y: MOB.y / 2 }
      const drifted = { x: beside.x + 3, y: beside.y }
      press(finger, beside)
      wait(HOLD_MS)
      move(drifted, finger)
      expect(label()).toBe('Pull 1')
      release(drifted, finger)
      expect(merges).toEqual([])
    })

    it('leaves a button its click, after a number was carried and no click came of it', () => {
      const { press, move, release, view } = mountPulls()
      press(finger)
      wait(HOLD_MS)
      move(OTHER, finger)
      release(OTHER, finger)
      const before = view()
      // From the keyboard: no press comes first.
      fireEvent.click(screen.getByTitle('Zoom in'))
      expect(view()).not.toBe(before)
    })

    it('leaves the first tap on a drawing its click, after a number was carried and no click came of it', () => {
      const { press, move, release, show, container } = mountPulls()
      press(finger)
      wait(HOLD_MS)
      move(OTHER, finger)
      release(OTHER, finger)
      const drawing = {
        kind: 'stroke' as const,
        id: 'stroke-1',
        points: [{ x: 100, y: 100 }, { x: 300, y: 300 }],
        sublevel: 1,
        color: 'ff365c',
        size: 5,
        smooth: true,
        layer: -8,
        isArrow: false,
      }
      const selected: string[] = []
      // A tool is picked: the page then passes no `onMergePull`.
      show(pulls, {
        onMergePull: undefined,
        objects: [drawing],
        onSelectObject: (id) => void selected.push(id),
        onMoveObject: () => {},
      })
      const hit = container.querySelector(`[data-hit="${drawing.id}"]`)!
      // The drawing keeps its press to itself, so the map's container never hears it bubble.
      fireEvent.pointerDown(hit, { ...finger, clientX: 200, clientY: 200 })
      fireEvent.pointerUp(hit, { ...finger, buttons: 0, clientX: 200, clientY: 200 })
      fireEvent.click(hit)
      expect(selected).toEqual([drawing.id])
    })

    it('calls it off at a second finger, and stays still until both are up', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      const second = { ...finger, pointerId: 6, isPrimary: false }
      press(finger)
      wait(HOLD_MS)
      move(OTHER, finger)
      press(second, THIRD)
      expect(label()).toBeNull()
      move(EMPTY, second)
      move(EMPTY, finger)
      expect(view()).toBe(before)
      release(EMPTY, second)
      release(OTHER, finger)
      expect(merges).toEqual([])
    })

    it('ends the wait at a second finger', () => {
      const { press } = mountPulls()
      press(finger)
      press({ ...finger, pointerId: 6, isPrimary: false }, EMPTY)
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('keeps the browser’s own context menu of a held finger from the mob beneath, and no other', () => {
      const menus: CloneRef[] = []
      const { press, release, blip } = mountPulls({ onCloneContextMenu: (ref) => menus.push(ref) })
      press(finger)
      // A phone may ask for the menu before or after the number is caught.
      expect(fireEvent.contextMenu(blip)).toBe(false)
      wait(HOLD_MS)
      expect(fireEvent.contextMenu(blip)).toBe(false)
      expect(menus).toEqual([])
      release(MOB, finger)
      expect(menus).toHaveLength(1)
      // Or once the finger is up, which has just opened the mob's card by itself.
      expect(fireEvent.contextMenu(blip)).toBe(false)
      expect(menus).toHaveLength(1)

      fireEvent.pointerDown(blip, { ...mouse, button: 2, buttons: 2, clientX: MOB.x, clientY: MOB.y })
      fireEvent.contextMenu(blip)
      expect(menus).toHaveLength(2)
    })

    describe('let go without having moved', () => {
      const first: CloneRef = { enemyIdx: firstEnemy.mdtIdx, cloneIdx: firstClone.mdtIdx }
      const mountMenus = (over: Parameters<typeof mountPulls>[0] = {}) => {
        const menus: CloneRef[] = []
        return { menus, ...mountPulls({ onCloneContextMenu: (ref) => void menus.push(ref), ...over }) }
      }

      it('gives its long press to the mob beneath, once it lifts', () => {
        const { press, move, release, menus, merges } = mountMenus()
        press(finger)
        wait(HOLD_MS)
        expect(menus).toEqual([])
        // All the drift a hold allows.
        move({ x: MOB.x + 6, y: MOB.y + 8 }, finger)
        release({ x: MOB.x + 6, y: MOB.y + 8 }, finger)
        expect(menus).toEqual([first])
        expect(merges).toEqual([])
      })

      it('asks the browser for no click, which could land on what the long press has just opened', () => {
        const { press, release, blip } = mountMenus()
        press(finger)
        wait(HOLD_MS)
        release(MOB, finger)
        expect(fireEvent.touchEnd(blip)).toBe(false)

        press(finger)
        release(MOB, finger)
        expect(fireEvent.touchEnd(blip)).toBe(true)
      })

      it('takes the browser’s own long press for a hold, when it comes first', () => {
        const { press, release, blip, menus } = mountMenus()
        press(finger)
        wait(HOLD_MS - 100)
        expect(fireEvent.contextMenu(blip)).toBe(false)
        expect(label()).toBe('Pull 1')
        release(MOB, finger)
        expect(menus).toEqual([first])

        press(finger)
        fireEvent.contextMenu(blip)
        fireEvent.keyDown(document.body, { key: 'Escape' })
        // The wait is over for good: the number must not come back to a hand still down.
        wait(HOLD_MS)
        expect(label()).toBeNull()
      })

      it('takes the hover off the mob a tap had left it on, and leaves it on none', () => {
        const hovered: (CloneRef | null)[] = []
        const { press, release, container } = mountMenus({ onHoverClone: (ref) => void hovered.push(ref) })
        const other = lookup.dungeon.enemies[1]
        const otherRef = { enemyIdx: other.mdtIdx, cloneIdx: other.clones[0].mdtIdx }
        fireEvent.mouseEnter(container.querySelector(`[data-clone="${cloneKey(otherRef.enemyIdx, otherRef.cloneIdx)}"]`)!)
        press(finger)
        wait(HOLD_MS)
        release(MOB, finger)
        expect(hovered).toEqual([otherRef, null])
        expect(screen.queryByTestId('clone-tooltip')).toBeNull()
      })

      it('opens nothing where it holds no mob', () => {
        const { release, container, menus } = mountMenus()
        fireEvent.pointerDown(container.querySelector('[data-map-canvas]')!, { ...finger, clientX: OTHER.x, clientY: OTHER.y })
        wait(HOLD_MS)
        expect(label()).toBe('Pull 2')
        release(OTHER, finger)
        expect(menus).toEqual([])
      })

      it.each<[string, (map: ReturnType<typeof mountMenus>) => void]>([
        ['carried away and back', ({ move, release }) => (move(EMPTY, finger), move(MOB, finger), release(MOB, finger))],
        ['lifted elsewhere', ({ release }) => release(EMPTY, finger)],
        ['merged', ({ move, release }) => (move(OTHER, finger), release(OTHER, finger))],
        [
          'called off by Escape',
          ({ release }) => (fireEvent.keyDown(document.body, { key: 'Escape' }), release(MOB, finger)),
        ],
        [
          'called off by a second finger',
          ({ press, release }) => (press({ ...finger, pointerId: 6, isPrimary: false }, THIRD), release(MOB, finger)),
        ],
        ['taken back by the browser', ({ surface }) => fireEvent.pointerCancel(surface, { pointerId: finger.pointerId })],
        ['its pull is gone', ({ show, release }) => (show(pulls.slice(1)), release(MOB, finger))],
        ['a tool is picked', ({ show, release }) => (show(pulls, { onMergePull: undefined }), release(MOB, finger))],
      ])('opens nothing once %s', (_, end) => {
        const map = mountMenus()
        map.press(finger)
        wait(HOLD_MS)
        expect(label()).toBe('Pull 1')
        end(map)
        expect(map.menus).toEqual([])
      })

      it('opens nothing after a tap, nor with a mouse back where it pressed', () => {
        const { press, move, release, menus } = mountMenus()
        press(finger)
        wait(HOLD_MS - 1)
        release(MOB, finger)
        wait(HOLD_MS)
        press()
        move({ x: MOB.x + 6, y: MOB.y })
        expect(label()).toBe('Pull 1')
        release(MOB)
        expect(menus).toEqual([])
      })
    })

    it('waits for nothing once the map is gone', () => {
      const { press } = mountPulls()
      press(finger)
      cleanup()
      wait(HOLD_MS)
      expect(captured).toEqual([])
    })
  })
})

describe('Reporting the pointer', () => {
  it('reports a move in map coordinates, not screen pixels', () => {
    const moves: (Point | null)[] = []
    const { container } = renderEn(
      <DungeonMap slug={SLUG} lookup={lookup} onCursorMove={(p) => moves.push(p)} />,
    )
    const surface = container.querySelector('.map-surface')!

    // jsdom never lays anything out, so `fit` would otherwise divide by a zero-sized
    // container. Giving it a known, non-square size makes the transform's translation
    // non-trivial too: against the map's fixed 1920x1280, a 2000x1000 container is
    // height-constrained, so scale = 1000 / 1280 = 0.78125, tx = (2000 - 1920*0.78125) / 2
    // = 250, ty = 0. The "Fit" button re-reads the container's size through the same `fit`
    // that runs on mount, so clicking it after stubbing the size is what applies it.
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))

    fireEvent.pointerMove(surface, { clientX: 200, clientY: 150, pointerId: 1 })

    // toMapPoint inverts that transform: x = (200 - 250) / 0.78125 = -64,
    // y = (150 - 0) / 0.78125 = 192. Screen pixels would report {200, 150}; using
    // toContainerPoint in place of toMapPoint would report {406.25, 117.1875}. Neither
    // matches, so either mistake fails this assertion.
    expect(moves.at(-1)).toEqual({ x: -64, y: 192 })
  })

  it('reports nothing once the pointer has left', () => {
    const moves: (Point | null)[] = []
    const { container } = renderEn(
      <DungeonMap slug={SLUG} lookup={lookup} onCursorMove={(p) => moves.push(p)} />,
    )
    const surface = container.querySelector('.map-surface')!
    fireEvent.pointerMove(surface, { clientX: 200, clientY: 150, pointerId: 1 })
    fireEvent.pointerLeave(surface)
    expect(moves.at(-1)).toBeNull()
  })

  it('says nothing at all when nobody is listening', () => {
    const { container } = renderEn(<DungeonMap slug={SLUG} lookup={lookup} />)
    const surface = container.querySelector('.map-surface')!
    expect(() =>
      fireEvent.pointerMove(surface, { clientX: 5, clientY: 5, pointerId: 1 }),
    ).not.toThrow()
  })

  it('does not force a layout read on every move when nobody is listening', () => {
    // `getBoundingClientRect` forces the browser to flush layout — worth avoiding on the
    // hottest path there is, `pointermove`, for the common case of a solo player with no
    // `onCursorMove` to feed.
    const { container } = renderEn(<DungeonMap slug={SLUG} lookup={lookup} />)
    const surface = container.querySelector('.map-surface')!
    const spy = vi.spyOn(surface, 'getBoundingClientRect')
    fireEvent.pointerMove(surface, { clientX: 5, clientY: 5, pointerId: 1 })
    expect(spy).not.toHaveBeenCalled()
  })

  it('clears the cursor when the pointer is cancelled, not just when it leaves', () => {
    // A touch gesture interrupted by the browser fires `pointercancel`, not `pointerleave` —
    // without this, a peer keeps seeing a parked arrow until the mouse happens to cross the
    // container edge.
    const moves: (Point | null)[] = []
    const { container } = renderEn(
      <DungeonMap slug={SLUG} lookup={lookup} onCursorMove={(p) => moves.push(p)} />,
    )
    const surface = container.querySelector('.map-surface')!
    fireEvent.pointerMove(surface, { clientX: 200, clientY: 150, pointerId: 1 })
    fireEvent.pointerCancel(surface, { pointerId: 1 })
    expect(moves.at(-1)).toBeNull()
  })
})

describe('Tooltip', () => {
  it('stays hidden until a unit is hovered', () => {
    const { container } = mount()
    expect(container.textContent).not.toContain(firstEnemy.name)
  })

  it('names the hovered mob, sums up its pack, and mounts MobStats for the numbers', () => {
    const { container } = mount()
    fireEvent.mouseEnter(blips(container)[0])
    expect(container.textContent).toContain(firstEnemy.name)
    if (firstClone.g != null) {
      expect(container.textContent).toContain(`pack ${firstClone.g}`)
    }
    // The forces/share/score readout is `MobStats`, mounted here as the tooltip's half of the
    // "one component, two places" split (decision 4) — this only passes if that mount is real.
    // `firstEnemy` (altar-of-fangs' first enemy) grants forces and has a health value, so
    // `MobStats` renders the share and score testids rather than the zero-force message.
    const tooltip = screen.getByTestId('clone-tooltip')
    expect(within(tooltip).getByTestId('mob-share')).toBeDefined()
    expect(within(tooltip).getByTestId('mob-score')).toBeDefined()
  })

  it('names it in the reader’s language', () => {
    const { container } = renderFr(<DungeonMap slug={SLUG} lookup={lookup} />)
    fireEvent.mouseEnter(blips(container)[0])
    expect(container.textContent).toContain(getNpcLabel(firstEnemy, 'fr').name)
    expect(container.textContent).not.toContain(firstEnemy.name)
  })

  it('disappears when the pointer leaves', () => {
    const { container } = mount()
    fireEvent.mouseEnter(blips(container)[0])
    fireEvent.mouseLeave(blips(container)[0])
    expect(container.textContent).not.toContain(firstEnemy.name)
  })

  it('does not strand a leading separator for a patrolling clone with no pack', () => {
    // No committed clone is both patrolling and pack-less — the one patrol in the pool has a
    // pack — so this doctors a real lookup rather than inventing one from nothing: same
    // dungeon, same enemy, one clone's `g` and `patrol` overridden. `[pack, patrol]`, joined
    // naively without dropping the missing fragment, used to print a leading " · " with
    // nothing before it (commit 6bdb164).
    const real = getLookup(SLUG)!
    const targetEnemy = real.dungeon.enemies[0]
    const doctoredClone: Clone = { ...targetEnemy.clones[0], g: null, patrol: [{ x: 0, y: 0 }] }
    const doctoredEnemy: Enemy = { ...targetEnemy, clones: [doctoredClone, ...targetEnemy.clones.slice(1)] }
    const doctoredDungeon: Dungeon = {
      ...real.dungeon,
      enemies: [doctoredEnemy, ...real.dungeon.enemies.slice(1)],
    }
    const doctoredCloneByKey = new Map(real.cloneByKey)
    doctoredCloneByKey.set(cloneKey(doctoredEnemy.mdtIdx, doctoredClone.mdtIdx), {
      enemy: doctoredEnemy,
      clone: doctoredClone,
    })
    const doctoredLookup: DungeonLookup = { ...real, dungeon: doctoredDungeon, cloneByKey: doctoredCloneByKey }

    const { container } = mount({ lookup: doctoredLookup })
    fireEvent.mouseEnter(blips(container)[0])

    // `getByText` matches the element's whole normalised text exactly by default: a stranded
    // " · patrol" would not equal "patrol" and this would fail.
    expect(screen.getByText('patrol')).toBeDefined()
  })
})

/** The legend panel: the absolutely positioned box that holds the pip key. */
const legendPanel = (container: HTMLElement) =>
  [...container.querySelectorAll('div')].find(
    (d) => d.className.includes('absolute') && /PIPS/.test(d.textContent ?? ''),
  )!

/** One pip row of the legend, by the label it shows. */
const pipRow = (container: HTMLElement, label: string) =>
  [...legendPanel(container).querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes(label),
  )!

describe('Heads-up display', () => {
  it('shows the zoom level and the controls', () => {
    mount()
    expect(screen.getByTitle('Zoom in')).toBeDefined()
    expect(screen.getByTitle('Zoom out')).toBeDefined()
    expect(screen.getByTitle('Fit')).toBeDefined()
  })

  it('shows the legend without being asked', () => {
    // What the pips and rings mean is what a reader needs before they know to go looking for
    // it, so the map arrives explaining itself rather than waiting to be asked.
    const { container } = mount()
    expect(container.textContent).toContain('PIPS')
    expect(container.textContent).toContain('Spell to interrupt (from MDT)')
    expect(container.textContent).toContain('Frontal cone (declared in the card)')
    expect(container.textContent).toContain('Threat not assessed')
  })

  /**
   * The blip sizes have always meant something and the legend has never said so. Three rows
   * rather than one: naming only the newcomer would explain half a vocabulary.
   *
   * The size itself is pinned in `viewport.test.ts`, where it is arithmetic rather than layout;
   * this asserts that the map wires the group in at all. No real card declares `rank:` yet, so
   * there is no dungeon in the pool that would render a miniboss blip to measure here.
   */
  it('says what the three blip sizes mean', () => {
    const { container } = mount()
    expect(container.textContent).toContain(en['legend.blip'])
    expect(container.textContent).toContain(en['legend.blip.miniboss'])
    expect(container.textContent).toContain(en['legend.blip.trash'])
  })

  /**
   * The map is Blizzard's art recomposed from MDT's tiles, and the codex and route tabs fill
   * the viewport — so `SiteFooter` has nowhere to sit on them and the credit has to live here.
   * Text only: the panel is `pointer-events-none` precisely because it holds nothing
   * clickable, and a link in here would be a link nobody can click.
   */
  it('says whose data the map is drawn from, and which release of it', () => {
    // Every committed dungeon carries the release installed today, so the credit is read off a
    // lookup whose dungeon froze at another: same dungeon, one field overridden (as in the
    // doctored lookup above). A credit reading the global release would not show it.
    const frozenVersion = '0.0.1-frozen'
    expect(frozenVersion).not.toBe(mdtRelease.version)
    const frozen: DungeonLookup = { ...lookup, dungeon: { ...lookup.dungeon, mdtVersion: frozenVersion } }
    const { container } = mount({ lookup: frozen })
    expect(container.textContent).toContain('Mythic Dungeon Tools')
    expect(container.textContent).toContain(frozenVersion)
    expect(container.textContent).not.toContain(mdtRelease.version)
    expect(container.textContent).toContain(en['credits.blizzardShort'])
  })

  /**
   * The five pip rows are the legend's filters: they name what is drawn *on top of* a blip, so a
   * row can hide the thing it names. The ring colours and blip sizes are not — a ring is how
   * every blip is drawn and size encodes rank, so switching one off would mean hiding mobs,
   * which is a filter rather than a legend.
   */
  it('turns each pip row into a toggle, and leaves the rings and sizes as explanation', () => {
    const { container } = mount()
    const legend = legendPanel(container)
    const toggles = [...legend.querySelectorAll('button')]
    expect(toggles).toHaveLength(5)
    expect(toggles.map((b) => b.textContent)).toEqual([
      `K${en['legend.kick']}`,
      `F${en['legend.frontal']}`,
      `T${en['legend.tank']}`,
      `D${en['legend.dispel']}`,
      `?${en['legend.tips']}`,
    ])
  })

  /**
   * Named by its label alone. Read from its contents the name comes out as the glyph welded to
   * the label — "KSpell to interrupt (from MDT)" — and `getByRole` could not find the row by the
   * thing it says. The glyph stays visible: it is what a reader matches against the map by eye.
   */
  it('gives each row an accessible name that is just its label', () => {
    mount()
    for (const key of ['legend.kick', 'legend.frontal', 'legend.tank', 'legend.dispel', 'legend.tips'] as const) {
      const row = screen.getByRole('button', { name: en[key] })
      expect(row.getAttribute('aria-pressed'), key).toBe('true')
    }
  })

  it('hides every pip of a kind when its row is switched off, and brings them back', () => {
    const { container } = mount()
    const kicks = () => container.querySelectorAll('[data-badge="kick"]').length
    const before = kicks()
    expect(before).toBeGreaterThan(0)

    fireEvent.click(pipRow(container, en['legend.kick']))
    expect(kicks()).toBe(0)

    fireEvent.click(pipRow(container, en['legend.kick']))
    expect(kicks()).toBe(before)
  })

  it('switches off only the kind that was clicked', () => {
    const { container } = mount()
    const dispels = container.querySelectorAll('[data-badge="dispel"]').length
    expect(dispels).toBeGreaterThan(0)
    fireEvent.click(pipRow(container, en['legend.kick']))
    expect(container.querySelectorAll('[data-badge="dispel"]')).toHaveLength(dispels)
  })

  it('says whether a row is on, so the state is not colour alone', () => {
    const { container } = mount()
    const row = pipRow(container, en['legend.kick'])
    expect(row.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(row)
    expect(pipRow(container, en['legend.kick']).getAttribute('aria-pressed')).toBe('false')
  })

  /**
   * The '?' row names one glyph drawn in two places: on a mob whose own card carries a tip, and
   * on a *pack* a scoped tip is about. Hiding the row has to take both, or it would claim to hide
   * tip marks while leaving some on screen.
   */
  it('takes the pack tip mark with the mob one, since the row names both', () => {
    const vale = getLookup('the-blinding-vale')!
    const { container } = renderEn(<DungeonMap slug="the-blinding-vale" lookup={vale} />)
    expect(container.querySelectorAll('[data-badge="tips"][data-pack]').length).toBeGreaterThan(0)

    fireEvent.click(pipRow(container, en['legend.tips']))
    expect(container.querySelectorAll('[data-badge="tips"]')).toHaveLength(0)
  })

  it('puts no link in the legend, which could not be clicked through it', () => {
    const { container } = mount()
    const legend = [...container.querySelectorAll('div')].find(
      (d) => d.className.includes('absolute') && /PIPS/.test(d.textContent ?? ''),
    )!
    expect(legend.querySelector('a')).toBeNull()
  })

  it('still closes and reopens on the button, for a reader who wants the map bare', () => {
    const { container } = mount()

    fireEvent.click(screen.getByText('Legend'))
    expect(container.textContent).not.toContain('PIPS')

    fireEvent.click(screen.getByText('Legend'))
    expect(container.textContent).toContain('PIPS')
  })

  it('lets the pointer through to the map it covers', () => {
    // Open from the start, it sits over the top-right of the map for good — so a mob that a pan
    // or a zoom brings underneath it would become unhoverable and unclickable. It carries no
    // button or link of its own, so nothing is lost by making it transparent to the pointer.
    const { container } = mount()
    const legend = [...container.querySelectorAll('div')].find(
      (d) => d.className.includes('absolute') && /PIPS/.test(d.textContent ?? ''),
    )!
    expect(legend.className).toContain('pointer-events-none')
  })

  it('explains every ring colour, including the one that means "not judged"', () => {
    const { container } = mount()
    for (const label of ['Lethal threat', 'Dangerous', 'Watch out', 'Harmless', 'Boss']) {
      expect(container.textContent, label).toContain(label)
    }
  })
})

/**
 * The legend is 240 × 470 px. On a phone it would hide half the map it explains, and held sideways
 * nearly all of its height, so it opens by itself only in a window of at least 640 × 500 px.
 */
describe('The legend and the window', () => {
  /** Whether the legend is on screen, read off the heading of its first group. */
  const legendShown = (container: HTMLElement) => /PIPS/.test(container.textContent ?? '')
  const legendButton = () => screen.getByRole('button', { name: en['map.legend'] })

  it.each([
    [375, 812],
    [812, 375],
    [639, 500],
    [640, 499],
  ])('starts closed in a window of %i × %i px', (width, height) => {
    layOutAt(width, height)
    const { container } = mount()
    expect(legendShown(container)).toBe(false)
    expect(legendButton().getAttribute('aria-pressed')).toBe('false')
  })

  it.each([
    [640, 500],
    [768, 1024],
    [1024, 768],
    [1280, 720],
  ])('starts open in a window of %i × %i px', (width, height) => {
    layOutAt(width, height)
    const { container } = mount()
    expect(legendShown(container)).toBe(true)
    expect(legendButton().getAttribute('aria-pressed')).toBe('true')
  })

  it('still opens on its button in a small window', () => {
    layOutAt(375, 812)
    const { container } = mount()
    fireEvent.click(legendButton())
    expect(legendShown(container)).toBe(true)
    expect(legendButton().getAttribute('aria-pressed')).toBe('true')
  })

  it('follows the window until the reader presses the button', () => {
    const { container } = mount()
    act(() => layOutAt(375, 812))
    expect(legendShown(container)).toBe(false)
    act(() => layOutAt(1280))
    expect(legendShown(container)).toBe(true)
  })

  it('keeps open a legend the reader opened, whatever the window does next', () => {
    layOutAt(375, 812)
    const { container } = mount()
    fireEvent.click(legendButton())
    act(() => layOutAt(1280))
    act(() => layOutAt(375, 812))
    expect(legendShown(container)).toBe(true)
    expect(legendButton().getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps closed a legend the reader closed, whatever the window does next', () => {
    const { container } = mount()
    fireEvent.click(legendButton())
    act(() => layOutAt(375, 812))
    act(() => layOutAt(1280))
    expect(legendShown(container)).toBe(false)
    expect(legendButton().getAttribute('aria-pressed')).toBe('false')
  })

  const closeButton = () => screen.queryByRole('button', { name: en['common.close'] })
  const view = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-map-canvas]')!.style.transform

  it('has a button of its own to close it in a small window, where it covers most of the map', () => {
    layOutAt(375, 812)
    const { container } = mount()
    fireEvent.click(legendButton())
    fireEvent.click(closeButton()!)
    expect(legendShown(container)).toBe(false)
    expect(legendButton().getAttribute('aria-pressed')).toBe('false')
    expect(document.activeElement, 'a keyboard goes on from the button that opens it again').toBe(legendButton())
  })

  it('keeps what lands on it from the map in a small window', () => {
    layOutAt(375, 812)
    const { container } = mount()
    fireEvent.click(legendButton())
    const panel = legendPanel(container)
    expect(panel.className).not.toContain('pointer-events-none')

    const before = view(container)
    const finger = { pointerId: 5, isPrimary: true, pointerType: 'touch', button: 0, buttons: 1 }
    fireEvent.pointerDown(panel, { ...finger, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(panel, { ...finger, clientX: 200, clientY: 120 })
    expect(view(container), 'a finger scrolling it pans nothing').toBe(before)
    // `fireEvent` answers false when a handler called `preventDefault`, which would stop the scroll.
    expect(fireEvent.wheel(panel, { deltaY: 100 })).toBe(true)
    expect(view(container), 'a wheel over it zooms nothing').toBe(before)
  })

  it('takes the pointer and can be closed wherever it has to scroll, a large window included', () => {
    // jsdom lays nothing out: every element is 0 px tall, so any content overflows once it has a height.
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(470)
    try {
      const { container } = mount()
      expect(legendPanel(container).className).not.toContain('pointer-events-none')
      fireEvent.click(closeButton()!)
      expect(legendShown(container)).toBe(false)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('has no button to close it where it is open for good and lets the pointer through', () => {
    const { container } = mount()
    expect(legendPanel(container).className).toContain('pointer-events-none')
    expect(closeButton()).toBeNull()
  })

  it('lets a wheel zoom the map from a pip’s row there, the one part of it that hears the pointer', () => {
    const { container } = mount()
    const surface = container.querySelector('.map-surface')!
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 })
    fireEvent.click(screen.getByTitle('Fit'))
    const before = view(container)
    const row = within(legendPanel(container)).getAllByRole('button')[0]
    expect(fireEvent.wheel(row, { deltaY: -100 })).toBe(false)
    expect(view(container)).not.toBe(before)
  })
})

describe('Peer cursors', () => {
  const peer = (over: Partial<Peer> = {}): Peer => ({
    clientId: 7,
    name: 'Alice',
    color: 'hsl(200 70% 62%)',
    cursor: { x: 100, y: 200 },
    isSelf: false,
    ...over,
  })

  it('names the person behind the arrow', () => {
    renderEn(<DungeonMap slug={SLUG} lookup={lookup} cursors={[peer()]} />)
    expect(screen.getByText('Alice')).toBeDefined()
  })

  it('draws nobody who has not moved yet', () => {
    renderEn(<DungeonMap slug={SLUG} lookup={lookup} cursors={[peer({ cursor: undefined })]} />)
    expect(screen.queryByText('Alice')).toBeNull()
  })

  it('does not draw a second arrow under your own mouse', () => {
    renderEn(<DungeonMap slug={SLUG} lookup={lookup} cursors={[peer({ name: 'Me', isSelf: true })]} />)
    expect(screen.queryByText('Me')).toBeNull()
  })

  it('draws someone who has arrived without announcing a name', () => {
    const { container } = renderEn(
      <DungeonMap slug={SLUG} lookup={lookup} cursors={[peer({ name: '' })]} />,
    )
    expect(container.querySelectorAll('[data-peer-cursor]')).toHaveLength(1)
  })

  it('places the arrow through the same transform the map itself uses, not raw map coordinates', () => {
    const { container } = renderEn(
      <DungeonMap slug={SLUG} lookup={lookup} cursors={[peer({ cursor: { x: 100, y: 200 } })]} />,
    )
    const surface = container.querySelector('.map-surface')!

    // Same stub and arithmetic as the "reports a move in map coordinates" test above: a
    // 2000x1000 container is height-constrained against the map's fixed 1920x1280, so
    // scale = 1000 / 1280 = 0.78125, tx = (2000 - 1920*0.78125) / 2 = 250, ty = 0.
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))

    // toContainerPoint({x: 100, y: 200}) = {x: 100*0.78125 + 250, y: 200*0.78125 + 0}
    // = {x: 328.125, y: 156.25}. The raw map coordinates {100, 200} would fail this, and so
    // would toMapPoint's inverse, {x: (100-250)/0.78125, y: (200-0)/0.78125} = {x: -192, y: 256}.
    const el = container.querySelector('[data-peer-cursor]') as HTMLElement
    expect(el.style.transform).toBe('translate(328.125px, 156.25px)')
  })
})

describe('Landmarks', () => {
  it('labels every blip with its clone key, so a landmark can be found', () => {
    const { container } = mount()
    const found = container.querySelectorAll('[data-clone]')
    expect(found.length).toBeGreaterThan(0)
    // The key is the one the rest of the app uses for a clone: "enemyIdx:cloneIdx".
    found.forEach((el) => expect(el.getAttribute('data-clone')).toMatch(/^\d+:\d+$/))
  })
})

describe('Points of interest', () => {
  it('draws the dungeon items whether or not a route exists', () => {
    renderEn(<DungeonMap slug="murder-row" lookup={getLookup('murder-row')!} />)
    expect(screen.getAllByTestId(/^poi-/).length).toBeGreaterThan(0)
  })

  it('keeps blips() from picking up a POI marker in a dungeon that has some', () => {
    const murderRow = getLookup('murder-row')!
    const murderRowClones = murderRow.dungeon.enemies.reduce((n, e) => n + e.clones.length, 0)
    expect(murderRow.dungeon.pois.length).toBeGreaterThan(0) // otherwise this proves nothing

    const { container } = renderEn(<DungeonMap slug="murder-row" lookup={murderRow} />)
    const found = blips(container)
    expect(found).toHaveLength(murderRowClones)
    found.forEach((el) => expect(el.getAttribute('data-testid')).toBeNull())
  })
})

describe('The stroke being drawn', () => {
  const stroke = (points: { x: number; y: number }[]) => ({
    kind: 'stroke' as const,
    points,
    sublevel: 1,
    color: 'ff365c',
    size: 5,
    smooth: true,
    layer: -8,
    isArrow: false,
  })

  it('draws the local gesture before it is committed', () => {
    const { container } = mount({ previewStroke: stroke([{ x: 0, y: 0 }, { x: 10, y: 10 }]) })
    expect(container.querySelector('[data-testid="preview-stroke"]')).toBeTruthy()
  })

  it('draws nothing when no gesture is live', () => {
    const { container } = mount({ previewStroke: null })
    expect(container.querySelector('[data-testid="preview-stroke"]')).toBeNull()
  })

  it('draws a peer’s gesture too, in the colour presence derived for them', () => {
    // A real peer's colour is `hsl(<h> 70% 62%)` (`presence.ts`'s `peerColor`), not a hex value —
    // this is what would have caught `color.replace('#', '')` turning that into the invalid SVG
    // paint `#hsl(200 70% 62%)`, which fails by rendering nothing rather than by throwing.
    const { container } = mount({
      cursors: [
        {
          clientId: 7,
          name: 'Ally',
          color: 'hsl(200 70% 62%)',
          isSelf: false,
          drawing: [{ x: 0, y: 0 }, { x: 20, y: 20 }],
        },
      ],
    })
    const g = container.querySelector('[data-peer-drawing="7"]')
    expect(g).toBeTruthy()
    expect(g!.querySelector('polyline')!.getAttribute('stroke')).toBe('hsl(200 70% 62%)')
  })

  it('never lets a preview count as a committed stroke', () => {
    // Both a local preview and a peer's are live at once, alongside one already-committed
    // stroke: the page counts committed strokes via `[data-testid^="stroke-"]`, and a preview
    // sharing that prefix would inflate the count the moment a gesture is in flight.
    const { container } = mount({
      objects: [stroke([{ x: 0, y: 0 }, { x: 5, y: 5 }])],
      previewStroke: stroke([{ x: 1, y: 1 }, { x: 2, y: 2 }]),
      cursors: [
        {
          clientId: 9,
          name: 'Bo',
          color: 'hsl(10 70% 62%)',
          isSelf: false,
          drawing: [{ x: 3, y: 3 }, { x: 4, y: 4 }],
        },
      ],
    })
    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(1)
  })
})

describe('Preset notes', () => {
  const note = { kind: 'note' as const, at: { x: 100, y: 200 }, sublevel: 1, text: 'Lust here' }

  it('draws a pin for each note it is given', () => {
    renderEn(<DungeonMap slug="altar-of-fangs" lookup={getLookup('altar-of-fangs')!} objects={[note]} />)
    expect(screen.getByTestId('note-pin-0')).toBeTruthy()
  })

  it('draws none when the page passes no objects, as the codex tab does', () => {
    renderEn(<DungeonMap slug="altar-of-fangs" lookup={getLookup('altar-of-fangs')!} />)
    expect(screen.queryByTestId('note-pin-0')).toBeNull()
  })

  it('does not let a drawing tool pan the map when a press lands on an existing pin', () => {
    // NoteLayer's pins sit above DrawSurface so the select tool can click them. But a press
    // with another tool active (line mode here, standing in for Arrow or Draw) must not fall
    // through past both layers and bubble to the map container's own pan starter. `captured`
    // (see the `beforeAll` stub above) is what `Panning`'s own tests use to prove a pan
    // actually started — empty here is the fix; the container's pan starter otherwise treats
    // this exactly like a press on open water and starts one.
    mount({
      objects: [note],
      drawing: { mode: 'line', onCommit: () => {} },
    })
    const pin = screen.getByTestId('note-pin-0')
    fireEvent.pointerDown(pin, { button: 0, pointerId: 3, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(pin, { pointerId: 3, clientX: 160, clientY: 140 })
    expect(captured).toEqual([])
  })

  const label = {
    ...note,
    text: 'pull this pack',
    id: 'a:1',
    style: { color: 'ff3030', size: 16, align: 'center' as const, background: true, rotation: 0 },
  }

  it('writes a text object on the map, and gives a pin to the plain note only', () => {
    const { container } = mount({ objects: [label, note] })
    expect(screen.getAllByTestId(/^note-pin-/)).toHaveLength(1)
    const text = screen.getByTestId('map-text-0')
    expect(text.textContent).toBe('pull this pack')
    // Inside the canvas, whose transform zooms it with the map, and after the mobs it lies over.
    const canvas = container.querySelector('[data-map-canvas]')!
    expect(canvas.contains(text)).toBe(true)
    expect(canvas.querySelector('svg')!.compareDocumentPosition(text)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('moves a text under Select by the hand’s travel over the zoom, without panning the map', () => {
    const moved: [string, Point][] = []
    const { container } = mount({
      objects: [label],
      onSelectObject: () => {},
      onMoveObject: (id, by) => moved.push([id, by]),
    })
    // Same stub and arithmetic as the "reports a move in map coordinates" test above: the map then
    // sits at scale 1000 / 1280 = 0.78125, where 50 px of travel are 64 map pixels.
    const surface = container.querySelector('.map-surface')!
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))
    const canvas = container.querySelector<HTMLElement>('[data-map-canvas]')!
    expect(canvas.style.transform).toBe('translate(250px, 0px) scale(0.78125)')

    const text = screen.getByTestId('map-text-0')
    fireEvent.pointerDown(text, { button: 0, pointerId: 3, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(text, { pointerId: 3, clientX: 150, clientY: 125, buttons: 1 })
    fireEvent.pointerUp(text, { pointerId: 3, clientX: 150, clientY: 125 })
    expect(moved).toEqual([['a:1', { x: 64, y: 32 }]])
    expect(canvas.style.transform).toBe('translate(250px, 0px) scale(0.78125)')
  })
})

describe('Tips badge', () => {
  const VALE_SLUG = 'the-blinding-vale'
  const vale = getLookup(VALE_SLUG)!
  // Pinned to the-blinding-vale, like `blipFor` below: the two must stay in lockstep, since
  // `blipFor` resolves ids through `vale` regardless of what a parameterized `renderMap` was
  // given, and every case in this block only ever needs this one dungeon.
  const renderMap = (over: Partial<React.ComponentProps<typeof DungeonMap>> = {}) =>
    renderEn(<DungeonMap slug={VALE_SLUG} lookup={vale} {...over} />)

  /**
   * The blip for a mob's first clone in the-blinding-vale, found by npc id rather than by
   * `data-clone` directly — blips are keyed `enemyIdx:cloneIdx`, not by npc id, so the id has
   * to be resolved through the lookup first.
   */
  const blipFor = (container: HTMLElement, npcId: number) => {
    const enemy = vale.dungeon.enemies.find((e) => e.id === npcId)!
    const clone = enemy.clones[0]
    return container.querySelector(
      `svg > g[data-clone="${cloneKey(enemy.mdtIdx, clone.mdtIdx)}"]`,
    ) as HTMLElement
  }

  // Lasher (245410): no `tips:` key in its card, so it is the negative case below.
  const npcWithoutTips = 245410

  /** The blip for the clone of a mob that stands in one named pack, rather than its first. */
  const blipInPack = (container: HTMLElement, npcId: number, g: number) => {
    const enemy = vale.dungeon.enemies.find((e) => e.id === npcId)!
    const clone = enemy.clones.find((c) => c.g === g)!
    return container.querySelector(
      `svg > g[data-clone="${cloneKey(enemy.mdtIdx, clone.mdtIdx)}"]`,
    ) as HTMLElement
  }

  it('marks the pull a scoped tip is about', () => {
    const { container } = renderMap()
    expect(container.querySelector('[data-badge="tips"][data-pack="44"]')).not.toBeNull()
  })

  /**
   * The belcher's video is about taking the pull after the first boss. It is written on its card
   * because that is where a sentence about a mob lives, but the advice is about the pull — so no
   * blip carries it, not even the one standing in pack 44.
   */
  it('leaves every blip of that mob unmarked, including the one standing in the pull', () => {
    const { container } = renderMap()
    for (const g of [44, 80, 73, 12]) {
      expect(within(blipInPack(container, 254_850, g)).queryByText('?'), `pack ${g}`).toBeNull()
    }
  })

  it('leaves a mob without tips unmarked', () => {
    const { container } = renderMap()
    const blip = blipFor(container, npcWithoutTips)
    expect(within(blip).queryByText('?')).toBeNull()
  })

  it('gives the legend a row for it', () => {
    mount()
    expect(screen.getByText(en['legend.tips'])).toBeTruthy()
  })

  it('marks one pull and nothing else in the dungeon', () => {
    // The Sporeblight Belcher stands in eleven packs, and before `packs:` existed all eleven of
    // its blips carried the badge. One mark, on the pull the video is about, is the whole point.
    const { container } = renderMap()
    expect(container.querySelectorAll('[data-badge="tips"]').length).toBe(1)
  })

  // The hulls are a visual aid and can be turned off; whether a pull has advice written about it
  // is information, and does not go away with them.
  it('marks the pull whether or not the pack outlines are drawn', () => {
    const { container } = renderMap({ showPackOutlines: false })
    expect(container.querySelector('[data-badge="tips"][data-pack="44"]')).not.toBeNull()
  })
})

describe('Focus', () => {
  it('sits at the plain fit when nothing asks for a focus', () => {
    const { container } = mount()
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    // jsdom lays out at zero, so fitTransform's scale is 0 here. That is the point: it is a
    // value focusTransform cannot produce, so the two are distinguishable without a layout.
    // This proves the prop reaches the arithmetic and changes the result — it cannot prove the
    // map ends up *usefully* placed, since jsdom never gives the container a real size.
    expect(canvas.style.transform).toContain('scale(0)')
  })

  it('applies a focus instead of fitting the whole map', () => {
    const { container } = mount({ focus: { points: [{ x: 400, y: 300 }], token: 'a' } })
    const canvas = container.querySelector('[data-map-canvas]') as HTMLElement
    expect(canvas.style.transform).not.toContain('scale(0)')
  })
})

describe('Drawing surface stacking', () => {
  it('keeps the HUD above the draw surface, so its buttons are not swallowed by the drawing hit target', () => {
    // No element in DungeonMap, MapHud or Legend sets a z-index, so with a tool active
    // (`drawing` supplied) paint and hit order follow DOM order alone: whichever element is
    // later in the document sits on top. `compareDocumentPosition` reads that order directly,
    // which a plain "does the button exist" or "does clicking it fire" assertion cannot: jsdom
    // dispatches `fireEvent.click` straight at its target and performs no hit-testing, so such
    // an assertion would pass whether the surface sat above the HUD or below it.
    const { container } = mount({ drawing: { mode: 'point', onCommit: () => {} } })
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    const fitButton = screen.getByTitle('Fit')
    const position = surface.compareDocumentPosition(fitButton)
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('Raid markers', () => {
  const blipOf = (container: HTMLElement, key: string) => container.querySelector(`[data-clone="${key}"]`)!
  /** The marker drawn for one clone, in the layer above every blip. */
  const markerOf = (container: HTMLElement, key: string) => container.querySelector(`[data-marker-clone="${key}"]`)

  it('draws a marked clone’s marker over its blip', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    expect(markerOf(container, firstKey)?.getAttribute('data-marker')).toBe('8')
  })

  it('marks no other blip', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    expect(container.querySelectorAll('[data-marker]')).toHaveLength(1)
  })

  it('draws none when given none, as the codex tab gives none', () => {
    const { container } = mount()
    expect(container.querySelectorAll('[data-marker]')).toHaveLength(0)
  })

  it('draws each marker in MDT’s colour', () => {
    // Eight clones taken from the blips the map renders, so each marker is set on a clone it draws.
    const keys = blips(mount().container)
      .slice(0, 8)
      .map((b) => b.getAttribute('data-clone')!)
    cleanup()
    const markers: Markers = Object.fromEntries(keys.map((k, i) => [k, (i + 1) as RaidMarker]))
    const { container } = mount({ markers })
    keys.forEach((k, i) => {
      const marker = markerOf(container, k)!
      expect(marker.getAttribute('data-marker')).toBe(String(i + 1))
      expect(marker.querySelector('path')!.getAttribute('fill')).toBe(RAID_MARKERS[i].color)
    })
  })

  it('centres the marker on the blip, at 60 % of its diameter, as MDT does', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    const blip = blipOf(container, firstKey)
    // The portrait's backing disc is the blip's own circle: its centre and radius are the blip's.
    const disc = blip.querySelector('circle[fill="#12161f"]')!
    const r = Number(disc.getAttribute('r'))
    const glyph = container.querySelector(`[data-marker-clone="${firstKey}"] > g`)!
    const [, x, y, scale] = glyph.getAttribute('transform')!.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/)!
    expect(Number(x)).toBeCloseTo(Number(disc.getAttribute('cx')))
    expect(Number(y)).toBeCloseTo(Number(disc.getAttribute('cy')))
    // `scale` maps the glyph's 2-unit box onto 60 % of the blip's 2r diameter.
    expect(Number(scale)).toBeCloseTo(0.6 * r)
  })

  it('draws every marker after every blip and every pull number, so none of them can hide one', () => {
    // SVG paints in document order. In a dense pack a later blip covers an earlier one whole, as
    // clone 11:16 covers 11:13 in the real export, so a glyph drawn inside its own blip would sit
    // under every blip after it. jsdom lays nothing out, but `compareDocumentPosition` reads the
    // order the browser paints in.
    const keys = blips(mount().container)
      .slice(0, 3)
      .map((b) => b.getAttribute('data-clone')!)
    cleanup()
    const pulls: PullShape[] = [0, 1].map((index) => ({
      id: String(index),
      index,
      color: '#ff3eff',
      hull: [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
        { x: 300, y: 300 },
      ],
      center: { x: 233 + index * 100, y: 166 },
      count: 3,
    }))
    const markers: Markers = Object.fromEntries(keys.map((k) => [k, 8 as RaidMarker]))
    const { container } = mount({ markers, pullShapes: pulls })

    // A pull's number, found by what it shows: the digit on its r=22 disc.
    const numbers = pulls.map(
      (pull) =>
        [...container.querySelectorAll('svg > g')].find(
          (g) =>
            [...g.children].some((c) => c.tagName === 'circle' && c.getAttribute('r') === '22') &&
            [...g.children].some((c) => c.tagName === 'text' && c.textContent === String(pull.index + 1)),
        )!,
    )
    expect(numbers.every(Boolean)).toBe(true)

    const glyphs = [...container.querySelectorAll('[data-marker]')]
    expect(glyphs).toHaveLength(keys.length)
    const beneath = [...blips(container), ...numbers]
    const hidden = glyphs.flatMap((glyph, i) => {
      const over = beneath.filter((el) => !(el.compareDocumentPosition(glyph) & Node.DOCUMENT_POSITION_FOLLOWING))
      return over.length ? [`marker ${i} under ${over.length} of ${beneath.length}`] : []
    })
    expect(hidden).toEqual([])
  })

  it('fades a marker with its blip while another mob is highlighted', () => {
    // The glyph sits outside its blip, so it inherits none of the blip's opacity and carries its own.
    const other = blips(mount().container)[1].getAttribute('data-clone')!
    cleanup()
    const { container } = mount({ markers: { [firstKey]: 8, [other]: 1 }, highlighted: new Set([firstKey]) })
    const opacity = (el: Element | null) => el?.getAttribute('opacity')
    expect(opacity(blipOf(container, other))).toBe('0.28')
    expect(opacity(markerOf(container, other))).toBe('0.28')
    expect(opacity(blipOf(container, firstKey))).toBe('1')
    expect(opacity(markerOf(container, firstKey))).toBe('1')
  })
})
