// ABOUTME: MDT's text objects, drawn on the map as the styled labels they are in game.
// ABOUTME: HTML inside the map's canvas: the text zooms with the map, and CSS does MDT's layout.

import '@fontsource/archivo-narrow/700.css'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { MAP_SCALE, type Point } from '../../lib/geometry'
import { isBlankText, type MdtText } from '../../lib/mdt/objects'
import { parseTextRuns } from '../../lib/mdt/textRuns'
import TextIcon from './TextIcon'
import { useObjectDrag } from './useObjectDrag'

/** How much of the box's width lies before the point it hangs by. */
const SHARE = { left: 0, center: 0.5, right: 1 } as const

/** The outline the game draws around each letter, and the shadow MDT adds
    (`Modules/PresetText.lua:175`, `:1602`). */
const OUTLINE = 0.5 * MAP_SCALE
const TEXT_SHADOW = [
  ...Array.from({ length: 8 }, (_, i) => {
    const angle = (i * Math.PI) / 4
    return `${(Math.cos(angle) * OUTLINE).toFixed(2)}px ${(Math.sin(angle) * OUTLINE).toFixed(2)}px 0 #000`
  }),
  `${MAP_SCALE.toFixed(2)}px ${MAP_SCALE.toFixed(2)}px 0 #000`,
].join(', ')

/** What every text shares. The font is the one MDT ships; the others stand in while it loads. */
const FONT: CSSProperties = {
  fontFamily: "'Archivo Narrow', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif",
  fontWeight: 700,
  lineHeight: 1,
  whiteSpace: 'pre',
  textShadow: TEXT_SHADOW,
}

/**
 * One text's box, as `layoutTextFrame` lays it out (`Modules/PresetText.lua:1708-1748`).
 *
 * `at` is the top of the upright text on its aligned side. The padding lies outside that point, so
 * the box is pulled back by it, and then by the share of its own width the alignment asks for:
 * percentages of a translation are the box's own size, which spares measuring it. It then turns
 * around its centre, CSS's default origin. MDT's angles go counter-clockwise and CSS's clockwise.
 */
function boxOf({ at, style }: MdtText, by: Point | null, blank: boolean): CSSProperties {
  const padding = (style.background ? 3 : 2) * MAP_SCALE
  const share = SHARE[style.align]
  return {
    ...FONT,
    left: at.x + (by?.x ?? 0),
    top: at.y + (by?.y ?? 0),
    padding,
    fontSize: style.size * MAP_SCALE,
    color: `#${style.color}`,
    textAlign: style.align,
    ...(style.background ? { background: 'rgba(0, 0, 0, 0.6)' } : {}),
    transform:
      `translate(calc(${-share * 100}% + ${(2 * share - 1) * padding}px), ${-padding}px) ` +
      `rotate(${-style.rotation}deg)`,
    // Nothing in it gives an emptied text a size, and its frame has to show.
    ...(blank ? { minWidth: '1em', minHeight: '1em', boxSizing: 'content-box' } : {}),
  }
}

/** The frame of the selected text: MDT's, a one-unit gold line inside the box (`:1591-1600`). */
const SELECTED: CSSProperties = {
  outline: `${MAP_SCALE}px solid var(--color-gold-400)`,
  outlineOffset: -MAP_SCALE,
}

/**
 * A route's text objects.
 *
 * The layer sits inside the transformed canvas, where `NoteLayer` sits over it: a pin keeps its
 * size on screen, a text is part of the map and zooms with it, as in MDT. It comes after the map's
 * SVG, so over the mobs, where MDT draws its texts too.
 *
 * A text lets the pointer through unless a tool can act on it: the mob under it still answers, and
 * there is nothing to open, since the words are already there to read. `onSelect` is that tool,
 * Select or Erase, and `onMove` comes with Select alone. Both need the text to carry an id, which a
 * preset's objects get once the document adopts them.
 */
export default function TextLayer({
  texts,
  scale = 1,
  selectedId,
  onSelect,
  onMove,
}: {
  texts: MdtText[]
  /** The map's zoom, which turns the hand's travel into map pixels while a text is dragged. */
  scale?: number
  /** The object the page is editing, so the matching text can mark itself. */
  selectedId?: string | null
  /** Clicking a text. Supplied only while a tool can act on one. */
  onSelect?: (id: string) => void
  /** Dragging a text, by how far in map pixels. Fires once, on release. */
  onMove?: (id: string, by: Point) => void
}) {
  const drag = useObjectDrag(scale, onMove)
  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {texts.map((text, index) => {
        const { id } = text
        // `undefined === undefined` would mark a text the document has not adopted yet.
        const selected = id != null && id === selectedId
        const blank = isBlankText(text)
        // An emptied text is a deleted one, but the reader may still be typing in its editor.
        if (blank && !selected) return null
        const by = id != null && drag.dragging?.id === id ? drag.dragging.by : null
        const shared = {
          'data-testid': `map-text-${index}`,
          'data-selected': selected ? 'true' : undefined,
          style: { ...boxOf(text, by, blank), ...(selected ? SELECTED : {}) },
        }
        const runs = parseTextRuns(text.text).map((run, i) => (
          <span key={i} style={run.color ? { color: `#${run.color}` } : undefined}>
            {run.tag ? <TextIcon tag={run.tag} text={run.text} /> : run.text}
          </span>
        ))
        if (!onSelect || id == null) {
          return (
            <div key={`text-${index}`} {...shared} className="absolute">
              {runs}
            </div>
          )
        }
        return (
          <button
            key={`text-${index}`}
            {...shared}
            type="button"
            className="pointer-events-auto absolute cursor-pointer"
            onPointerDown={(e: ReactPointerEvent) => {
              drag.press(id, e)
              // Under Erase too, where nothing drags: left to the map, the press would start a pan
              // that takes the pointer, and the click would never reach the text.
              e.stopPropagation()
            }}
            onPointerMove={(e) => drag.move(id, e)}
            onPointerUp={(e) => drag.release(id, e)}
            onPointerCancel={(e) => drag.cancel(id, e)}
            onClick={() => {
              if (!drag.swallowClick()) onSelect(id)
            }}
          >
            {runs}
          </button>
        )
      })}
    </div>
  )
}
