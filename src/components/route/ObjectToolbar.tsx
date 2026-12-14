// ABOUTME: The route tab's tool strip: the tool, undo for objects and markers, and deleting every drawing.
// ABOUTME: Stateless — the page owns the active tool and the brush and marker it uses.

import { useI18n } from '../../lib/i18n/context'
import type { TranslationKey } from '../../lib/i18n/en'
import type { RaidMarker } from '../../lib/mdt/markers'
import BrushControls from './BrushControls'
import MarkerPalette from './MarkerPalette'

export type Tool = 'note' | 'arrow' | 'line' | 'freehand' | 'select' | 'erase' | 'marker'

const TOOLS: { tool: Tool; key: TranslationKey; glyph: string }[] = [
  { tool: 'select', key: 'map.toolSelect', glyph: '✥' },
  { tool: 'note', key: 'map.toolNote', glyph: '!' },
  { tool: 'arrow', key: 'map.toolArrow', glyph: '↗' },
  { tool: 'line', key: 'map.toolLine', glyph: '╱' },
  { tool: 'freehand', key: 'map.toolFreehand', glyph: '✎' },
  { tool: 'marker', key: 'map.toolMarker', glyph: '☠' },
  { tool: 'erase', key: 'map.toolErase', glyph: '⌫' },
]

/** The tools that draw, and so the ones the brush below the strip has anything to say about. */
const DRAWS = new Set<Tool>(['arrow', 'line', 'freehand'])

export default function ObjectToolbar({
  tool,
  onTool,
  colour,
  size,
  onColour,
  onSize,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  marker,
  onMarker,
  canClearMarkers,
  onClearMarkers,
  canClearDrawings,
  onClearDrawings,
}: {
  tool: Tool | null
  onTool: (tool: Tool | null) => void
  /** The brush the next stroke takes. MDT's hex, without the leading hash. */
  colour: string
  size: number
  onColour: (colour: string) => void
  onSize: (size: number) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** The marker the next tap sets, or `null` for *None*. */
  marker: RaidMarker | null
  onMarker: (marker: RaidMarker | null) => void
  /** Whether the route carries any marker for *Clear all* to take off. */
  canClearMarkers: boolean
  onClearMarkers: () => void
  /** Whether the route carries any object for *Delete all drawings* to remove. */
  canClearDrawings: boolean
  onClearDrawings: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="space-y-2 border-b border-ink-800 pb-2">
      <div className="flex flex-wrap items-center gap-1">
        {TOOLS.map(({ tool: candidate, key, glyph }) => {
          const active = tool === candidate
          return (
            <button
              key={candidate}
              // Clicking the active tool drops it, so the strip is its own way back to panning.
              onClick={() => onTool(active ? null : candidate)}
              title={t(key)}
              aria-label={t(key)}
              data-active={active ? 'true' : undefined}
              className={`rounded px-2 py-1 text-sm transition ${
                active ? 'bg-gold-500 text-ink-950' : 'text-ink-300 hover:bg-ink-800'
              }`}
            >
              {glyph}
            </button>
          )
        })}
        <span className="ml-auto flex gap-1">
          <button
            onClick={onClearDrawings}
            disabled={!canClearDrawings}
            title={t('map.clearDrawings')}
            aria-label={t('map.clearDrawings')}
            className="rounded px-2 py-1 text-sm text-ink-300 hover:bg-ink-800 disabled:opacity-40"
          >
            🗑
          </button>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title={t('map.undo')}
            aria-label={t('map.undo')}
            className="rounded px-2 py-1 text-sm text-ink-300 hover:bg-ink-800 disabled:opacity-40"
          >
            ↶
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title={t('map.redo')}
            aria-label={t('map.redo')}
            className="rounded px-2 py-1 text-sm text-ink-300 hover:bg-ink-800 disabled:opacity-40"
          >
            ↷
          </button>
        </span>
      </div>
      {/* Only under a tool that draws: the brush says nothing about placing a note, picking an
          object up or rubbing one out, and a control that cannot affect the next click is noise. */}
      {tool && DRAWS.has(tool) && (
        <BrushControls colour={colour} size={size} onColour={onColour} onSize={onSize} />
      )}
      {/* Only under the marker tool: the palette says what the next tap on a mob sets. */}
      {tool === 'marker' && (
        <MarkerPalette marker={marker} onMarker={onMarker} canClear={canClearMarkers} onClear={onClearMarkers} />
      )}
    </div>
  )
}
