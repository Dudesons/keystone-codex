// ABOUTME: Which pull number a press on the map catches, and which pull a carried number aims at.
// ABOUTME: Pure, in map pixels: the gesture lives in usePullDrag.ts, the drawing in DungeonMap.tsx.

import { PULL_OUTLINE_PADDING, type Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'

/** The radius of the disc a pull's number is drawn on. */
export const NUMBER_RADIUS = 22

/** The number a press at `at` catches: the nearest one within `reach`. */
export function numberAt(shapes: PullShape[], at: Point, reach: number = NUMBER_RADIUS): PullShape | undefined {
  let nearest: PullShape | undefined
  let closest = reach
  for (const shape of shapes) {
    const distance = Math.hypot(at.x - shape.center.x, at.y - shape.center.y)
    // At the same distance the later one wins: it is drawn over the other.
    if (distance > closest) continue
    nearest = shape
    closest = distance
  }
  return nearest
}

/** The area a polygon encloses, by the shoelace formula. */
const areaOf = (polygon: Point[]) =>
  Math.abs(
    polygon.reduce((sum, a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      return sum + a.x * b.y - b.x * a.y
    }, 0),
  ) / 2

/**
 * The area of the outline holding `at`, or null when `at` lies outside it.
 *
 * Mobs that all stand on one spot have no outline: `expandPolygon` leaves the spot as it is. It is held
 * within the distance every other outline keeps from its mobs.
 */
function areaHolding({ hull }: PullShape, at: Point): number | null {
  const area = areaOf(hull)
  if (area === 0) {
    const distance = Math.hypot(at.x - hull[0].x, at.y - hull[0].y)
    return distance <= PULL_OUTLINE_PADDING ? Math.PI * PULL_OUTLINE_PADDING ** 2 : null
  }
  // Convex and wound clockwise, as `convexHull` returns it: a point inside is on the same side of every edge.
  const inside = hull.every((a, i) => {
    const b = hull[(i + 1) % hull.length]
    return (b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x) >= 0
  })
  return inside ? area : null
}

/**
 * The pull that `carried`'s number aims at from `at`: the number whose disc holds that point, or else the
 * smallest outline holding it, as MDT picks one (`dropTargetAt`, `Modules/PullLabels.lua:437-460`), though MDT
 * goes by the size of an outline's bounding box and this by the area the outline encloses.
 *
 * Within `reach` of the place the number was caught at, it aims at nothing. MDT has no such rule, but a number
 * can sit inside another pull's outline from the start, where a tremble would be enough to merge the two.
 */
export function pullAimedAt(
  shapes: PullShape[],
  carried: PullShape,
  at: Point,
  reach: number = NUMBER_RADIUS,
): PullShape | undefined {
  if (numberAt([carried], at, reach)) return undefined
  const others = shapes.filter((shape) => shape !== carried)
  const number = numberAt(others, at)
  if (number) return number

  let smallest: PullShape | undefined
  let least = Infinity
  for (const shape of others) {
    const area = areaHolding(shape, at)
    if (area === null || area >= least) continue
    smallest = shape
    least = area
  }
  return smallest
}
