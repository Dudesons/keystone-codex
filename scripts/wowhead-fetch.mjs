// ABOUTME: Fetching from Wowhead: retries, a pool of workers, one tooltip per language, an image to disk.
// ABOUTME: Shared by fetch-assets.mjs and fetch-text-icons.mjs, which run their jobs at import.

import fs from 'node:fs'
import { WOWHEAD_LOCALES } from './config.mjs'

/** Runs `worker` over every item with a fixed-size pool. */
export async function pool(items, size, worker) {
  const queue = [...items]
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) {
        const item = queue.shift()
        try {
          results.push(await worker(item))
        } catch (err) {
          results.push({ item, error: err.message })
        }
      }
    }),
  )
  return results
}

export async function fetchRetry(url, init, attempts = 3) {
  let lastErr
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init)
      if (res.ok) return res
      // 404 = the resource is gone for good, no point insisting.
      if (res.status === 404) return null
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, 300 * 2 ** i))
  }
  throw lastErr
}

/** One tooltip, parsed. `parse` is the whole difference between a spell and a creature. */
async function fetchTooltip(kind, id, wowheadLocale, parse) {
  const res = await fetchRetry(
    `https://nether.wowhead.com/tooltip/${kind}/${id}?dataEnv=1&locale=${wowheadLocale}`,
  )
  return res ? parse(await res.json()) : null
}

/**
 * One id in every configured language, base language first.
 *
 * The base is fetched on its own and before the rest: without it there is nothing to build,
 * so there is no point spending a request per remaining locale. Returns null in that case.
 * The merging itself lives in wowhead-tooltip.mjs, where it is tested against captured
 * responses.
 */
export async function fetchLocales(kind, id, parse) {
  const [baseLocale, ...others] = WOWHEAD_LOCALES

  const base = await fetchTooltip(kind, id, baseLocale.wowhead, parse)
  if (!base) return null

  const entries = [{ lang: baseLocale.lang, tooltip: base }]
  for (const { lang, wowhead } of others) {
    entries.push({ lang, tooltip: await fetchTooltip(kind, id, wowhead, parse) })
  }
  return entries
}

/** Saves an image to `dest`, unless it is already there and `force` is not set. */
export async function downloadTo(url, dest, { force }) {
  if (!force && fs.existsSync(dest)) return 'cached'
  const res = await fetchRetry(url)
  if (!res) return 'missing'
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
  return 'downloaded'
}

/** A spell's icon at 56 px, the size every icon of the codex is kept at. */
export const iconImage = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`
