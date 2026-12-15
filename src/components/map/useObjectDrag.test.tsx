// ABOUTME: Tests the drag pins, texts and strokes share: the threshold, the translation over the scale,
// ABOUTME: the preview while it moves, and the click its release fires, swallowed once.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Point } from '../../lib/geometry'
import { renderEn } from '../../test/render'
import { useObjectDrag } from './useObjectDrag'

/** The harness needs no words, but every component test mounts through the locale provider. */
const render = renderEn

afterEach(cleanup)

beforeAll(() => {
  // jsdom implements neither method.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

/** Two objects under one drag, as a layer holds several: `a` and `b`. */
function Harness({
  scale = 0.5,
  onMove,
  onClick,
}: {
  scale?: number
  onMove?: (id: string, by: Point) => void
  onClick?: (id: string) => void
}) {
  const drag = useObjectDrag(scale, onMove)
  return (
    <div data-testid="layer" data-dragging={drag.dragging ? `${drag.dragging.id} ${drag.dragging.by.x} ${drag.dragging.by.y}` : ''}>
      {['a', 'b'].map((id) => (
        <div
          key={id}
          data-testid={id}
          onPointerDown={(e) => drag.press(id, e)}
          onPointerMove={(e) => drag.move(id, e)}
          onPointerUp={(e) => drag.release(id, e)}
          onPointerCancel={(e) => drag.cancel(id, e)}
          onClick={() => {
            if (!drag.swallowClick()) onClick?.(id)
          }}
        >
          <span data-testid={`${id}-words`} />
        </div>
      ))}
    </div>
  )
}

const drag = (el: HTMLElement, to: { x: number; y: number }) => {
  fireEvent.pointerDown(el, { clientX: 100, clientY: 200, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: to.x, clientY: to.y, pointerId: 1, buttons: 1 })
  fireEvent.pointerUp(el, { clientX: to.x, clientY: to.y, pointerId: 1 })
}

describe('useObjectDrag', () => {
  it('reports one move on release, the hand’s travel over the scale', () => {
    const moves: [string, Point][] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    // (140 − 100) / 0.5 = 80, (220 − 200) / 0.5 = 40
    expect(moves).toEqual([['a', { x: 80, y: 40 }]])
  })

  it('reports nothing for a press that stays under the threshold, and lets its click through', () => {
    const moves: unknown[] = []
    const clicks: string[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 103, y: 202 })
    fireEvent.click(screen.getByTestId('a'))
    expect(moves).toEqual([])
    expect(clicks).toEqual(['a'])
  })

  it('swallows the click its own release fires, and only that one', () => {
    const clicks: string[] = []
    render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual([])
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual(['a'])
  })

  it('lets the next press’s click through when no click followed a drag', () => {
    // A touch drag fires no click after it: a flag left set would eat the next tap.
    const clicks: string[] = []
    render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    drag(screen.getByTestId('a'), { x: 100, y: 200 })
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual(['a'])
  })

  it('shows the travel while the hand moves, and nothing once released', () => {
    render(<Harness onMove={() => {}} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('a 80 40')
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  it('moves nothing when the browser cancels the gesture', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerCancel(a, { pointerId: 1 })
    expect(moves).toEqual([])
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  /** The elements that take the pointer while `run` runs, in order. jsdom only lets us see them ask. */
  const takers = (run: () => void) => {
    const taken: (string | undefined)[] = []
    const capture = vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(function (this: Element) {
      taken.push((this as HTMLElement).dataset.testid)
    })
    try {
      run()
    } finally {
      capture.mockRestore()
    }
    return taken
  }

  it('holds the pointer from the press on what was pressed, and on the object once the drag is confirmed', () => {
    // The browser aims the click at whatever holds the pointer: held by the object from the press, a
    // click on something inside it would land on the object instead.
    render(<Harness onMove={() => {}} />)
    const words = screen.getByTestId('a-words')
    expect(takers(() => fireEvent.pointerDown(words, { clientX: 100, clientY: 200, pointerId: 1 }))).toEqual(['a-words'])
    expect(takers(() => fireEvent.pointerMove(words, { clientX: 102, clientY: 201, pointerId: 1, buttons: 1 }))).toEqual([])
    expect(takers(() => fireEvent.pointerMove(words, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 }))).toEqual(['a'])
    expect(takers(() => fireEvent.pointerMove(words, { clientX: 150, clientY: 220, pointerId: 1, buttons: 1 }))).toEqual([])
  })

  it('leaves the pointer alone for a press that can drag nothing', () => {
    const { rerender } = render(<Harness />)
    const a = screen.getByTestId('a')
    expect(takers(() => fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 }))).toEqual([])
    rerender(<Harness onMove={() => {}} />)
    expect(takers(() => fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1, button: 2 }))).toEqual([])
  })

  it('starts no drag from a button other than the primary', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1, button: 2 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
  })

  it('ignores another object’s events while one is pressed', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    fireEvent.pointerDown(screen.getByTestId('a'), { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(screen.getByTestId('b'), { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerUp(screen.getByTestId('b'), { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  it('abandons a drag when another object is pressed, and drags the new one', () => {
    const moves: [string, Point][] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    const b = screen.getByTestId('b')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerDown(b, { clientX: 300, clientY: 300, pointerId: 2 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
    fireEvent.pointerMove(b, { clientX: 340, clientY: 320, pointerId: 2, buttons: 1 })
    fireEvent.pointerUp(b, { clientX: 340, clientY: 320, pointerId: 2 })
    expect(moves).toEqual([['b', { x: 80, y: 40 }]])
  })

  it('takes the next press after the dragged object vanished', () => {
    const moves: [string, Point][] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    const b = screen.getByTestId('b')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    // `a` is gone from here on: no further event reaches it.
    fireEvent.pointerDown(b, { clientX: 300, clientY: 300, pointerId: 2 })
    fireEvent.pointerMove(b, { clientX: 340, clientY: 320, pointerId: 2, buttons: 1 })
    fireEvent.pointerUp(b, { clientX: 340, clientY: 320, pointerId: 2 })
    expect(moves).toEqual([['b', { x: 80, y: 40 }]])
  })

  it('ignores a second pointer on the object being dragged', () => {
    const moves: [string, Point][] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerMove(a, { clientX: 500, clientY: 500, pointerId: 2, buttons: 1 })
    fireEvent.pointerUp(a, { clientX: 500, clientY: 500, pointerId: 2 })
    expect(moves).toEqual([])
    expect(screen.getByTestId('layer').dataset.dragging).toBe('a 80 40')
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([['a', { x: 80, y: 40 }]])
  })

  it('starts no drag from hovering over an object whose press was released elsewhere', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    // The release happened off the element, so no pointerUp reached it.
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 0 })
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
    expect(moves).toEqual([])
  })

  it('drops a confirmed drag whose button was let go unseen', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    fireEvent.pointerMove(a, { clientX: 160, clientY: 220, pointerId: 1, buttons: 0 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
    fireEvent.pointerUp(a, { clientX: 160, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
  })

  it('drops a confirmed drag when the way to move goes, and reports nothing on release', () => {
    // Escape drops the tool mid-gesture, and the layer stops passing `onMove`.
    const moves: unknown[] = []
    const onMove = (id: string, by: Point) => moves.push([id, by])
    const { rerender } = render(<Harness onMove={onMove} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('a 80 40')

    rerender(<Harness />)

    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
  })

  it('swallows the click a release fires after the way to move went mid-drag, and only that one', () => {
    // Escape drops the tool mid-gesture, yet the hand is still down and its release still clicks.
    const clicks: string[] = []
    const { rerender } = render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })

    rerender(<Harness onClick={(id) => clicks.push(id)} />)
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.click(a)
    expect(clicks).toEqual([])
    fireEvent.click(a)
    expect(clicks).toEqual(['a'])
  })

  it('lets the click through when the way to move went before the press crossed the threshold', () => {
    const clicks: string[] = []
    const { rerender } = render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 102, clientY: 201, pointerId: 1, buttons: 1 })

    rerender(<Harness onClick={(id) => clicks.push(id)} />)
    fireEvent.pointerUp(a, { clientX: 102, clientY: 201, pointerId: 1 })
    fireEvent.click(a)
    expect(clicks).toEqual(['a'])
  })

  it('starts nothing when there is no way to move', () => {
    render(<Harness />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1, buttons: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })
})
