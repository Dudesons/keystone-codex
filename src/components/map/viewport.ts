// ABOUTME: The map's arithmetic — fitting, zooming, blip layout — separated from its rendering.
// ABOUTME: Pure functions, because these are the parts that can be wrong without looking broken.

/**
 * The map's arithmetic, separated from its rendering.
 *
 * Pan, zoom and blip layout are the parts of DungeonMap that can be wrong without anything
 * looking broken — a map that is merely off-centre, or pips that drift off their portrait.
 * They are pure functions here so they can be pinned without a DOM.
 */

import type { Rank } from '../../lib/content'
import { MAP_HEIGHT, MAP_WIDTH, type Point } from '../../lib/geometry'

/** The lowest scale, except in a container the whole map fits only below it: see `zoomAt`. */
export const MIN_SCALE = 0.4
export const MAX_SCALE = 6

/** Zoom step per wheel notch, and per click on the +/− buttons. */
export const WHEEL_STEP = 1.15
export const BUTTON_STEP = 1.25

export interface Transform {
  scale: number
  tx: number
  ty: number
}

export interface Size {
  width: number
  height: number
}

/** The transform that fits the whole map inside `size` and centres it. */
export function fitTransform({ width, height }: Size): Transform {
  const scale = Math.min(width / MAP_WIDTH, height / MAP_HEIGHT)
  return {
    scale,
    tx: (width - MAP_WIDTH * scale) / 2,
    ty: (height - MAP_HEIGHT * scale) / 2,
  }
}

/** Room left around the focused points, in container pixels, so nothing sits against an edge. */
export const FOCUS_PADDING = 80

/**
 * The transform that brings `points` into view, centred.
 *
 * Given no points it fits the whole map instead of dividing by an empty box: "focus on nothing"
 * is a URL a reader can paste, not a state worth throwing over.
 *
 * A single point makes a zero-wide box, so the division below is `Infinity` rather than `NaN` —
 * `room` is floored at one pixel to keep it so — and the clamp turns that into `MAX_SCALE`, which
 * is what "show me this one" means.
 */
export function focusTransform(points: Point[], size: Size, padding = FOCUS_PADDING): Transform {
  if (!points.length) return fitTransform(size)

  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const min = { x: Math.min(...xs), y: Math.min(...ys) }
  const max = { x: Math.max(...xs), y: Math.max(...ys) }

  const room = {
    width: Math.max(1, size.width - padding * 2),
    height: Math.max(1, size.height - padding * 2),
  }
  const scale = Math.min(
    MAX_SCALE,
    Math.max(MIN_SCALE, Math.min(room.width / (max.x - min.x), room.height / (max.y - min.y))),
  )

  const centre = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }
  return {
    scale,
    tx: size.width / 2 - centre.x * scale,
    ty: size.height / 2 - centre.y * scale,
  }
}

/**
 * Zoom by `factor` around a pivot given in container pixels.
 *
 * The pivot stays put under the cursor: that is the whole point, and it is why the
 * translation has to move too. Scale is clamped, and when the clamp bites the translation
 * must not move either — hence deriving `k` from the clamped scale rather than from `factor`.
 *
 * `size` is the container's: the map zooms out to the whole of it, which a small container fits
 * below `MIN_SCALE`. Held at `MIN_SCALE` there, zooming out of the fitted map would bring it closer.
 */
export function zoomAt(current: Transform, factor: number, pivot: Point, size: Size): Transform {
  const lowest = Math.min(MIN_SCALE, fitTransform(size).scale)
  const scale = Math.min(MAX_SCALE, Math.max(lowest, current.scale * factor))
  const k = scale / current.scale
  return {
    scale,
    tx: pivot.x - (pivot.x - current.tx) * k,
    ty: pivot.y - (pivot.y - current.ty) * k,
  }
}

/**
 * The map under two fingers that went from `from` to `to`, in container pixels, since it was at `start`.
 *
 * It zooms by as much as they moved apart, and what was under the middle of both is still there. The
 * browser can report two fingers on one pixel, hence the floor under their distance.
 */
export function pinchTransform(
  start: Transform,
  from: [Point, Point],
  to: [Point, Point],
  size: Size,
): Transform {
  const apart = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  const middle = ([a, b]: [Point, Point]): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const was = middle(from)
  const is = middle(to)
  const zoomed = zoomAt(start, apart(to) / apart(from), was, size)
  return { ...zoomed, tx: zoomed.tx + is.x - was.x, ty: zoomed.ty + is.y - was.y }
}

/**
 * Radius of a mob's blip. Size carries rank — a boss reads biggest, a miniboss sits between —
 * while the ring colour carries threat. MDT's own scale is capped.
 */
export function blipRadius(enemy: { scale?: number }, rank?: Rank): number {
  const base = rank === 'boss' ? 22 : rank === 'miniboss' ? 18 : 14
  return base * Math.min(enemy.scale || 1, 1.9)
}

export interface BadgePlacement {
  x: number
  y: number
  r: number
}

/**
 * Lays the indicator pips out on an arc above the blip, centred whatever their number.
 *
 * One pip sits straight above; two straddle that position; three fan out around it. Centring
 * on the count is what keeps them from sliding sideways as a mob gains an indicator.
 *
 * The per-pip spread is capped at 46°, but the *total* span (spread × (count - 1)) is also
 * capped, at `MAX_SPAN_DEGREES`: left uncapped, five pips — the real ceiling, one per
 * indicator (kick, frontal, tank buster, dispel, tips) — would fan out to ±92° from vertical,
 * past the horizontal, and the outermost two would sit *below* the blip instead of above it.
 * Tapering the per-pip spread as the count grows keeps every pip's angle within
 * `(-180°, 0°)`, which is what "above the blip" means in screen coordinates (positive y is
 * down). One through four pips are unaffected — their span already fit.
 */
export function badgeArc(count: number, centre: Point, radius: number): BadgePlacement[] {
  const MAX_PIP_SPREAD_DEGREES = 46
  const MAX_SPAN_DEGREES = 150
  const GAP = 5
  const r = Math.max(6, radius * 0.42)
  const spreadDegrees =
    count > 1 ? Math.min(MAX_PIP_SPREAD_DEGREES, MAX_SPAN_DEGREES / (count - 1)) : MAX_PIP_SPREAD_DEGREES

  return Array.from({ length: count }, (_, i) => {
    const angle = (-90 + (i - (count - 1) / 2) * spreadDegrees) * (Math.PI / 180)
    return {
      x: centre.x + Math.cos(angle) * (radius + GAP),
      y: centre.y + Math.sin(angle) * (radius + GAP),
      r,
    }
  })
}

/**
 * Container pixels to map pixels, and back.
 *
 * A peer's cursor travels in map coordinates. Sending screen pixels would put their arrow on
 * a different mob than ours the moment our zoom levels differ — an error that does not look
 * like a bug, only like a colleague pointing badly.
 */
export function toMapPoint(t: Transform, p: Point): Point {
  return { x: (p.x - t.tx) / t.scale, y: (p.y - t.ty) / t.scale }
}

export function toContainerPoint(t: Transform, p: Point): Point {
  return { x: p.x * t.scale + t.tx, y: p.y * t.scale + t.ty }
}
