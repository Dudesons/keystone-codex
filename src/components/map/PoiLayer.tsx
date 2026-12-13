// ABOUTME: The dungeon's points of interest — items, entrances, graveyards, shortcuts, named points — drawn on the map.
// ABOUTME: Inside the transformed svg, like the blips: a point belongs to a place, not a screen.

import type { Poi } from '../../lib/types'
import { getSpell, iconUrl } from '../../lib/data'
import { toPixels } from '../../lib/geometry'
import { useI18n } from '../../lib/i18n/context'
import type { TranslationKey } from '../../lib/i18n/en'
import { DEFAULT_LOCALE, type Locale } from '../../lib/i18n/locales'

/** Map pixels per unit of a POI's declared `size`, chosen so a size-15 item reads like a pip. */
const SIZE_UNIT = 1.6

const radiusOf = (poi: Poi) => ((poi.info?.size ?? 12) * (poi.sizeMult ?? 1) * SIZE_UNIT) / 2

/**
 * The points named by an interface word and drawn with a glyph, rather than by a spell. Any other
 * point is drawn with its spell's icon and name when it points at one, with `NAMED_GLYPH` and its
 * own name when it names itself, and as `?` otherwise.
 */
const LANDMARKS: Record<string, { glyph: string; label: TranslationKey }> = {
  dungeonEntrance: { glyph: '⌂', label: 'map.dungeonEntrance' },
  graveyard: { glyph: '✝', label: 'map.graveyard' },
  tuSkip: { glyph: '»', label: 'map.shortcut' },
}

/**
 * MDT's door to another floor. The codex flattens a dungeon's floors (#19), so it would lead
 * nowhere: kept in the data, never drawn.
 */
const UNDRAWN = new Set(['mapLink'])

/**
 * The glyph of a point that names itself rather than a spell, such as Murder Row's snitches. MDT
 * draws those with a Blizzard atlas or file id, art the site does not have; their name says the rest.
 */
const NAMED_GLYPH = '◆'

/**
 * A numbered point's name, as MDT's tooltip writes it (`Modules/Pointsofinterest.lua`): the number
 * takes the place of a `%d` in the name, or follows a name that leaves no room for one.
 */
const numbered = (name: string, index?: number) =>
  index === undefined ? name : name.includes('%d') ? name.replace('%d', String(index)) : `${name} ${index}`

/**
 * The words of a point that names itself, in the reader's language: the extraction's `text` for
 * it, in English when the language has none, and MDT's English key in a dungeon extracted before
 * `text` existed. A graveyard or a shortcut MDT says what unlocks has that condition alone, as its
 * description. Empty for any other point.
 */
function ownWords(poi: Poi, locale: Locale) {
  const words = poi.info?.text?.[locale] ?? poi.info?.text?.[DEFAULT_LOCALE]
  const name = words?.name ?? poi.info?.name
  return {
    name: name === undefined ? undefined : numbered(name, poi.index),
    description: words?.description ?? poi.info?.description,
  }
}

export default function PoiLayer({
  pois,
  onHover,
}: {
  pois: Poi[]
  onHover: (index: number | null) => void
}) {
  const { t, locale } = useI18n()
  return (
    <>
      {/* Its own clip, rather than DungeonMap's `blip-clip`: a layer that depends on a
          `<defs>` declared by its parent cannot be mounted — or tested — on its own.
          A fragment, not a wrapping `<g>`: DungeonMap.test.tsx finds blips by
          `svg > g` filtered to those with a circle, and an empty wrapper whose only
          circle is this clip definition would count as an extra blip. */}
      <defs>
        <clipPath id="poi-icon-clip" clipPathUnits="objectBoundingBox">
          <circle cx="0.5" cy="0.5" r="0.5" />
        </clipPath>
      </defs>
      {pois.map((poi, index) => {
        // Skipped rather than filtered out: `index` is the POI's place in the dungeon's list, which
        // `onHover` reports and DungeonMap reads the tooltip's POI back from.
        if (UNDRAWN.has(poi.type)) return null
        const { x, y } = toPixels(poi.x, poi.y)
        const r = radiusOf(poi)
        const landmark = LANDMARKS[poi.type]
        const spell = poi.info?.spellId ? getSpell(poi.info.spellId, locale) : undefined
        const own = ownWords(poi, locale)
        return (
          <g
            key={`poi-${index}`}
            data-testid={`poi-${index}`}
            onMouseEnter={() => onHover(index)}
            onMouseLeave={() => onHover(null)}
            style={{ cursor: 'help' }}
          >
            <circle cx={x} cy={y} r={r + 2} fill="#0b0d12" fillOpacity={0.75} stroke="#7fb069" strokeWidth={2} />
            {spell ? (
              <image href={iconUrl(spell.icon)} x={x - r} y={y - r} width={r * 2} height={r * 2} clipPath="url(#poi-icon-clip)" />
            ) : (
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.4} fill="#7fb069">
                {landmark?.glyph ?? (own.name ? NAMED_GLYPH : '?')}
              </text>
            )}
            <title>{landmark ? t(landmark.label) : spell ? numbered(spell.name, poi.index) : (own.name ?? t('map.item'))}</title>
          </g>
        )
      })}
    </>
  )
}

/** The hover panel, in the slot `CloneTooltip` uses: one hover slot, one convention. */
export function PoiTooltip({ poi }: { poi: Poi }) {
  const { t, locale } = useI18n()
  const landmark = LANDMARKS[poi.type]
  const spell = poi.info?.spellId ? getSpell(poi.info.spellId, locale) : undefined
  const own = ownWords(poi, locale)
  const title = landmark
    ? t(landmark.label)
    : spell
      ? numbered(spell.name, poi.index)
      : (own.name ?? String(poi.info?.spellId ?? ''))
  // A point that names itself without a spell is no item: a snitch or a prisoner is not something
  // to use, and its own name already says what it is.
  const item = !landmark && (spell !== undefined || own.name === undefined)

  return (
    <div className="pointer-events-none absolute top-3 left-3 max-w-72 rounded border border-ink-700 bg-ink-900/95 px-3 py-2 text-sm shadow-lg">
      <div className="flex items-center gap-2">
        {spell && <img src={iconUrl(spell.icon)} alt="" className="h-6 w-6 rounded" />}
        <span className="font-semibold text-ink-100">{title}</span>
      </div>
      {/* Only an item gets a category line: a landmark's title already says what it is —
          "Dungeon entrance", "Graveyard" — and repeating it here would be the same text twice
          in one tooltip. */}
      {item && <div className="mt-0.5 text-xs text-ink-400">{t('map.item')}</div>}
      {spell?.description && <p className="mt-1 text-xs text-ink-300">{spell.description}</p>}
      {own.description && <p className="mt-1 text-xs text-ink-300">{own.description}</p>}
    </div>
  )
}
