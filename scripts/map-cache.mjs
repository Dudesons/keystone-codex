// ABOUTME: Decides whether a dungeon's map has to be re-encoded, where each season's tiles are, and what missing tiles mean.
// ABOUTME: Its own module because build-maps.mjs runs its job at import and cannot be imported.

import { createHash } from 'node:crypto'
import path from 'node:path'

/**
 * A digest of everything that decides one map's bytes.
 *
 * The WebP encoder is not byte-stable: the same tiles encoded twice come out a few dozen bytes
 * apart, so the output cannot be compared to itself to answer "did anything change". The inputs
 * can. Tiles are sorted by index, so the digest describes the picture rather than the order the
 * directory happened to be read in, and each tile contributes its index as well as its content —
 * the same tiles in different places are a different map.
 *
 * `quality` and the dimensions are in here for a less obvious reason: without them, changing
 * MAP_QUALITY would be silently inert on any checkout whose maps are already built.
 */
export function sourceDigest({ quality, width, height, tiles }) {
  const hash = createHash('sha256')
  hash.update(`webp q=${quality} ${width}x${height}\n`)
  for (const { n, hash: tileHash } of [...tiles].sort((a, b) => a.n - b.n)) {
    hash.update(`${n}:${tileHash}\n`)
  }
  return hash.digest('hex')
}

/**
 * Why this map has to be rebuilt, or null if it does not.
 *
 * A reason rather than a boolean, so the run can say what moved instead of quietly skipping
 * seven of eight dungeons and leaving the reader to wonder whether it worked.
 *
 * `outputExists` is checked at all because a recorded digest is a claim about a file, not a
 * promise the file is still there — delete a map and the digest alone would never rebuild it.
 * Which of the two rebuild reasons wins when both apply decides only the wording.
 */
export function rebuildReason({ digest, previous, outputExists, force }) {
  if (force) return 'forced'
  if (!outputExists) return 'output missing'
  if (!previous) return 'first build'
  if (previous !== digest) return 'source changed'
  return null
}

/**
 * The recorded digests of maps this run does not rebuild.
 *
 * `build:maps` rewrites `source-digests.json` whole. An archived dungeon's map is never rebuilt —
 * its tiles may no longer be in MDT at all — so its digest is carried over rather than dropped:
 * dropped, the map would rebuild for nothing the day its dungeon came back into a pool.
 */
export function carryDigests(previous, slugs) {
  const kept = {}
  for (const slug of slugs) {
    if (previous[slug]) kept[slug] = previous[slug]
  }
  return kept
}

/**
 * What a map whose tiles are missing means for the run, or null when its tile folder is there.
 *
 * A preview dungeon is skipped: MDT's development branch lists dungeons before it ships their
 * art, and the app shows "Map coming" rather than the run failing over it. For any other season
 * it stops the run: a current dungeon without tiles is an extraction gone wrong, and a map
 * silently missing from the season players run is worse than a failed build.
 */
export function missingTiles({ status, textureFolder, folderExists }) {
  if (textureFolder && folderExists) return null
  return status === 'preview' ? 'skip' : 'throw'
}

/**
 * Where each extracted season's tiles are read from: the current season's under the installed
 * MDT, a preview's under the checkout `previewPath` names, or `null` when there is none.
 *
 * The tiles' counterpart of `seasonSources`, which decides the same for the data. It is a
 * function of its inputs, and lives here rather than in `build-maps.mjs`, because that script
 * runs at import and so nothing in it can be tested. The config is read only when a checkout is
 * there to place: a machine without one must not care what the config declares.
 */
export function seasonTileRoots({ seasonRows, seasons, mdtPath, mdtFolder, previewPath }) {
  const preview = seasonRows.find((row) => row.status === 'preview')
  let previewRoot = null
  if (preview && previewPath) {
    const declared = seasons.find((season) => season.id === preview.id)
    if (!declared) {
      throw new Error(
        `seasons.json names ${preview.id} as the preview, but scripts/config.mjs no longer declares it. Run \`npm run extract\` first.`,
      )
    }
    previewRoot = path.join(previewPath, declared.mdtFolder, 'Textures')
  }
  return { current: path.join(mdtPath, mdtFolder, 'Textures'), preview: previewRoot }
}
