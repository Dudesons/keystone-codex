// ABOUTME: The marker tool's palette: the eight raid markers, None, and Clear all.
// ABOUTME: Stateless — the page owns which marker the next tap sets.

import { useI18n } from '../../lib/i18n/context'
import { RAID_MARKERS, type RaidMarker } from '../../lib/mdt/markers'
import MarkerGlyph from '../map/MarkerGlyph'

/**
 * What a tap sets until someone picks otherwise. The skull: the marker a group reads as "this one
 * first", and the last of MDT's eight.
 */
export const DEFAULT_MARKER: RaidMarker = 8

export default function MarkerPalette({
  marker,
  onMarker,
  canClear,
  onClear,
}: {
  /** The marker the next tap sets, or `null` for *None*, which takes a marker off. */
  marker: RaidMarker | null
  onMarker: (marker: RaidMarker | null) => void
  /** Whether the route carries any marker, which is all *Clear all* could take off. */
  canClear: boolean
  onClear: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {RAID_MARKERS.map(({ marker: candidate, name }) => {
          const active = candidate === marker
          const label = t(`marker.${name}`)
          return (
            <button
              key={candidate}
              aria-pressed={active}
              aria-label={label}
              title={label}
              onClick={() => onMarker(candidate)}
              className={`flex h-7 w-7 items-center justify-center rounded border transition ${
                active ? 'border-gold-400 ring-2 ring-gold-400/60' : 'border-ink-700 hover:border-ink-500'
              }`}
            >
              <svg viewBox="-1.1 -1.1 2.2 2.2" width={18} height={18} aria-hidden="true">
                <MarkerGlyph marker={candidate} size={2} />
              </svg>
            </button>
          )
        })}
      </div>
      <div className="flex gap-1">
        <button
          aria-pressed={marker === null}
          onClick={() => onMarker(null)}
          className={`flex-1 rounded border px-2 py-1 text-xs transition ${
            marker === null ? 'border-gold-400 bg-gold-500/15 text-gold-400' : 'border-ink-700 text-ink-300 hover:border-ink-500'
          }`}
        >
          {t('map.markerNone')}
        </button>
        <button
          onClick={onClear}
          disabled={!canClear}
          className="flex-1 rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-ink-500 disabled:opacity-40"
        >
          {t('map.markersClear')}
        </button>
      </div>
      {/* MDT says this once, in a dialog, the first time a marker is set. Here it stays in sight
          for as long as the tool is up, and costs no click. */}
      <p className="text-[11px] text-ink-500">{t('map.markerNote')}</p>
    </div>
  )
}
