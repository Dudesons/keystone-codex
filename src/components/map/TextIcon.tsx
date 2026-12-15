// ABOUTME: One icon tag of an MDT text object, drawn in its line of text, or left as it is written.
// ABOUTME: Markers and roles are glyphs, spells, classes and specs the game's own icons.

import { Suspense, use, type CSSProperties, type ReactNode } from 'react'
import { getSpell, iconUrl } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { readIconTag } from '../../lib/mdt/iconTags'
import { RAID_MARKERS } from '../../lib/mdt/markers'
import { findTextIcon, loadTextIcons, type TableTag } from '../../lib/textIcons'
import MarkerGlyph from './MarkerGlyph'
import RoleGlyph from './RoleGlyph'

/**
 * A square of the font's size at the top of a line as high: the icon fills its line, as in MDT, and
 * follows the text's size, its alignment and its rotation.
 */
const SQUARE: CSSProperties = { display: 'inline-block', width: '1em', height: '1em', verticalAlign: 'top' }

/** A glyph drawn here, with room around its -1..1 box for the outline. */
const Glyph = ({ name, children }: { name: string; children: ReactNode }) => (
  <svg role="img" aria-label={name} viewBox="-1.1 -1.1 2.2 2.2" style={SQUARE}>
    {children}
  </svg>
)

/**
 * How large an icon's image is drawn, against its square. MDT draws the game's texture a fifth larger
 * than the square, which cuts off the border of its art (`MythicDungeonTools_UI/Kit/Icon.lua`). That
 * texture is 64 pixels wide, and the images we have from Wowhead are the 56 in its middle: part of the
 * border is gone from them already.
 */
const IMAGE_SIZE = `${((1.2 * 56) / 64) * 100}%`

/** An icon of the game, as much of its art in the square as MDT shows. */
const GameIcon = ({ name, icon }: { name: string; icon: string }) => (
  <span
    role="img"
    aria-label={name}
    style={{ ...SQUARE, backgroundImage: `url("${iconUrl(icon)}")`, backgroundPosition: 'center', backgroundSize: IMAGE_SIZE }}
  />
)

/** A tag only the table can answer. Suspends until the table is there. */
function TableIcon({ tag, text }: { tag: TableTag; text: string }) {
  const { locale } = useI18n()
  const table = use(loadTextIcons())
  const found = table && findTextIcon(table, tag, locale)
  return found ? <GameIcon {...found} /> : text
}

/**
 * `tag` is what stands between the braces and `text` the whole tag, shown when there is no icon for
 * it. While the table loads, an empty square named by the tag holds the icon's place, so the text does
 * not move when the icon comes. A tag the table lacks, such as `{left}`, does move it: the square widens
 * into the tag's words once the table is there.
 */
export default function TextIcon({ tag, text }: { tag: string; text: string }) {
  const { locale, t } = useI18n()
  const icon = readIconTag(tag)
  if (!icon) return text
  if (icon.kind === 'marker') {
    return (
      <Glyph name={t(`marker.${RAID_MARKERS[icon.marker - 1].name}`)}>
        <MarkerGlyph marker={icon.marker} size={2} />
      </Glyph>
    )
  }
  if (icon.kind === 'role') {
    return (
      <Glyph name={t(`textIcon.${icon.role}`)}>
        <RoleGlyph role={icon.role} />
      </Glyph>
    )
  }
  // A spell of the open dungeon came with it, and needs no table. One that came with no icon is asked of
  // the table like any other tag, and stays as text when the table lacks it.
  const spell = icon.kind === 'spell' ? getSpell(icon.id, locale) : undefined
  if (spell?.icon) return <GameIcon {...spell} />
  return (
    <Suspense fallback={<span role="img" aria-label={text} style={SQUARE} />}>
      <TableIcon tag={icon} text={text} />
    </Suspense>
  )
}
