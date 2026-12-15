// ABOUTME: One of MDT's eight raid target markers, drawn as an SVG shape in MDT's colour.
// ABOUTME: Shared by the map's blips, the marker palette and the text icons, so all show the same thing.

import { RAID_MARKERS, type RaidMarker } from '../../lib/mdt/markers'

/**
 * Each marker in a box from -1 to 1, centred on the origin, y pointing down. `shape` is filled in
 * the marker's colour and outlined dark, so it reads over a portrait of any colour; `detail`, where
 * there is one, is drawn over it in the outline's colour.
 *
 * Drawn here rather than taken from the game: its `UI-RaidTargetingIcon_<n>` textures live in the
 * client's storage, not in the addon. See the raid markers design, decision 6.
 */
const SHAPES: Record<RaidMarker, { shape: string; detail?: string }> = {
  1: {
    shape:
      'M0,-1 L0.235,-0.324 L0.951,-0.309 L0.38,0.124 L0.588,0.809 L0,0.4 L-0.588,0.809 L-0.38,0.124 L-0.951,-0.309 L-0.235,-0.324 Z',
  },
  2: { shape: 'M-0.8,0 A0.8,0.8 0 1,0 0.8,0 A0.8,0.8 0 1,0 -0.8,0 Z' },
  3: { shape: 'M0,-1 L0.75,0 L0,1 L-0.75,0 Z' },
  4: { shape: 'M0,-0.95 L0.95,0.75 L-0.95,0.75 Z' },
  // A crescent opening to the right: an outer arc round the left, and a shallower one back.
  5: { shape: 'M0.3,-0.8 A0.85,0.85 0 1,0 0.3,0.8 A0.84,0.84 0 0,1 0.3,-0.8 Z' },
  6: { shape: 'M-0.72,-0.72 H0.72 V0.72 H-0.72 Z' },
  7: {
    shape: 'M-0.9,-0.6 L-0.6,-0.9 L0,-0.3 L0.6,-0.9 L0.9,-0.6 L0.3,0 L0.9,0.6 L0.6,0.9 L0,0.3 L-0.6,0.9 L-0.9,0.6 L-0.3,0 Z',
  },
  8: {
    shape:
      'M0,-0.95 C0.55,-0.95 0.85,-0.6 0.85,-0.15 C0.85,0.2 0.65,0.35 0.5,0.4 L0.5,0.8 L-0.5,0.8 L-0.5,0.4 C-0.65,0.35 -0.85,0.2 -0.85,-0.15 C-0.85,-0.6 -0.55,-0.95 0,-0.95 Z',
    // Two eyes and a nose.
    detail:
      'M-0.48,-0.1 A0.2,0.2 0 1,0 -0.08,-0.1 A0.2,0.2 0 1,0 -0.48,-0.1 Z M0.08,-0.1 A0.2,0.2 0 1,0 0.48,-0.1 A0.2,0.2 0 1,0 0.08,-0.1 Z M0,0.15 L0.1,0.35 L-0.1,0.35 Z',
  },
}

const OUTLINE = '#0b0d12'

/** The dark outline every glyph drawn here shares, in units of its -1..1 box. */
export const GLYPH_OUTLINE = { stroke: OUTLINE, strokeWidth: 0.14, strokeLinejoin: 'round' } as const

export default function MarkerGlyph({
  marker,
  x = 0,
  y = 0,
  size,
}: {
  marker: RaidMarker
  x?: number
  y?: number
  /** The width of the glyph's -1..1 box, in the parent's units. */
  size: number
}) {
  const { shape, detail } = SHAPES[marker]
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 2})`}>
      <path d={shape} fill={RAID_MARKERS[marker - 1].color} {...GLYPH_OUTLINE} />
      {detail && <path d={detail} fill={OUTLINE} />}
    </g>
  )
}
