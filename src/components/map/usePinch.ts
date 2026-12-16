// ABOUTME: Two fingers on the map: they zoom it and carry it, and the one left down goes on panning.
// ABOUTME: Follows every finger that lands; DungeonMap offers it each touch before anything else on the map.

import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../lib/geometry'
import { pinchTransform, type Size, type Transform } from './viewport'

export interface Pinch {
  /**
   * A finger lands. Answers whether the event is a pinch's, which nothing else must then hear. Two fingers make
   * one only where `free` says that the first holds nothing it must not let go of.
   */
  press(e: ReactPointerEvent<HTMLElement>, free: () => boolean): boolean
  /** A finger moves. Answers as `press` does. */
  move(e: ReactPointerEvent<HTMLElement>): boolean
  /**
   * A finger lifts, or the browser takes it back. One that ends a pinch leaves the other down: the answer is
   * which one that is and where, with the map as the pinch left it, for a pan to go on from. Otherwise `null`.
   */
  lift(e: ReactPointerEvent<HTMLElement>): { pointerId: number; finger: Point; transform: Transform } | null
}

interface Gesture {
  ids: [number, number]
  /** The map's top-left corner on screen, and its size: neither moves under a gesture. */
  origin: Point
  size: Size
  /** The map and both fingers as the second one landed, which every move is worked out from. */
  start: Transform
  from: [Point, Point]
  /** The map as the last move left it. A release can come before React has drawn it. */
  transform: Transform
}

/**
 * Zooms the map under two fingers, and calls `onTransform` at each of their moves.
 *
 * The map calls these in the capture phase: a drawing surface, a note or a stroke keeps its press to itself, and
 * the second finger may land on any of them. Once there are two, both pointers are captured by the map: whatever
 * held the first hears no more of it, and the fingers stay the map's when they leave it.
 */
export function usePinch(transform: Transform, onTransform: (transform: Transform) => void): Pinch {
  /** Every finger down on the map, where it is on screen. */
  const fingers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)

  const onScreen = (e: ReactPointerEvent<HTMLElement>): Point => ({ x: e.clientX, y: e.clientY })

  /** Both fingers of a pinch, in pixels of the container. */
  const both = (ids: [number, number], origin: Point): [Point, Point] => {
    const [a, b] = ids.map((id) => {
      const { x, y } = fingers.current.get(id)!
      return { x: x - origin.x, y: y - origin.y }
    })
    return [a, b]
  }

  return {
    press: (e, free) => {
      if (e.pointerType !== 'touch') return false
      if (e.isPrimary) {
        // The first finger down, so no other is, whatever this remembers: a lift can go unseen.
        fingers.current.clear()
        gesture.current = null
      }
      if (gesture.current) return true
      fingers.current.set(e.pointerId, onScreen(e))
      if (fingers.current.size !== 2 || !free()) return false

      const container = e.currentTarget
      const [first, second] = fingers.current.keys()
      const ids: [number, number] = [first, second]
      ids.forEach((id) => container.setPointerCapture(id))
      const { left, top } = container.getBoundingClientRect()
      const origin = { x: left, y: top }
      const size = { width: container.clientWidth, height: container.clientHeight }
      gesture.current = { ids, origin, size, start: transform, from: both(ids, origin), transform }
      return true
    },
    move: (e) => {
      if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, onScreen(e))
      const g = gesture.current
      if (!g) return false
      g.transform = pinchTransform(g.start, g.from, both(g.ids, g.origin), g.size)
      onTransform(g.transform)
      return true
    },
    lift: (e) => {
      fingers.current.delete(e.pointerId)
      const g = gesture.current
      if (!g?.ids.includes(e.pointerId)) return null
      gesture.current = null
      const [[pointerId, finger]] = fingers.current
      return { pointerId, finger, transform: g.transform }
    },
  }
}
