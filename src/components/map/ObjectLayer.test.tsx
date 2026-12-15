// ABOUTME: Tests how a stroke is drawn: its polyline, its width, its caps, its arrow head, its gaps.
// ABOUTME: Geometry is asserted on attributes, which is the one thing jsdom reports faithfully.

// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MAP_SCALE, type Point } from '../../lib/geometry'
import type { MdtStroke } from '../../lib/mdt/objects'
import { renderEn } from '../../test/render'
import ObjectLayer from './ObjectLayer'

afterEach(cleanup)

beforeAll(() => {
  // jsdom implements neither method; a confirmed drag captures the pointer.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

const svg = ({ children }: { children: ReactNode }) => <svg>{children}</svg>

const line: MdtStroke = {
  kind: 'stroke',
  points: [
    { x: 10, y: 20 },
    { x: 30, y: 40 },
  ],
  sublevel: 1,
  color: 'ff3eff',
  size: 5,
  smooth: true,
  layer: 0,
  isArrow: false,
}

describe('ObjectLayer', () => {
  it('draws a stroke as one polyline through its points, in order', () => {
    const { container } = renderEn(<ObjectLayer strokes={[line]} />, { wrapper: svg })
    const polyline = container.querySelector('polyline')!
    expect(polyline.getAttribute('points')).toBe('10,20 30,40')
    expect(polyline.getAttribute('stroke')).toBe('#ff3eff')
  })

  it("takes its width from MDT's own 0.3 factor, in map pixels", () => {
    const { container } = renderEn(<ObjectLayer strokes={[line]} />, { wrapper: svg })
    expect(container.querySelector('polyline')!.getAttribute('stroke-width')).toBe(
      String(5 * 0.3 * MAP_SCALE),
    )
  })

  it('rounds the caps of a smooth stroke, the way MDT circles its joints', () => {
    const { container } = renderEn(<ObjectLayer strokes={[line]} />, { wrapper: svg })
    expect(container.querySelector('polyline')!.getAttribute('stroke-linecap')).toBe('round')
  })

  it('leaves the caps square when the stroke is not smooth', () => {
    const { container } = renderEn(<ObjectLayer strokes={[{ ...line, smooth: false }]} />, { wrapper: svg })
    expect(container.querySelector('polyline')!.getAttribute('stroke-linecap')).toBe('butt')
  })

  it('gives an arrow a head, and a plain line none', () => {
    const { container } = renderEn(<ObjectLayer strokes={[line, { ...line, isArrow: true }]} />, {
      wrapper: svg,
    })
    expect(container.querySelectorAll('polygon')).toHaveLength(1)
  })

  it('draws nothing at all when there is no stroke', () => {
    const { container } = renderEn(<ObjectLayer strokes={[]} />, { wrapper: svg })
    expect(container.querySelector('polyline')).toBeNull()
  })
})

describe('An arrow’s head', () => {
  const arrow: MdtStroke = { ...line, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], isArrow: true }

  /** The head's three corners, tip first, as numbers rather than as an attribute string. */
  const corners = (stroke: MdtStroke) => {
    const { container } = renderEn(<ObjectLayer strokes={[stroke]} />, { wrapper: svg })
    return container
      .querySelector('polygon')!
      .getAttribute('points')!
      .split(' ')
      .map((pair) => {
        const [x, y] = pair.split(',').map(Number)
        return { x, y }
      })
  }

  it('is as wide as MDT’s triangle box, not as wide as the shaft it caps', () => {
    // MDT draws the head from `d[1] * scale` and the shaft from `d[1] * 0.3 * scale`
    // (`Modules/PresetObjects.lua`, `DrawTriangle` on a size × size texture), so the head is
    // more than three times the width of its own line. Deriving it from the shaft width is what
    // made it read as a nub on a stick.
    const [, left, right] = corners(arrow)
    expect(Math.hypot(right.x - left.x, right.y - left.y)).toBeCloseTo(5 * MAP_SCALE, 6)
  })

  it('is centred on the last point, so its tip overhangs the line', () => {
    // MDT anchors the texture "CENTER" on the stroke's end rather than resting its tip there.
    const [tip, left, right] = corners(arrow)
    const base = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
    expect((tip.x + base.x) / 2).toBeCloseTo(100, 6)
    expect((tip.y + base.y) / 2).toBeCloseTo(0, 6)
    expect(tip.x).toBeGreaterThan(100)
  })

  it('points along the last segment, not along a stored angle', () => {
    const [tip] = corners(arrow)
    expect(tip.y).toBeCloseTo(0, 6)
    expect(tip.x).toBeGreaterThan(100)
  })

  it('turns with the line, so a head is never left pointing the old way', () => {
    const down: MdtStroke = { ...arrow, points: [{ x: 0, y: 0 }, { x: 0, y: 100 }] }
    const [tip] = corners(down)
    expect(tip.x).toBeCloseTo(0, 6)
    expect(tip.y).toBeGreaterThan(100)
  })
})

describe('A stroke partly erased in MDT', () => {
  // Three pieces, the middle one a dot.
  const erased: MdtStroke = {
    ...line,
    id: 'e',
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 50, y: 0 },
      { x: 90, y: 0 },
      { x: 100, y: 0 },
      { x: 110, y: 5 },
    ],
    breaks: [2, 3],
  }
  const PIECES = ['0,0 10,0', '50,0 50,0', '90,0 100,0 110,5']
  const pointsIn = (container: Element, selector: string) =>
    [...container.querySelectorAll(selector)].map((el) => el.getAttribute('points'))

  it('draws one line for each piece, and none across a gap', () => {
    const { container } = renderEn(<ObjectLayer strokes={[erased]} />, { wrapper: svg })
    expect(pointsIn(container, 'polyline')).toEqual(PIECES)
    // Still one stroke, with the width, the colour and the caps of one.
    expect(container.querySelectorAll('[data-testid^="stroke-"]')).toHaveLength(1)
    for (const piece of container.querySelectorAll('polyline')) {
      expect(piece.getAttribute('stroke')).toBe('#ff3eff')
      expect(piece.getAttribute('stroke-width')).toBe(String(5 * 0.3 * MAP_SCALE))
      expect(piece.getAttribute('stroke-linecap')).toBe('round')
    }
  })

  it('has a halo and a hit target for each piece, and none across a gap', () => {
    const { container } = renderEn(<ObjectLayer strokes={[erased]} selectedId="e" onSelect={() => {}} />, { wrapper: svg })
    expect(pointsIn(container, '[stroke="var(--color-gold-400)"]')).toEqual(PIECES)
    expect(pointsIn(container, '[data-hit="e"]')).toEqual(PIECES)
  })

  it('can be reached by a piece that is a dot, as far as the dot is drawn', () => {
    // A line of no length has no area under square caps, so the dot needs round ones to be hit. The
    // other bands stay square: round caps would carry them into the gap.
    const capsOf = (stroke: MdtStroke) => {
      const { container } = renderEn(<ObjectLayer strokes={[stroke]} onSelect={() => {}} />, { wrapper: svg })
      return [...container.querySelectorAll('[data-hit]')].map((band) => band.getAttribute('stroke-linecap'))
    }
    expect(capsOf(erased)).toEqual(['butt', 'round', 'butt'])
    // MDT draws no circle for a stroke that is not smooth, so nothing shows there, and nothing answers.
    expect(capsOf({ ...erased, smooth: false })).toEqual(['butt', 'butt', 'butt'])
  })

  it('is selected whole, whichever piece is clicked', () => {
    const picked: string[] = []
    const { container } = renderEn(<ObjectLayer strokes={[erased]} onSelect={(id) => picked.push(id)} />, { wrapper: svg })
    for (const band of container.querySelectorAll('[data-hit]')) fireEvent.click(band)
    expect(picked).toEqual(['e', 'e', 'e'])
  })

  it('is dragged whole by any of its pieces, in one move', () => {
    const moves: [string, Point][] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[erased]} scale={0.5} onSelect={() => {}} onMove={(id, by) => moves.push([id, by])} />,
      { wrapper: svg },
    )
    const last = [...container.querySelectorAll('[data-hit]')].at(-1)!
    fireEvent.pointerDown(last, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(last, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBe('translate(80 40)')
    fireEvent.pointerUp(last, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([['e', { x: 80, y: 40 }]])
  })

  it('keeps the head of an arrow on the last point left', () => {
    // MDT's own arrows have one segment, so only a string written by hand holds such an arrow. MDT
    // draws its head where `l` ends (`Modules/PresetObjects.lua:232-236`).
    const { container } = renderEn(
      <ObjectLayer strokes={[{ ...erased, points: erased.points.slice(0, 5), isArrow: true }]} />,
      { wrapper: svg },
    )
    const [tip, left, right] = container
      .querySelector('polygon')!
      .getAttribute('points')!
      .split(' ')
      .map((pair) => pair.split(',').map(Number))
    expect((tip[0] + (left[0] + right[0]) / 2) / 2).toBeCloseTo(100, 6)
    expect(tip[0]).toBeGreaterThan(100)
    expect(tip[1]).toBeCloseTo(0, 6)
  })
})

