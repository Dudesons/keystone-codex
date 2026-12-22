// ABOUTME: Reads what a content card claims, and audits those claims against the current data.
// ABOUTME: Pure: the caller supplies the file contents, so this is testable without a filesystem.

import { parse as parseYaml } from 'yaml'
import { mobsByNpc } from '../src/lib/npcs.ts'
import { parseTips } from '../src/lib/tips.ts'
import { isAnnotated, isWritten, proseOf } from '../src/lib/written.ts'
import { WOWHEAD_LOCALES } from './config.mjs'

const BASE_LANG = WOWHEAD_LOCALES[0].lang

/** Locales a card may be suffixed with: the same list the fetch is configured for. */
const LOCALES = new Set(WOWHEAD_LOCALES.map((l) => l.lang))

/**
 * The language a card file is written in.
 *
 * `263109-ulateks-chosen.fr.md` is French; the same name without a suffix is the base language.
 * A dot inside the slug is not a locale, which is why the suffix is checked against the list
 * rather than merely being present.
 */
export function cardLocale(fileName) {
  const stem = fileName.replace(/\.md$/, '')
  const cut = stem.lastIndexOf('.')
  if (cut === -1) return BASE_LANG
  const suffix = stem.slice(cut + 1)
  return LOCALES.has(suffix) ? suffix : BASE_LANG
}

/**
 * What a card claims, or null when it claims nothing usable.
 *
 * `written` is the codex's own rule, `isWritten` from `src/lib/written.ts`, whose inverse is
 * `isStub`: a card counts as written once a human has put judgement in it — prose, a trap, a
 * threat, a tip, or one annotated spell. The body and the tips are read as the codex reads them,
 * through `proseOf` and `parseTips`, and `card-audit.test.mjs` holds the two to one answer on
 * every card under content/.
 *
 * A card that cannot be parsed returns null rather than throwing: one malformed file must not
 * stop a report covering eight dungeons.
 */
export function readCardFacts(text, file) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!match) return null

  let data
  try {
    data = parseYaml(match[1])
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null

  const npcId = Number(data.npcId)
  if (!npcId) return null

  const spells = Array.isArray(data.spells)
    ? data.spells
        .filter((s) => s && Number(s.id))
        .map((s) => ({ id: Number(s.id), note: s.note ?? null, tag: s.tag ?? null }))
    : []

  const written = isWritten({
    prose: proseOf(text.slice(match[0].length)),
    trap: data.trap,
    threat: data.threat,
    tips: parseTips(data.tips, file),
    spells,
  })

  return { file, npcId, locale: cardLocale(file), spells, written }
}

/**
 * Every spell id some card annotates.
 *
 * `diffSpells` grades a moved tooltip by this set: under a note the change dates the writing,
 * elsewhere it is only a fact about the data.
 */
export function annotatedSpellIds(cards) {
  const ids = new Set()
  for (const card of cards) {
    for (const spell of card.spells) if (isAnnotated(spell)) ids.add(spell.id)
  }
  return ids
}

/** Every card of one mob, in every language, keyed by the npcId they all claim. */
function groupByNpcId(cards) {
  const groups = new Map()
  for (const card of cards) {
    if (!groups.has(card.npcId)) groups.set(card.npcId, [])
    groups.get(card.npcId).push(card)
  }
  return groups
}

/**
 * What the current data costs the cards of one dungeon.
 *
 * Severity 1 is writing the site has already stopped showing: `MobCard.tsx:49` renders a mob's
 * spells from the MDT data and looks each note up by id, so an id the data dropped takes its note
 * out of the page with no diagnostic anywhere. The same holds for a whole card whose mob left.
 *
 * Severity 2 is the opposite direction: a mob a human has written, which the data has since
 * given spells nobody has annotated. It is judged **per mob, over every locale at once**, unlike
 * severity 1 and 5, which each name one file a human has to edit.
 */
/** `Name (id, id)`, or just the ids when no label was supplied for them. */
function describeGap({ name, ids }) {
  return name ? `${name} (${ids.join(', ')})` : ids.join(', ')
}

/**
 * Which of a mob's *abilities* carry no note, and which ids were folded into one that does.
 *
 * WoW gives one ability several spell ids — the cast, the missile, the debuff, the area trigger
 * — all sharing a name, and MDT lists every one it saw the mob cast. Counting ids therefore
 * reported an ability annotated once as several gaps: on the real 6.2.8 data, 30 reported ids
 * across four cards were 8 real gaps and 22 duplicates, and three of the four cards were nothing
 * but duplicates. A section where most entries are noise trains its reader to skim the one that
 * is not.
 *
 * Two abilities can legitimately share a name, so nothing is dropped silently: what was folded
 * comes back in `folded` for a reader to disagree with. An id with no label stands alone rather
 * than being folded by accident — no label table, no grouping.
 */
