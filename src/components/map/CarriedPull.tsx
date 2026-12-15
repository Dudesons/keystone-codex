// ABOUTME: The pull number in the reader's hand, over everything on the map, with a label saying what a release does.
// ABOUTME: Drawn in pixels of the map's container, at the map's scale, and transparent to the pointer.

import { useI18n } from '../../lib/i18n/context'
import { NUMBER_RADIUS } from './pullDrag'
import PullNumber from './PullNumber'
import type { CarriedNumber } from './usePullDrag'

/** Half the side of the square the number is drawn in: its disc and the ring around it. */
const HALF = NUMBER_RADIUS + 2

/** How far above the pointer the label sits, in screen pixels: clear of a fingertip. */
const LABEL_GAP = 44

export default function CarriedPull({ carried, scale }: { carried: CarriedNumber; scale: number }) {
  const { t } = useI18n()
  const { shape, at, into } = carried
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="carried-pull">
      <svg
        viewBox={`${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`}
        width={2 * HALF * scale}
        height={2 * HALF * scale}
        className="absolute"
        style={{ left: at.x - HALF * scale, top: at.y - HALF * scale }}
      >
        <PullNumber shape={shape} at={{ x: 0, y: 0 }} />
      </svg>
      {/* Kept inside the map at its edges, where half of it would otherwise be cut. */}
      <div
        className="absolute -translate-x-1/2 -translate-y-full rounded border border-ink-700 bg-ink-900/95 px-2 py-1 text-xs whitespace-nowrap text-ink-100 shadow-lg"
        style={{ left: `clamp(6rem, ${at.x}px, calc(100% - 6rem))`, top: `max(2rem, ${at.y - LABEL_GAP}px)` }}
      >
        {into ? t('route.mergeInto', { n: into.index + 1 }) : t('mob.pull', { n: shape.index + 1 })}
      </div>
    </div>
  )
}