describe('Selecting a stroke', () => {
  const stroke = (id: string): MdtStroke => ({
    kind: 'stroke',
    points: [{ x: 0, y: 0 }, { x: 100, y: 100 }],
    sublevel: 1,
    color: 'ff365c',
    size: 5,
    smooth: true,
    layer: -8,
    isArrow: false,
    id,
  })

  it('is inert to the pointer when nothing can select it', () => {
    const { container } = renderEn(
      <svg>
        <ObjectLayer strokes={[stroke('a')]} />
      </svg>,
    )
    expect(container.querySelector('[data-hit="a"]')).toBeNull()
  })

  it('grows a hit target once selection is possible', () => {
    const { container } = renderEn(
      <svg>
        <ObjectLayer strokes={[stroke('a')]} onSelect={() => {}} />
      </svg>,
    )
    const hit = container.querySelector('[data-hit="a"]')!
    expect(hit).toBeTruthy()
    // Wider than the stroke, or a thin line would be impossible to hit.
    expect(Number(hit.getAttribute('stroke-width'))).toBeGreaterThan(5 * 0.3)
  })

  it('reports which stroke was clicked', () => {
    const picked: string[] = []
    const { container } = renderEn(
      <svg>
        <ObjectLayer strokes={[stroke('a')]} onSelect={(id) => picked.push(id)} />
      </svg>,
    )
    fireEvent.click(container.querySelector('[data-hit="a"]')!)
    expect(picked).toEqual(['a'])
  })

  it('marks the selected stroke, so a reader can see which it is', () => {
    const { container } = renderEn(
      <svg>
        <ObjectLayer strokes={[stroke('a')]} selectedId="a" onSelect={() => {}} />
      </svg>,
    )
    expect(container.querySelector('[data-selected="true"]')).toBeTruthy()
  })

  it('does not mark a stroke with no id as selected, even when selectedId is unset', () => {
    // A preview of a stroke being drawn carries no id, so `selectedId === stroke.id`
    // (`undefined === undefined`) must not read as a match.
    const preview: MdtStroke = { ...stroke('placeholder'), id: undefined }
    const { container } = renderEn(
      <svg>
        <ObjectLayer strokes={[preview]} onSelect={() => {}} />
      </svg>,
    )
    expect(container.querySelector('[data-selected="true"]')).toBeNull()
    expect(container.querySelector('[data-hit]')).toBeNull()
  })
})