function unannotatedAbilities(spells, annotated, labels) {
  const byAbility = new Map()
  for (const { id } of spells) {
    const name = labels[id] ?? labels[String(id)]
    // Unlabelled ids get a key nothing else can collide with, so each is its own group.
    const key = name ?? `\0${id}`
    if (!byAbility.has(key)) byAbility.set(key, { name: name ?? null, ids: [] })
    byAbility.get(key).ids.push(id)
  }

  const gaps = []
  const folded = []
  for (const { name, ids } of byAbility.values()) {
    const covered = ids.filter((id) => annotated.has(id))
    if (!covered.length) {
      gaps.push({ name, ids })
      continue
    }
    const bare = ids.filter((id) => !annotated.has(id))
    if (bare.length) {
      folded.push(`${name ?? bare.join(', ')} (${bare.join(', ')} — annotated as ${covered.join(', ')})`)
    }
  }
  return { gaps, folded }
}

/**
 * `labels` maps a spell id to its ability name, and is what lets severity 2 count abilities
 * rather than ids. Supplied by the caller, like the card text: this module reads no files.
 * Omitting it is safe and falls back to reporting every un-annotated id on its own.
 */
export function auditDungeon(dungeon, cards, labels = {}) {
  const out = []
  const slug = dungeon.slug
  const byId = mobsByNpc(dungeon.enemies)

  for (const card of cards) {
    const enemy = byId.get(card.npcId)

    if (!enemy) {
      // A written card losing its mob is writing lost; a stub losing its mob is only clutter.
      // The design lists the situation at both severities, and `written` is what separates them.
      out.push(
        card.written
          ? {
              severity: 1,
              dungeon: slug,
              subject: `npcId ${card.npcId}`,
              what: 'is claimed by a written card, but no mob in the dungeon carries it',
              action: 'the card never renders: move its writing or delete the file',
              file: card.file,
            }
          : {
              severity: 5,
              dungeon: slug,
              subject: `npcId ${card.npcId}`,
              what: 'is claimed by an unwritten card, and no mob in the dungeon carries it',
              action: 'delete the file, and its sibling in every other language',
              file: card.file,
            },
      )
      continue
    }

    const known = new Set(enemy.spells.map((s) => s.id))
    for (const spell of card.spells) {
      if (known.has(spell.id) || !isAnnotated(spell)) continue
      out.push({
        severity: 1,
        dungeon: slug,
        subject: `${enemy.id} ${enemy.name}`,
        what: `annotates spell ${spell.id}, which the mob no longer has`,
        detail: spell.note ? `note: ${spell.note}` : `tag: ${spell.tag}`,
        action: 'the note no longer renders: move it to the right spell or drop it',
        file: card.file,
      })
    }
  }

  // Severity 2 is one question about a mob, not one per file. A translation carries text alone:
  // a spell the base card gives a `tag:` and no `note:` is deliberately missing from the
  // `.fr.md`, which is the repository's i18n rule -- so judging each file on its own reports
  // the translation for obeying it. `mergeSpells` in src/lib/content.ts merges the two by id
  // before the app reads either, which makes the union of every locale the set the site shows.
  for (const [npcId, group] of groupByNpcId(cards)) {
    const enemy = byId.get(npcId)
    if (!enemy || !group.some((c) => c.written)) continue

    const annotated = annotatedSpellIds(group)
    const { gaps, folded } = unannotatedAbilities(enemy.spells, annotated, labels)
    if (!gaps.length) continue

    // The base-language card is where the annotation belongs; a mob written only in translation
    // has no such file, and naming the card that does exist beats naming none.
    const target = group.find((c) => c.locale === BASE_LANG) ?? group[0]
    out.push({
      severity: 2,
      dungeon: slug,
      subject: `${enemy.id} ${enemy.name}`,
      what: `is written but leaves ${gaps.length} ${gaps.length === 1 ? 'ability' : 'abilities'} un-annotated`,
      detail: gaps.map(describeGap).join(', '),
      action: 'they render with their Wowhead description alone',
      folded: folded.length ? `already annotated under another id: ${folded.join('; ')}` : undefined,
      file: target.file,
    })
  }

  const covered = new Set(cards.map((c) => c.npcId))
  for (const enemy of byId.values()) {
    if (covered.has(enemy.id)) continue
    out.push({
      severity: 4,
      dungeon: slug,
      subject: `${enemy.id} ${enemy.name}`,
      what: 'has no card in any language',
      action: 'run npm run scaffold, then write it',
    })
  }

  return out
}
