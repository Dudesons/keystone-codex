// ABOUTME: Builds the markdown stubs for content/ and decides which ones to write.
// ABOUTME: Filesystem-free, so the "never overwrite an existing card" invariant can be tested.

/**
 * Building the markdown stubs, and deciding which ones to write.
 *
 * Separated from the writing so the invariant that matters can be tested without a
 * filesystem: **an existing card is never overwritten**. Re-running the scaffold after an MDT
 * update adds the new mobs and touches nothing else — someone's written judgement is the one
 * thing in this repository that cannot be regenerated.
 */

import { mobsByNpc } from '../src/lib/npcs.ts'
import { WOWHEAD_LOCALES } from './config.mjs'

const BASE_LANG = WOWHEAD_LOCALES[0].lang

export const TIMERS = {
  // Minutes on the M+ timer. The ones we do not know stay empty, to be filled by hand.
  'murder-row': 34,
  'ruby-life-pools': 28,
}

/** Escapes a value for a double-quoted YAML scalar. */
export const yamlString = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/** Spell labels in the base language — that is what the stubs quote. */
export const spellText = (spells, id) => spells[String(id)]?.text?.[BASE_LANG]

export function mobFileName(enemy) {
  const slug = enemy.name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${enemy.id}-${slug || 'mob'}.md`
}

export function buildMobStub(enemy, spells) {
  const lines = ['---']
  lines.push(`npcId: ${enemy.id}`)
  lines.push(`name: ${yamlString(enemy.name)}   # auto`)
  lines.push(`count: ${enemy.count}   # auto — forces per unit`)
  if (enemy.isBoss) lines.push('isBoss: true   # auto')
  lines.push('')
  lines.push('# TO FILL IN: low | medium | high | lethal')
  lines.push('threat:')
  lines.push('# TO FILL IN: caster | melee | patrol | add')
  lines.push('role:')
  lines.push('# OPTIONAL — overrides MDT: boss | miniboss')
  lines.push('rank:')

  if (enemy.cc.length) {
    lines.push(`# Applicable CC (auto, from MDT): ${enemy.cc.join(', ')}`)
  }

  if (enemy.spells.length) {
    lines.push('')
    lines.push('spells:')
    for (const s of enemy.spells) {
      const info = spellText(spells, s.id)
      lines.push(`  - id: ${s.id}`)
      if (info?.name) lines.push(`    name: ${yamlString(info.name)}   # auto`)
      const facts = [info?.castTime, info?.range, s.dispel?.length ? `dispel: ${s.dispel.join('/')}` : null]
        .filter(Boolean)
        .join(' · ')
      if (facts) lines.push(`    # ${facts}`)
      lines.push('    # tag: kick | dodge | dispel | tank | soak | ignore')
      lines.push('    tag: todo')
      lines.push('    note:')
    }
  }

  lines.push('')
  lines.push('# The trap: the sentence that avoids the wipe. Leave empty if the mob is harmless.')
  lines.push('trap:')
  lines.push('')
  lines.push('# Tips: a sentence, a YouTube link, or a screenshot committed under public/tips/.')
  lines.push('# See CONTRIBUTING.md. Uncomment and fill in — an empty `tips:` is not a tip.')
  lines.push('# tips:')
  lines.push('#   - text: "…"')
  lines.push('---')
  lines.push('')
  lines.push(`<!-- Free prose: positioning, focus order, cooldowns. -->`)
  lines.push('')
  return lines.join('\n')
}

export function buildDungeonStub(dungeon) {
  const timer = TIMERS[dungeon.slug]
  return [
    '---',
    `name: ${yamlString(dungeon.englishName)}   # auto`,
    `# M+ timer in minutes${timer ? '' : ' — TO FILL IN'}`,
    `timer:${timer ? ` ${timer}` : ''}`,
    '# One sentence summing the dungeon up, shown on the home page.',
    'summary:',
    '# Boss order, only when mdtIdx gets it wrong — npcIds as the group meets them.',
    'bosses:',
    '---',
    '',
    '## Route plan',
    '',
    '<!-- Pack order, skips, where to drop bloodlust. -->',
    '',
    '## Affixes',
    '',
    '<!-- What changes week to week. -->',
    '',
  ].join('\n')
}

/**
 * What the scaffold would write for one dungeon.
 *
 * `existing` is the file names of that dungeon's folder. Nothing is written here: a card that
 * already exists is counted and skipped, never rebuilt. A mob's card is known by the npc id its
 * name starts with, since MDT can rename a mob: a second card for one npc id would hide the first.
 */
export function scaffoldPlan(dungeon, spells, existing) {
  const create = []
  let kept = 0

  // A translation (`<id>-<slug>.<locale>.md`) is not a card: it only translates one.
  const withCard = new Set(existing.map((name) => /^(\d+)-[^.]*\.md$/.exec(name)?.[1]))

  if (existing.includes('_dungeon.md')) kept++
  else create.push({ name: '_dungeon.md', content: buildDungeonStub(dungeon) })

  // MDT can list an NPC several times: its one card holds the spells of every entry.
  const mobs = mobsByNpc(dungeon.enemies)
  for (const enemy of mobs.values()) {
    if (withCard.has(String(enemy.id))) {
      kept++
      continue
    }
    create.push({ name: mobFileName(enemy), content: buildMobStub(enemy, spells) })
  }

  return { create, kept, mobs: mobs.size }
}
