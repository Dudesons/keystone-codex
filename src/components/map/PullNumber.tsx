// ABOUTME: A pull's number on its disc, as the map draws it on the pull's mobs and under the pointer carrying it.
// ABOUTME: Never takes the pointer: it sits on the mobs, which would stop answering it.

import type { Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS } from './pullDrag'

interface Props {
  shape: PullShape
  /** The disc's centre, in the units of the SVG it is drawn in. */
  at: Point
  /** The place of a number being carried. */
  faded?: boolean
  /** The pull a number being carried would merge into. */
  aimed?: boolean
}

export default function PullNumber({ shape, at: { x, y }, faded = false, aimed = false }: Props) {
  return (
    <g
      className="pointer-events-none"
      data-pull-number={shape.index}
      data-aimed={aimed ? 'true' : undefined}
      opacity={faded ? 0.35 : undefined}
    >
      <circle
        cx={x}
        cy={y}
        r={NUMBER_RADIUS}
        fill="#0b0d12"
        fillOpacity={0.85}
        stroke={aimed ? '#e0b552' : shape.color}
        strokeWidth={aimed ? 7 : 3}
      />
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={24}
        fontWeight={700}
        fill={shape.color}
      >
        {shape.index + 1}
      </text>
    </g>
  )
}
