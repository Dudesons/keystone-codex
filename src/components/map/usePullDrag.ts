// ABOUTME: The gesture that carries a pull's number over the map: a press, travel or a hold, then a release.
// ABOUTME: Says which number is carried and which pull it aims at; DungeonMap offers it each press before its own pan.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS, numberAt, pullAimedAt } from './pullDrag'
import { toMapPoint, type Transform } from './viewport'

/** How far a mouse travels before it carries the number, in screen pixels: `DungeonMap`'s own pan threshold. */
const MOUSE_SLOP = 4

/** How far a finger may stray and still be holding the number: no finger rests within a mouse's 4 px. */
const FINGER_SLOP = 10

/**
 * How far from the press a number aims at nothing, in screen pixels: all the drift a hold allows. Zoomed out, a
 * press by the edge of a number leaves the number's place at its first tremble.
 */
const AIM_SLOP = FINGER_SLOP

/** How long a finger holds a number before it carries it. The map's pan shares that finger. */
export const HOLD_MS = 400

/** How near a number's centre a finger catches it, in screen pixels: zoomed out, its disc is 9 px wide. */
const FINGER_REACH = 22

export interface CarriedNumber {
  shape: PullShape
  /** Where the pointer holds it, in pixels of the map's container. */
  at: Point
  /** The pull a release would merge it into. */
  into: PullShape | undefined
}

export interface PullDrag {
  carried: CarriedNumber | null
  /**
   * Starts afresh at every first press, in case the release of the last one was never seen. The map listens in
   * the capture phase: a layer over it may keep its press to itself, and `press` would never hear it.
   */
  begin(e: ReactPointerEvent<HTMLElement>): void
  /** Each of these answers whether the event is this gesture's own, which the map then leaves alone. */
  press(e: ReactPointerEvent<HTMLElement>): boolean
  move(e: ReactPointerEvent<HTMLElement>): boolean
  release(e: ReactPointerEvent<HTMLElement>): void
  /** The browser took the pointer back: nothing merges. */
  cancel(e: ReactPointerEvent<HTMLElement>): void
  /** Whether a click on the map is the one a carried number's release fired, which nothing must hear. */
  swallowsClick(): boolean
  /**
   * Whether a context menu asked of the map comes from a finger holding a number, or follows one carried. One that
   * comes before `HOLD_MS` ends the wait: the phone has its own idea of how long a hold is.
   */
  swallowsMenu(): boolean
  /**
   * Whether the finger just lifted had caught a number. The browser must then send no click for it: the click would
   * land on whatever the release brought under the finger, such as a panel over the map.
   */
  swallowsTap(): boolean
}

interface Gesture {
  id: string
  pointerId: number
  finger: boolean
  /** What the press landed on. */
  target: Element
  /** The map's container, which the pointer is captured by once the number is carried. */
  container: HTMLElement
  /** Where the press landed, and where the pointer is now, in pixels of the container. */
  from: Point
  at: Point
  /** The number was carried beyond what a hold allows, wherever it is now. */
  strayed: boolean
  /** `over` once it ended under a hand still down, which then does nothing until it lifts. */
  phase: 'waiting' | 'carrying' | 'over'
  hold?: ReturnType<typeof setTimeout>
}

/** A number in hand, as the last event left it. */
interface Held {
  id: string
  from: Point
  at: Point
  finger: boolean
  /** Whether the map is what lies under the pointer. */
  onMap: boolean
}

/** How far the pointer is from where it pressed, in screen pixels. */
const travelled = ({ from, at }: { from: Point; at: Point }) => Math.hypot(at.x - from.x, at.y - from.y)

/**
 * Where a gesture stands. What lies under the pointer is asked of the page rather than measured: a side panel can
 * be a drawer over the map, and the pulls beneath it are out of the reader's sight.
 */
function heldBy({ id, from, at, finger, container }: Gesture): Held {
  const { left, top } = container.getBoundingClientRect()
  return { id, from, at, finger, onMap: container.contains(document.elementFromPoint(left + at.x, top + at.y)) }
}

/**
 * Carries a pull's number from its place to another pull, and calls `onMerge` with both when it is let go there.
 *
 * The numbers never take the pointer themselves: they sit on the mobs, which would stop answering it. A press is
 * compared with their places instead, so a hover or a plain click goes on to whatever lies beneath.
 *
 * The number is held by its pull's id, and the pull it aims at is worked out at each render from the pulls then on
 * screen. A release works it out once more, where it happens, and merges only into the pull that was lit: one the
 * reader has not been shown yet, or has just left, merges nothing. The pointer is kept in screen pixels, so a zoom
 * under a still hand moves the aim with the map.
 *
 * A finger catches a number by the very hold that is a long press anywhere else on the map. So a number it lets go
 * without having carried it anywhere calls `onHeld`, with what the press landed on.
 *
 * Without `onMerge` no number can be caught, and one being carried is let go.
 */
