// ABOUTME: Tests the siteHead plugin: the PNG it renders from the site's mark, and the tags it adds to the page.
// ABOUTME: The tags that need the site's absolute address exist only when the build is told that address.

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { ICON_FILE, ICON_SIZE, headTags, iconPng } from './siteHead'

/** A tag's attributes, by the property or the relation it carries. */
const attrsOf = (siteUrl: string | undefined) =>
  Object.fromEntries(
    headTags(siteUrl).map((tag) => {
      const attrs = tag.attrs as Record<string, string>
      return [attrs.property ?? attrs.rel, attrs.content ?? attrs.href]
    }),
  )

describe('headTags', () => {
  it('adds the touch icon alone when the build is not told the site’s address', () => {
    expect(attrsOf(undefined)).toEqual({ 'apple-touch-icon': './icon.png' })
    expect(attrsOf('')).toEqual({ 'apple-touch-icon': './icon.png' })
  })

  it('gives the preview image an absolute address, with its size, when it is', () => {
    expect(attrsOf('https://example.test/codex')).toEqual({
      'apple-touch-icon': './icon.png',
      'og:url': 'https://example.test/codex/',
      'og:image': 'https://example.test/codex/icon.png',
      'og:image:width': '512',
      'og:image:height': '512',
    })
  })

  it('reads an address the same with or without its trailing slash', () => {
    expect(headTags('https://example.test/codex/')).toEqual(headTags('https://example.test/codex'))
    expect(attrsOf('https://example.test/')['og:image']).toBe('https://example.test/icon.png')
  })

  it('puts every tag in the head', () => {
    expect(headTags('https://example.test/').every((tag) => tag.injectTo === 'head')).toBe(true)
  })
})

describe('iconPng', () => {
  it('renders the committed mark as a square PNG of the size its tags announce', async () => {
    const metadata = await sharp(await iconPng(process.cwd())).metadata()
    expect(ICON_FILE).toBe('icon.png')
    expect(metadata.format).toBe('png')
    expect(metadata.width).toBe(ICON_SIZE)
    expect(metadata.height).toBe(ICON_SIZE)
  })

  it('draws the mark, not a blank square: gold on the keystone, its keyhole dark, nothing outside the rounded corner', async () => {
    const pixel = async (left: number, top: number) => [
      ...(await sharp(await iconPng(process.cwd()))
        .extract({ left, top, width: 1, height: 1 })
        .raw()
        .toBuffer()),
    ]
    // The keystone's upper band, above the keyhole: `#e0b552`.
    expect(await pixel(256, 120)).toEqual([224, 181, 82, 255])
    // The keyhole's round head, at the centre of its circle: `#111520`.
    expect(await pixel(256, 216)).toEqual([17, 21, 32, 255])
    // The corner the rounded square leaves out.
    expect((await pixel(0, 0))[3]).toBe(0)
  })
})
