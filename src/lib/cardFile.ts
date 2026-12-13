// ABOUTME: Reads one card file under content/: its dungeon folder, its language suffix and its frontmatter.
// ABOUTME: Shared by everything that reads cards off disk: the codexData plugin's bundles and the integrity test.

import { parse as parseYaml } from 'yaml'
import { DEFAULT_LOCALE, isLocale, type Locale } from './i18n/locales'

/** One card file, its frontmatter parsed: what the content store takes, whatever read the file. */
export interface CardFile {
  /** Where the file sits, for warnings. Ends in `content/<slug>/<file>.md`. */
  path: string
  /** The file name without `.md` and without its language suffix: `134251-seneschal-mbara`, `_dungeon`. */
  name: string
  data: Record<string, unknown>
  body: string
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/

/** Exported for the integrity test, which reads the same frontmatter straight off disk. */
export function splitFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const m = FRONTMATTER.exec(raw)
  if (!m) return { data: {}, body: raw }
  try {
    return { data: (parseYaml(m[1]) as Record<string, unknown>) ?? {}, body: m[2] }
  } catch (err) {
    console.error('Invalid YAML frontmatter:', err)
    return { data: {}, body: m[2] }
  }
}

/**
 * Splits `134251-seneschal-mbara.fr` into a name and a locale.
 *
 * The locale is matched against the known list rather than "any two letters": a mob slug can
 * legitimately end in a two-letter segment, and `_dungeon.md` must not be read as a file
 * named `_dungeon` in some language called `md`.
 */
function splitLocale(name: string): { name: string; locale: Locale } {
  const cut = name.lastIndexOf('.')
  if (cut > 0) {
    const suffix = name.slice(cut + 1)
    if (isLocale(suffix)) return { name: name.slice(0, cut), locale: suffix }
  }
  return { name, locale: DEFAULT_LOCALE }
}

const CARD_PATH = /content\/([^/]+)\/(.+)\.md$/

/**
 * One card file's text, read into what the content store takes. `undefined` for a path outside
 * `content/<slug>/`, which no card can be.
 */
export function parseCardFile(
  path: string,
  raw: string,
): { slug: string; locale: Locale; card: CardFile } | undefined {
  const m = CARD_PATH.exec(path.replace(/\\/g, '/'))
  if (!m) return undefined
  const [, slug, rawName] = m
  const { name, locale } = splitLocale(rawName)
  return { slug, locale, card: { path, name, ...splitFrontmatter(raw) } }
}
