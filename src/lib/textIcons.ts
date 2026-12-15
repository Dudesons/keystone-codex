// ABOUTME: The icons and names MDT's text tags stand for: the picker's spells, the classes and their specs.
// ABOUTME: A generated table in a chunk of its own, fetched only once a text object holds such a tag.

import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import type { IconTag } from './mdt/iconTags'

/** An icon of `public/icons/`, and the name of what it shows. English is always there. */
interface NamedIcon {
  icon: string
  text: Record<typeof DEFAULT_LOCALE, { name: string }> & Partial<Record<Locale, { name: string }>>
}

/** `src/data/generated/text-icons.json`, written by `scripts/fetch-text-icons.mjs`. */
export interface TextIconTable {
  spells: Partial<Record<string, NamedIcon>>
  classes: Record<string, NamedIcon>
  specs: Partial<Record<string, NamedIcon & { class: string }>>
}

/** The tags the table answers. Markers and roles are drawn by the app itself. */
export type TableTag = Exclude<IconTag, { kind: 'marker' | 'role' }>

let table: Promise<TextIconTable | null> | undefined

/**
 * The table, fetched once and for all, as React's `use()` wants it. It resolves to null when the chunk
 * would not load: a text stays readable with its tags as written, so the page offers no reload for it.
 */
export function loadTextIcons(): Promise<TextIconTable | null> {
  table ??= import('../data/generated/text-icons.json').then(
    (module) => module.default as TextIconTable,
    () => null,
  )
  return table
}

const nameOf = (entry: NamedIcon, locale: Locale): string => (entry.text[locale] ?? entry.text[DEFAULT_LOCALE]).name

/** The icon a tag stands for and its name in the reader's language, or null when the table lacks it. */
export function findTextIcon(
  { spells, classes, specs }: TextIconTable,
  tag: TableTag,
  locale: Locale,
): { icon: string; name: string } | null {
  if (tag.kind === 'spec') {
    const spec = specs[tag.id]
    return spec ? { icon: spec.icon, name: `${nameOf(spec, locale)} ${nameOf(classes[spec.class], locale)}` } : null
  }
  const entry =
    tag.kind === 'name'
      ? // A class goes by its name in any language the table holds, as a marker does.
        Object.values(classes).find((c) => Object.values(c.text).some(({ name }) => name.toLowerCase() === tag.name))
      : spells[tag.id]
  return entry ? { icon: entry.icon, name: nameOf(entry, locale) } : null
}
