// ABOUTME: The drag a pin, a text and a stroke share under Select: a press, travel past a threshold, a release.
// ABOUTME: Reports one translation in map pixels on release, and swallows the click that follows it.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../lib/geometry'

/** How far a press must travel, in container pixels, before it reads as a drag rather than a
    click. Matches `DungeonMap`'s own pan threshold, for the same reason: below it, a hand is not
    yet steady enough to mean "move this", and a plain click must still land as one. */
const DRAG_THRESHOLD = 4

export interface ObjectDrag {
  /** The object a confirmed drag carries, and how far so far, in map pixels. */
  dragging: { id: string; by: Point } | null
  /** A press on object `id`. Only the primary button starts a drag, and only with `onMove`. */
  press(id: string, e: ReactPointerEvent<Element>): void
  move(id: string, e: ReactPointerEvent<Element>): void
  release(id: string, e: ReactPointerEvent<Element>): void
  /** The browser took the gesture back, a touch interrupted say: nothing moves. */
  cancel(id: string, e: ReactPointerEvent<Element>): void
  /** Whether the `click` now arriving is the one a drag's release fires, which the caller drops. */
  swallowClick(): boolean
}

/**
 * The drag of `NoteLayer`'s pins, `TextLayer`'s texts and `ObjectLayer`'s strokes.
 *
 * The translation is the pointer's travel divided by the map's `scale`, so the object follows the
 * hand at any zoom. It is reported once, on release: peers see a move once it is made, as MDT's do
 * (`Modules/LiveSession.lua:155-164`). Meanwhile `dragging` carries it for the caller's own preview.
 *
 * The pointer is held from the press. The hand has to go `DRAG_THRESHOLD` before a press is a drag, and
 * it can be off the object by then: a stroke's band is about that wide at the zoom the map opens at, a
 * pin is often taken by its edge, and a fast hand is gone at its first move.
 *
 * One gesture at a time, by one pointer: the `id` and the `pointerId` each handler receives are
 * checked against the press's, so a stray event from another object or a second finger changes
 * nothing. A press always takes over: it drops any earlier gesture without reporting it, which also
 * covers an object that unmounted mid-drag and so never sees its own release. A move that reports no
 * primary button down means the release went unseen (the element lost the pointer first, say), so the
 * gesture is dropped without reporting.
 */
export function useObjectDrag(scale: number, onMove: ((id: string, by: Point) => void) | undefined): ObjectDrag {
  const gesture = useRef<{ id: string; pointerId: number; x: number; y: number; moved: boolean } | null>(null)
  // A drag's own release also fires a `click`: the browser's own sequencing, not something a
  // handler can opt out of. Left unguarded, that click would select, open or close the very object
  // the drag just moved. Set once a drag moved, and cleared by the click it is there to catch.
  const justDragged = useRef(false)
  const [dragging, setDragging] = useState<{ id: string; by: Point } | null>(null)

  // The tool going while a hand is down (Escape, say) removes `onMove`, and the band under the hand
  // unmounts with it: no release or cancel will ever arrive. Left alone, `dragging` would keep the
  // object drawn where the hand took it, on this screen only, until the next press. A drag that
  // had begun still ends in a release the hand makes over the pin, and that release fires a click
  // `release` will never see: the flag is set here so it is swallowed like any drag's.
  useEffect(() => {
    if (onMove) return
    if (gesture.current?.moved) justDragged.current = true
    gesture.current = null
    setDragging(null)
  }, [onMove])

  const travel = (e: ReactPointerEvent<Element>, from: { x: number; y: number }): Point => ({
    x: (e.clientX - from.x) / scale,
    y: (e.clientY - from.y) / scale,
  })

  /** Ends the gesture on `id`, returning it if it was a confirmed drag. */
  const end = (id: string, e: ReactPointerEvent<Element>) => {
    const g = gesture.current
    if (!g || g.id !== id || g.pointerId !== e.pointerId) return null
    gesture.current = null
    if (!g.moved) return null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    setDragging(null)
    return g
  }

  return {
    dragging,
    press: (id, e) => {
      // A touch drag fires no click after it, so a flag left from the last drag would swallow this
      // press's own click. A new press is a new gesture.
      justDragged.current = false
      // The earlier gesture is abandoned, never reported. Its element may be gone, and then no
      // event of its own would ever end it.
      if (gesture.current?.moved) setDragging(null)
      gesture.current = null
      if (!onMove || e.button !== 0) return
      gesture.current = { id, pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
      // On what was pressed rather than on the object, as the browser itself holds a touch: the click
      // of a press that never becomes a drag goes to what holds the pointer, so it lands where it
      // would have with nothing held. A note's open words, inside its pin, take their own clicks.
      ;(e.target as Element).setPointerCapture(e.pointerId)
    },
    move: (id, e) => {
      const g = gesture.current
      if (!g || g.id !== id || g.pointerId !== e.pointerId) return
      if ((e.buttons & 1) === 0) {
        // The primary button is up, so the release went unseen: drop the gesture, report nothing.
        gesture.current = null
        if (g.moved) setDragging(null)
        return
      }
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > DRAG_THRESHOLD) {
        g.moved = true
        // Now on the object: the click its release fires lands there, where the caller swallows it.
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (g.moved) setDragging({ id, by: travel(e, g) })
    },
    release: (id, e) => {
      const g = end(id, e)
      if (!g) return
      justDragged.current = true
      onMove?.(id, travel(e, g))
    },
    cancel: (id, e) => void end(id, e),
    swallowClick: () => {
      const swallow = justDragged.current
      justDragged.current = false
      return swallow
    },
  }
}
