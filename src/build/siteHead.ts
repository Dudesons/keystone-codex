// ABOUTME: The Vite plugin for what a page's head cannot hold statically: the icon's PNG, rendered from the site's mark, and the tags that point at it.
// ABOUTME: A chat's preview wants an absolute image address, so those tags exist only when the build is told the site's address.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import type { HtmlTagDescriptor, Plugin } from 'vite'

/** The PNG's side, in pixels. */
export const ICON_SIZE = 512
/** A fixed name, with no content hash: its address is written in a tag a chat reads. */
export const ICON_FILE = 'icon.png'

/** The mark is 64 units square, and at 72 dpi a unit is a pixel: this density renders it at `ICON_SIZE`. */
const MARK_UNITS = 64
const DENSITY = (72 * ICON_SIZE) / MARK_UNITS

/**
 * The site's mark as a PNG. A chat's preview takes no SVG, and neither does a phone's home screen.
 * The mark is shapes only, so the image does not depend on the fonts of the machine that builds.
 */
export async function iconPng(root: string): Promise<Buffer> {
  const mark = readFileSync(join(root, 'public', 'favicon.svg'))
  return sharp(mark, { density: DENSITY }).resize(ICON_SIZE, ICON_SIZE).png().toBuffer()
}

const meta = (property: string, content: string): HtmlTagDescriptor => ({
  tag: 'meta',
  attrs: { property, content },
  injectTo: 'head',
})

/**
 * The tags that point at the PNG. The touch icon is relative, as every asset of the build is. The
 * preview's tags are not: a chat resolves a relative image against the host's root, which is
 * outside a site served under a sub-path. Without the site's address they are left out, and a
 * pasted link shows a title and a description with no image.
 */
export function headTags(siteUrl: string | undefined): HtmlTagDescriptor[] {
  const touchIcon: HtmlTagDescriptor = {
    tag: 'link',
    attrs: { rel: 'apple-touch-icon', href: `./${ICON_FILE}` },
    injectTo: 'head',
  }
  if (!siteUrl) return [touchIcon]
  const site = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`
  return [
    touchIcon,
    meta('og:url', site),
    meta('og:image', `${site}${ICON_FILE}`),
    meta('og:image:width', String(ICON_SIZE)),
    meta('og:image:height', String(ICON_SIZE)),
  ]
}

/**
 * `siteUrl` is the address the site is published at. No file gives the build that address: it reads
 * it from `SITE_URL`, which the deploy workflow takes from GitHub Pages, so a fork that deploys
 * gets its own preview address without editing the build.
 */
export function siteHead(root: string = process.cwd(), siteUrl: string | undefined = process.env.SITE_URL): Plugin {
  return {
    name: 'site-head',
    // The PNG exists in a build only, so its tags do too: the development server would link an image it does not serve.
    apply: 'build',
    transformIndexHtml: () => headTags(siteUrl),
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: ICON_FILE, source: await iconPng(root) })
    },
  }
}
