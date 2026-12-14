// ABOUTME: The Vite plugin deriving a card-sized image from each committed map, for the home page's cards.
// ABOUTME: Its module also tells the app which dungeons have a map at all, so a dungeon without one asks for nothing.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { normalizePath, type Plugin } from 'vite'

const VIRTUAL = 'virtual:map-cards'
const RESOLVED = `\0${VIRTUAL}`

/**
 * Wide enough for the widest card the home grid lays out: one column, in a window just under
 * 640 px, where the image is 589 px wide. Three columns, from 1024 px, draw it 307 to 355 px wide.
 */
export const CARD_WIDTH = 640
/** `build:maps`' own default for the full map. */
const CARD_QUALITY = 82

const mapsDir = (root: string) => join(root, 'public', 'maps')

/** Every dungeon with a committed map, sorted. `build:maps` writes none for a preview dungeon without tiles. */
export function listMaps(root: string): string[] {
  return readdirSync(mapsDir(root))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length))
    .sort()
}

/**
 * The card image of `slug`'s map, encoded into `cacheRoot` unless an earlier run already did it
 * from the same map. Its folder is named after the map's bytes and the encoding, so a new map
 * gets a new card and an unchanged one is never encoded twice.
 */
export async function cardImage(root: string, cacheRoot: string, slug: string): Promise<string> {
  const map = readFileSync(join(mapsDir(root), `${slug}.webp`))
  const digest = createHash('sha256').update(map).update(`${CARD_WIDTH}:${CARD_QUALITY}`).digest('hex')
  const dir = join(cacheRoot, digest.slice(0, 16))
  const file = join(dir, `${slug}.card.webp`)
  if (existsSync(file)) return file

  mkdirSync(dir, { recursive: true })
  // Written aside, then renamed: a run stopped halfway must not leave a broken card that every
  // later run would take for a finished one.
  const partial = `${file}.${process.pid}.partial`
  await sharp(map).resize({ width: CARD_WIDTH }).webp({ quality: CARD_QUALITY }).toFile(partial)
  renameSync(partial, file)
  return file
}

/**
 * `virtual:map-cards`: each dungeon with a map, mapped to its card's URL. The cards are imported as
 * files, so Vite serves them in development and emits them, content-hashed, into the build.
 */
export function mapCards(root: string = process.cwd()): Plugin {
  let cacheRoot = ''
  return {
    name: 'map-cards',
    configResolved(config) {
      cacheRoot = join(config.cacheDir, 'map-cards')
    },
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : undefined),
    async load(id) {
      if (id !== RESOLVED) return undefined
      const slugs = listMaps(root)
      const files = await Promise.all(slugs.map((slug) => cardImage(root, cacheRoot, slug)))
      const imports = files.map((file, i) => `import card${i} from ${JSON.stringify(normalizePath(file))}`)
      const entries = slugs.map((slug, i) => `  ${JSON.stringify(slug)}: card${i},`)
      return `${imports.join('\n')}\n\nexport default {\n${entries.join('\n')}\n}\n`
    },
  }
}