export function usePullDrag(
  shapes: PullShape[],
  transform: Transform,
  onMerge: ((from: PullShape, into: PullShape) => void) | undefined,
  onHeld: (target: Element) => void,
): PullDrag {
  const gesture = useRef<Gesture | null>(null)
  /** A number was carried since the last first press, so the click its release may fire is not one. */
  const wasCarried = useRef(false)
  const [held, setHeld] = useState<Held | null>(null)

  const reachOf = (finger: boolean) =>
    finger ? Math.max(NUMBER_RADIUS, FINGER_REACH / transform.scale) : NUMBER_RADIUS

  /** The pull `shape`'s number would merge into from where it is held. */
  const aimOf = (shape: PullShape, held: Held) =>
    // Off the map there is nothing to aim at, though an outline may well go on behind the panels.
    held.onMap && travelled(held) > AIM_SLOP
      ? pullAimedAt(shapes, shape, toMapPoint(transform, held.at), reachOf(held.finger))
      : undefined

  const shape = held && onMerge ? shapes.find(({ id }) => id === held.id) : undefined
  const carried: CarriedNumber | null = held && shape ? { shape, at: held.at, into: aimOf(shape, held) } : null

  /** Puts the number back. The hand that carried it may still be down. */
  const letGo = () => {
    if (gesture.current) gesture.current.phase = 'over'
    setHeld(null)
  }

  const forget = () => {
    clearTimeout(gesture.current?.hold)
    gesture.current = null
    setHeld(null)
  }

  const lift = (g: Gesture) => {
    clearTimeout(g.hold)
    g.phase = 'carrying'
    wasCarried.current = true
    // From here on the pointer is the map's, wherever it goes. A finger's was captured by what it landed on:
    // perhaps a pull's outline, which a peer's edit can take off the page.
    g.container.setPointerCapture(g.pointerId)
    setHeld(heldBy(g))
  }

  // The pull went away, or the map stopped offering the gesture, with a hand still down.
  const orphaned = held !== null && carried === null
  useEffect(() => {
    if (orphaned) letGo()
  }, [orphaned])

  const carrying = carried !== null
  useEffect(() => {
    if (!carrying) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') letGo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [carrying])

  useEffect(() => () => clearTimeout(gesture.current?.hold), [])

  const pointIn = (e: ReactPointerEvent<HTMLElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  return {
    carried,
    begin: (e) => {
      if (!e.isPrimary) return
      forget()
      wasCarried.current = false
    },
    press: (e) => {
      if (!e.isPrimary) {
        // A second finger. While a number is carried it calls the gesture off; before that, it ends the wait.
        if (!gesture.current || gesture.current.phase === 'waiting') {
          forget()
          return false
        }
        letGo()
        return true
      }
      if (!onMerge || e.button !== 0) return false
      // A note's pin, a button and the legend lie over the map, and their press is theirs.
      if (!(e.target as Element).closest('[data-map-canvas]')) return false

      const finger = e.pointerType === 'touch'
      const at = pointIn(e)
      const caught = numberAt(shapes, toMapPoint(transform, at), reachOf(finger))
      if (!caught) return false
      const next: Gesture = {
        id: caught.id,
        pointerId: e.pointerId,
        finger,
        target: e.target as Element,
        container: e.currentTarget,
        from: at,
        at,
        strayed: false,
        phase: 'waiting',
      }
      if (finger) next.hold = setTimeout(() => lift(next), HOLD_MS)
      gesture.current = next
      // A finger may still turn out to pan: the map keeps its press until the hold is over.
      return !finger
    },
    move: (e) => {
      const g = gesture.current
      if (!g) return false
      if (g.pointerId !== e.pointerId) return g.phase !== 'waiting'
      if ((e.buttons & 1) === 0) {
        // The primary button is up, so the release went unseen: nothing merges.
        forget()
        return true
      }
      if (g.phase === 'over') return true
      g.at = pointIn(e)
      if (g.phase === 'waiting') {
        if (travelled(g) <= (g.finger ? FINGER_SLOP : MOUSE_SLOP)) return true
        if (g.finger) {
          forget()
          return false
        }
        lift(g)
        return true
      }
      g.strayed ||= travelled(g) > FINGER_SLOP
      setHeld(heldBy(g))
      return true
    },
    release: (e) => {
      const g = gesture.current
      if (g?.pointerId !== e.pointerId) return
      g.at = pointIn(e)
      g.strayed ||= travelled(g) > FINGER_SLOP
      const into = carried && aimOf(carried.shape, heldBy(g))
      forget()
      // Only what was lit: a release can come before the last move is drawn.
      if (carried && into && into === carried.into) onMerge?.(carried.shape, into)
      if (g.finger && g.phase === 'carrying' && !g.strayed) onHeld(g.target)
    },
    cancel: (e) => {
      if (gesture.current?.pointerId === e.pointerId) forget()
    },
    swallowsClick: () => {
      const swallow = wasCarried.current
      wasCarried.current = false
      return swallow
    },
    swallowsMenu: () => {
      const g = gesture.current
      if (g?.finger && g.phase === 'waiting') lift(g)
      return wasCarried.current
    },
    swallowsTap: () => wasCarried.current,
  }
}
