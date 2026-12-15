// ABOUTME: The strokes and arrows an MDT preset carries, drawn over the map.
// ABOUTME: Inert to the pointer but for a stroke's band, which Select clicks or drags and Erase clicks.

import { MAP_SCALE, type Point } from '../../lib/geometry'
import { strokePieces, type MdtStroke } from '../../lib/mdt/objects'
import { useObjectDrag } from './useObjectDrag'

/** MDT draws a stroke at `size * 0.3`; the scale carries that from its frame to our image. */
const widthOf = (stroke: MdtStroke) => stroke.size * 0.3 * MAP_SCALE

/**
 * The head, as a triangle filling the square texture MDT rotates onto the stroke's last point.
 *
 * Two things about it are MDT's, not ours, and both are why an arrow drawn here used to read as a
 * nub beside the same arrow in game (`Modules/PresetObjects.lua`):
 *
 *   - it is sized `d[1] * scale`, where the shaft is only `d[1] * 0.3 * scale`, so the head is
 *     over three times the width of its own line rather than a shade wider than it;
 *   - `DrawTriangle` anchors that texture `CENTER` on the end point, so the tip overhangs the
 *     line by half a box instead of stopping where the line stops.
 *
 * Its direction comes from the last segment rather than from MDT's stored rotation: that angle
 * was measured in a frame whose Y axis points up, and transposing it is sign-juggling nothing
 * but the eye could check. The geometry says the same thing, in the axis we already converted.
 */
function arrowHead(stroke: MdtStroke): string {
  const [from, to] = stroke.points.slice(-2)
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const half = (stroke.size * MAP_SCALE) / 2
  const along = { x: Math.cos(angle) * half, y: Math.sin(angle) * half }
  const across = { x: -Math.sin(angle) * half, y: Math.cos(angle) * half }
  const base = { x: to.x - along.x, y: to.y - along.y }
  return [
    `${to.x + along.x},${to.y + along.y}`,
    `${base.x + across.x},${base.y + across.y}`,
    `${base.x - across.x},${base.y - across.y}`,
  ].join(' ')
}

export default function ObjectLayer({
  strokes,
  colorOverride,
  testIdPrefix = 'stroke',
  selectedId,
  onSelect,
  scale = 1,
  onMove,
}: {
  strokes: MdtStroke[]
  /**
   * A full CSS colour, replacing what each stroke's own `color` field would otherwise produce.
   * For a preview whose colour comes from a peer's identity — `Peer.color` is a full CSS value,
   * e.g. `hsl(137 70% 62%)` — rather than from MDT's own hex, which `stroke.color` is documented
   * to hold without a leading hash.
   */
  colorOverride?: string
  /**
   * Distinguishes a preview's `data-testid` from a committed stroke's `stroke-${index}` — the
   * only source of that prefix a committed layer produces, and what two page tests count via
   * `[data-testid^="stroke-"]` to know how many strokes are actually on the map. A preview
   * reusing that prefix would make the count ambiguous the moment a gesture is in flight.
   */
  testIdPrefix?: string
  /** The object the page is editing, so the matching stroke can mark itself. */
  selectedId?: string | null
  /**
   * Clicking a stroke. Supplied only while the select tool is active — see decision 8, the hit
   * target below. Absent otherwise, which is what keeps this layer inert to the pointer the rest
   * of the time.
   */
  onSelect?: (id: string) => void
  /** The map's zoom, which turns the hand's travel into map pixels while a stroke is dragged. */
  scale?: number
  /**
   * Dragging a stroke, by how far in map pixels. Fires once, on release. Supplied only under the
   * select tool, beside `onSelect`: under Erase the band clicks and nothing drags.
   */
  onMove?: (id: string, by: Point) => void
}) {
  const drag = useObjectDrag(scale, onMove)
  return (
    <g className="pointer-events-none">
      {strokes.map((stroke, index) => {
        const color = colorOverride ?? `#${stroke.color}`
        // `undefined === undefined` would otherwise read as a match: a preview is no object of the
        // route and carries no id, so comparing against `selectedId` unset must never mark it as
        // selected.
        const selected = stroke.id != null && stroke.id === selectedId
        // Drawn where the hand has carried it, until the release writes the move.
        const by = stroke.id != null && drag.dragging?.id === stroke.id ? drag.dragging.by : null
        // One polyline for each piece, so that nothing is drawn, and nothing answers the pointer,
        // where MDT's eraser went: what lies under a gap is within reach, as it is in MDT, which picks
        // an object by what it draws (`Modules/PresetObjects.lua:391-406`).
        const pieces = strokePieces(stroke).map((piece) => ({
          points: piece.map((p) => `${p.x},${p.y}`).join(' '),
          isDot: piece.every((p) => p.x === piece[0].x && p.y === piece[0].y),
        }))
        return (
          <g
            key={`${testIdPrefix}-${index}`}
            data-testid={`${testIdPrefix}-${index}`}
            data-selected={selected ? 'true' : undefined}
            transform={by ? `translate(${by.x} ${by.y})` : undefined}
          >
            {selected &&
              // A wider, gold halo behind the stroke — the same colour the app already uses for
              // a selected pull row (`RoutePanel`) and an active pack outline (`PackOutline`).
              pieces.map(({ points }, i) => (
                <polyline
                  key={i}
                  points={points}
                  fill="none"
                  stroke="var(--color-gold-400)"
                  strokeWidth={widthOf(stroke) + 8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            {onSelect &&
              stroke.id &&
              // Wider than the stroke and invisible: a 1.5px line is otherwise unhittable. The
              // layer stays `pointer-events-none`; these paths alone opt back in, exactly as a
              // note's pin does. They exist only while something can select the stroke, and each
              // carries the whole of it.
              pieces.map(({ points, isDot }, i) => (
                <polyline
                  key={i}
                  data-hit={stroke.id}
                  points={points}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={Math.max(widthOf(stroke) * 3, 16)}
                  // A line of no length is nothing to hit without round caps, the same that draw the
                  // dot. Any other band stops where its piece does, rather than reach into the gap.
                  strokeLinecap={isDot && stroke.smooth ? 'round' : 'butt'}
                  className="pointer-events-auto"
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    // Every press reaches the hook, which starts no gesture without `onMove` but
                    // still clears what the last drag left for its click to swallow.
                    drag.press(stroke.id!, e)
                    // Under Select the band is a handle: the press is the stroke's, not the map's pan.
                    // Under Erase nothing drags, and the press goes on to the map as it always has.
                    if (!onMove) return
                    e.stopPropagation()
                  }}
                  onPointerMove={(e) => drag.move(stroke.id!, e)}
                  onPointerUp={(e) => drag.release(stroke.id!, e)}
                  onPointerCancel={(e) => drag.cancel(stroke.id!, e)}
                  onClick={() => {
                    if (!drag.swallowClick()) onSelect(stroke.id!)
                  }}
                />
              ))}
            {pieces.map(({ points }, i) => (
              <polyline
                key={i}
                points={points}
                fill="none"
                stroke={color}
                strokeWidth={widthOf(stroke)}
                strokeLinecap={stroke.smooth ? 'round' : 'butt'}
                strokeLinejoin={stroke.smooth ? 'round' : 'miter'}
              />
            ))}
            {stroke.isArrow && <polygon points={arrowHead(stroke)} fill={color} />}
          </g>
        )
      })}
    </g>
  )
}
