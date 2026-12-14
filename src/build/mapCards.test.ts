// ABOUTME: Tests the mapCards plugin: which dungeons have a committed map, and the card-sized image derived from each.
// ABOUTME: Runs on the real committed maps, copied into a scratch folder wherever a test needs to change one.

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { CARD_WIDTH, cardImage, listMaps } from './mapCards'

const ROOT = process.cwd()
const mapOf = (root: string, slug: string) => join(root, 'public', 'maps', `${slug}.webp`)

const scratch: string[] = []
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

function scratchDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'map-cards-'))
  scratch.push(dir)
  return dir
}

/** A root holding the named real maps, beside the digest file `build:maps` keeps in the same folder. */
function rootWith(...slugs: string[]): string {
  const root = scratchDir()
  mkdirSync(join(root, 'public', 'maps'), { recursive: true })
  for (const slug of slugs) copyFileSync(mapOf(ROOT, slug), mapOf(root, slug))
  copyFileSync(
    join(ROOT, 'public', 'maps', 'source-digests.json'),
    join(root, 'public', 'maps', 'source-digests.json'),
  )
  return root
}

describe('listMaps', () => {
  it('names each dungeon whose map is committed, sorted, and nothing else the folder holds', () => {
    expect(listMaps(rootWith('murder-row', 'altar-of-fangs'))).toEqual(['altar-of-fangs', 'murder-row'])
  })

  it('names every dungeon of the current season, whose cards never wait for a map', () => {
    const seasons = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'generated', 'seasons.json'), 'utf8')) as {
      status: string
      dungeons: string[]
    }[]
    const current = seasons.find((season) => season.status === 'current')!.dungeons
    expect(listMaps(ROOT)).toEqual(expect.arrayContaining(current))
  })
})

/**
 * An image's dimensions and format, read from its bytes: handed a path, libvips keeps the file open
 * on Windows, and the scratch folder can no longer be removed.
 */
const metadataOf = (file: string) => sharp(readFileSync(file)).metadata()

describe('cardImage', () => {
  it('derives a WebP as wide as a card can be, in the proportions of its map', async () => {
    const root = rootWith('altar-of-fangs')
    const card = await metadataOf(await cardImage(root, scratchDir(), 'altar-of-fangs'))
    const map = await metadataOf(mapOf(root, 'altar-of-fangs'))
    expect(card.format).toBe('webp')
    expect(card.width).toBe(CARD_WIDTH)
    expect(card.height).toBe(Math.round((CARD_WIDTH * map.height!) / map.width!))
  })

  it('reuses the card an earlier run derived from the same map', async () => {
    const root = rootWith('altar-of-fangs')
    const cache = scratchDir()
    const first = await cardImage(root, cache, 'altar-of-fangs')
    // Encoding the card again would overwrite this.
    writeFileSync(first, 'kept')
    expect(await cardImage(root, cache, 'altar-of-fangs')).toBe(first)
    expect(readFileSync(first, 'utf8')).toBe('kept')
  })

  it('derives the card afresh once its map changes', async () => {
    const root = rootWith('altar-of-fangs')
    const cache = scratchDir()
    const before = await cardImage(root, cache, 'altar-of-fangs')
    copyFileSync(mapOf(ROOT, 'murder-row'), mapOf(root, 'altar-of-fangs'))
    const after = await cardImage(root, cache, 'altar-of-fangs')
    expect(after).not.toBe(before)
    expect(readFileSync(after).equals(readFileSync(before))).toBe(false)
  })
})

describe('virtual:map-cards', () => {
  it('gives a card for every committed map, and for nothing else', async () => {
    const cards = (await import('virtual:map-cards')).default
    expect(Object.keys(cards).sort()).toEqual(listMaps(ROOT))
    for (const [slug, url] of Object.entries(cards)) expect(url).toContain(`${slug}.card`)
  })
})