describe('Dragging a stroke', () => {
  const withId: MdtStroke = { ...line, id: 's1' }
  const press = (band: Element, to: { x: number; y: number }) => {
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(band, { clientX: to.x, clientY: to.y, pointerId: 1, buttons: 1 })
    fireEvent.pointerUp(band, { clientX: to.x, clientY: to.y, pointerId: 1 })
  }

  it('reports one move, the hand’s travel over the scale', () => {
    const moves: [string, Point][] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={(id, by) => moves.push([id, by])} />,
      { wrapper: svg },
    )
    press(container.querySelector('[data-hit]')!, { x: 140, y: 220 })
    expect(moves).toEqual([['s1', { x: 80, y: 40 }]])
  })

  it('draws the stroke where the hand has carried it until the release', () => {
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(band, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    // In map pixels: the layer is inside the map's own transform.
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBe('translate(80 40)')
    fireEvent.pointerUp(band, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBeNull()
  })

  it('still selects on a plain click', () => {
    const picked: string[] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={(id) => picked.push(id)} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    press(band, { x: 100, y: 200 })
    fireEvent.click(band)
    expect(picked).toEqual(['s1'])
  })

  it('does not select the stroke it just dragged', () => {
    const picked: string[] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={(id) => picked.push(id)} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    press(band, { x: 140, y: 220 })
    fireEvent.click(band)
    expect(picked).toEqual([])
  })

  it('draws the stroke back in place when the tool goes mid-drag', () => {
    // Escape drops the tool: the layer loses `onSelect` and `onMove`, and its band unmounts under
    // the hand, so no release or cancel will ever reach it.
    const moves: unknown[] = []
    const { container, rerender } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={(id, by) => moves.push([id, by])} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(band, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBe('translate(80 40)')

    rerender(<ObjectLayer strokes={[withId]} scale={0.5} />)

    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBeNull()
    expect(moves).toEqual([])
  })

  it('selects on the first click under Erase after a drag that fired none', () => {
    // A touch drag fires no click, so the flag its release left would eat Erase's first tap.
    const picked: string[] = []
    const { container, rerender } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={() => {}} />,
      { wrapper: svg },
    )
    press(container.querySelector('[data-hit]')!, { x: 140, y: 220 })

    rerender(<ObjectLayer strokes={[withId]} scale={0.5} onSelect={(id) => picked.push(id)} />)
    const band = container.querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 2 })
    fireEvent.click(band)

    expect(picked).toEqual(['s1'])
  })

  it('keeps the press from the map while it can drag, and lets it through under Erase', () => {
    // Under Select the band is a handle, so the map must not start a pan under it. Under Erase it
    // only clicks, and the press reaches the map as it always has (`e2e/drawing.spec.ts`).
    const heard: string[] = []
    const mapWith = (props: Partial<React.ComponentProps<typeof ObjectLayer>>) =>
      renderEn(
        <g onPointerDown={() => heard.push('map')}>
          <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} {...props} />
        </g>,
        { wrapper: svg },
      )
    const { container } = mapWith({ onMove: () => {} })
    fireEvent.pointerDown(container.querySelector('[data-hit]')!, { clientX: 100, clientY: 200, pointerId: 1 })
    expect(heard).toEqual([])
    cleanup()
    const erasing = mapWith({})
    fireEvent.pointerDown(erasing.container.querySelector('[data-hit]')!, { clientX: 100, clientY: 200, pointerId: 1 })
    expect(heard).toEqual(['map'])
  })
})
