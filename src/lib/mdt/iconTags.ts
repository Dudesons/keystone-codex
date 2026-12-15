// ABOUTME: What an icon tag in an MDT text object stands for: a marker, a role, a spell, a spec or a class name.
// ABOUTME: The rules are MDT's own; whether the app has an icon for it is for TextIcon to say.

import { DICTIONARIES } from '../i18n/dictionaries'
import { LOCALES } from '../i18n/locales'
import { RAID_MARKERS, type RaidMarker } from './markers'

const ROLES = ['tank', 'healer', 'dps'] as const
export type Role = (typeof ROLES)[number]

export type IconTag =
  | { kind: 'marker'; marker: RaidMarker }
  | { kind: 'role'; role: Role }
  | { kind: 'spell' | 'spec'; id: number }
  /** Any other word, in lower case: a class, if the table of `textIcons.ts` knows it. */
  | { kind: 'name'; name: string }

/**
 * Every word that names a marker. MDT takes the English name and the client's; here each language
 * of the site counts for every reader, so a tag reads the same on both sides of a session. MDT also
 * takes the names the game's chat knows (`ICON_TAG_LIST`, `Modules/PresetTextIcons.lua:196-197`), which
 * are not read here: no source of ours lists them, and MDT's picker never inserts them.
 */
const MARKERS = new Map<string, RaidMarker>([
  ...RAID_MARKERS.flatMap(({ marker, name }): [string, RaidMarker][] => [
    [`rt${marker}`, marker],
    [name, marker],
    ...LOCALES.map((locale): [string, RaidMarker] => [DICTIONARIES[locale][`marker.${name}`].toLowerCase(), marker]),
  ]),
  ['x', 7],
])

const MAX_ID = 2147483647

/** An id the game would accept (`parseId`, `Modules/PresetTextIcons.lua:114-120`). */
function parseId(text: string | undefined): number | null {
  if (!text || !/^\d{1,10}$/.test(text)) return null
  const id = Number(text)
  return id > 0 && id <= MAX_ID ? id : null
}

/**
 * What a tag stands for, from the characters between its braces, or null for one that stays as it is
 * written. Follows `renderTag` (`Modules/PresetTextIcons.lua:220-250`): the name ends at the first
 * colon, and a spell's id at the first character that is no digit, which is how a size is ignored.
 *
 * `{icon:ID}` names a texture by its game file id, which only the game's files can resolve.
 */
export function readIconTag(tag: string): IconTag | null {
  const colon = tag.indexOf(':')
  const name = (colon === -1 ? tag : tag.slice(0, colon)).toLowerCase()
  const argument = colon === -1 ? '' : tag.slice(colon + 1)
  if (name === 'spell' || name === 'spec') {
    const id = parseId(name === 'spell' ? /^\d+/.exec(argument)?.[0] : argument)
    return id === null ? null : { kind: name, id }
  }
  if (!name || argument || name === 'icon') return null
  const role = ROLES.find((r) => r === name)
  if (role) return { kind: 'role', role }
  const marker = MARKERS.get(name)
  return marker ? { kind: 'marker', marker } : { kind: 'name', name }
}
