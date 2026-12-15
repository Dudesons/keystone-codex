// ABOUTME: A role's icon, drawn as an SVG shape: a blue shield, a green cross, a red sword.
// ABOUTME: A sibling of MarkerGlyph, for the {tank}, {healer} and {dps} tags of MDT's text objects.

import type { Role } from '../../lib/mdt/iconTags'
import { GLYPH_OUTLINE } from './MarkerGlyph'

/**
 * Each role in a box from -1 to 1, y pointing down. Drawn here rather than taken from the game, whose
 * role icons are interface art the addon only names (`ROLE_ATLASES`, `Modules/PresetTextIcons.lua`).
 */
const SHAPES: Record<Role, { color: string; shape: string }> = {
  tank: {
    color: '#3f8cff',
    shape: 'M0,-0.95 L0.82,-0.66 V0 C0.82,0.48 0.46,0.8 0,0.97 C-0.46,0.8 -0.82,0.48 -0.82,0 V-0.66 Z',
  },
  healer: {
    color: '#2fd35a',
    shape: 'M-0.3,-0.9 H0.3 V-0.3 H0.9 V0.3 H0.3 V0.9 H-0.3 V0.3 H-0.9 V-0.3 H-0.3 Z',
  },
  // A blade pointing up and right, its guard across it, its grip below.
  dps: {
    color: '#f0503c',
    shape:
      'M0.92,-0.92 L0.82,-0.4 L-0.13,0.55 L0.05,0.73 L-0.15,0.93 L-0.42,0.66 L-0.72,0.96 L-0.96,0.72 L-0.66,0.42 L-0.93,0.15 L-0.73,-0.05 L-0.55,0.13 L0.4,-0.82 Z',
  },
}

export default function RoleGlyph({ role }: { role: Role }) {
  const { color, shape } = SHAPES[role]
  return <path d={shape} fill={color} {...GLYPH_OUTLINE} />
}
