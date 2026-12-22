// ABOUTME: Tests reading a card's facts and auditing cards against the current MDT data.
// ABOUTME: Runs on the real committed cards under content/, and holds `written` to what the codex shows.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { annotatedSpellIds, auditDungeon, cardLocale, readCardFacts } from './card-audit.mjs'
import { parseCardFile } from '../src/lib/cardFile'
import { getMobContent, registerCards } from '../src/lib/content'
import { listedTwice } from '../src/test/listedTwice.ts'
import realDungeon from '../src/data/generated/altar-of-fangs.json'

const CONTENT = fileURLToPath(new URL('../content/', import.meta.url))
const FIXTURES = path.join(CONTENT, '__fixtures__')
const read = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8')
const MODULE_URL = new URL('./card-audit.mjs', import.meta.url).href

describe('cardLocale', () => {
  it('reads the locale suffix a translation carries', () => {
    expect(cardLocale('263109-ulateks-chosen.fr.md')).toBe('fr')
  })

  it('calls a file with no suffix the base language', () => {
    expect(cardLocale('263109-ulateks-chosen.md')).toBe('en')
  })

  it('is not fooled by a dot inside the slug', () => {
    expect(cardLocale('1-mob.name.md')).toBe('en')
  })
})

describe('readCardFacts', () => {
  it('reads the npcId and the annotated spells of a real card', () => {
    const facts = readCardFacts(read('263109-ulateks-chosen.md'), 'x.md')
    expect(facts.npcId).toBeGreaterThan(0)
    expect(facts.spells.every((s) => Number.isInteger(s.id))).toBe(true)
  })

  it('counts a card with a threat, a trap, prose or one annotated spell as written', () => {
    // The codex's own rule, isWritten in src/lib/written.ts: the two answer alike by construction.
    expect(readCardFacts(read('263109-ulateks-chosen.md'), 'x.md').written).toBe(true)
  })

  it('counts a freshly scaffolded card as unwritten', () => {
    const stub = ['---', 'npcId: 1', 'threat:', 'role:', 'trap:', '---', '', '<!-- Free prose -->', ''].join('\n')
    expect(readCardFacts(stub, 'x.md').written).toBe(false)
  })

  it('does not count tag: todo as judgement, which is what the scaffold writes', () => {
    const stub = ['---', 'npcId: 1', 'spells:', '  - id: 5', '    tag: todo', '    note:', '---', ''].join('\n')
    expect(readCardFacts(stub, 'x.md').written).toBe(false)
  })

  it('counts one real tag as judgement even with no note', () => {
    const card = ['---', 'npcId: 1', 'spells:', '  - id: 5', '    tag: kick', '---', ''].join('\n')
    expect(readCardFacts(card, 'x.md').written).toBe(true)
  })

  it('counts a card carrying nothing but a tip as written', () => {
    // 888002 has no threat, no trap, no prose and no annotated spell: only a tip.
    expect(readCardFacts(read('888002-tips-translated.md'), 'x.md').written).toBe(true)
  })

  it('counts a body of headings over help comments as no writing', () => {
    // 888040's body is two headings with nothing under either: no section has been written.
    expect(readCardFacts(read('888040-headings-only.md'), 'x.md').written).toBe(false)
  })

  it('reads the same under plain node, the way npm run mdt:report runs it', () => {
    // Vitest resolves imports that node does not: a relative path with no file extension, or
    // TypeScript node cannot strip. Only a child process proves the report itself agrees.
    const written = (name) =>
      `readCardFacts(fs.readFileSync(${JSON.stringify(path.join(FIXTURES, name))}, 'utf8'), 'x.md').written`
    const child = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import fs from 'node:fs'
         import { readCardFacts } from ${JSON.stringify(MODULE_URL)}
         process.stdout.write(JSON.stringify([${written('888002-tips-translated.md')}, ${written('888040-headings-only.md')}]))`,
      ],
      { encoding: 'utf8' },
    )

    expect(child.stderr).toBe('')
    expect(child.stdout).toBe('[true,false]')
    expect(child.status).toBe(0)
  })

  it('returns null for a file with no npcId rather than throwing', () => {
    expect(readCardFacts('---\nname: "x"\n---\n', 'x.md')).toBeNull()
  })

  it('returns null for unparseable frontmatter rather than throwing', () => {
    // A malformed card must not stop a report about eight dungeons.
    expect(readCardFacts('---\nnpcId: [unclosed\n---\n', 'x.md')).toBeNull()
  })
})

/**
 * `written` grades a card in mdt:report, and `isStub` decides how the codex shows it. Each card
 * of every folder under content/ is read here both ways: by `readCardFacts`, and the way the
 * codexData plugin hands it to the content store. A base-language card is the one the codex
 * shows unmerged, so it is the one the two can be compared on.
 */
describe('readCardFacts against the codex', () => {
  it('calls written exactly the cards the codex does not show as stubs', () => {
    const disagreements = []
    for (const dir of fs.readdirSync(CONTENT, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const names = fs
        .readdirSync(path.join(CONTENT, dir.name))
        .filter((name) => name.endsWith('.md') && cardLocale(name) === 'en')
      if (!names.length) continue
      const files = names.map((name) => {
        const file = `content/${dir.name}/${name}`
        return { file, text: fs.readFileSync(path.join(CONTENT, dir.name, name), 'utf8') }
      })
      const parsed = files.map(({ file, text }) => parseCardFile(file, text))
      registerCards(parsed[0].slug, parsed[0].locale, parsed.map((p) => p.card))

      for (const { file, text } of files) {
        const facts = readCardFacts(text, file)
        if (!facts) continue
        const shown = getMobContent(dir.name, facts.npcId, 'en')
        if (facts.written === !shown.isStub) continue
        disagreements.push(`${file}: mdt:report says ${facts.written ? 'written' : 'unwritten'}, the codex the opposite`)
      }
    }
    expect(disagreements).toEqual([])
  })
})

describe('auditDungeon', () => {
  const enemy = realDungeon.enemies.find((e) => e.spells.length >= 2)
  const cardFor = (extra) => ({
    file: `content/altar-of-fangs/${enemy.id}-mob.md`,
    npcId: enemy.id,
    locale: 'en',
    spells: [],
    written: true,
    ...extra,
  })

  it('reports a note on a spell the mob no longer has, at severity 1', () => {
    const cards = [cardFor({ spells: [{ id: 999999, note: 'kick this', tag: 'kick' }] })]
    const [finding] = auditDungeon(realDungeon, cards)
    expect(finding.severity).toBe(1)
    expect(finding.what).toContain('999999')
    expect(finding.file).toBe(cards[0].file)
  })

  it('knows the spells of every entry MDT lists under the npc id', () => {
    const { dungeon: twice, first, second } = listedTwice(realDungeon)
    const spells = [...first.spells, ...second.spells].map(({ id }) => ({ id, note: 'x', tag: 'kick' }))
    const findings = auditDungeon(twice, [cardFor({ npcId: first.id, spells })])
    expect(findings.filter((f) => f.severity <= 2)).toEqual([])
  })

  it('says nothing about an un-annotated orphan id: there is no writing to lose', () => {
    const cards = [cardFor({ spells: [{ id: 999999, note: null, tag: 'todo' }] })]
    expect(auditDungeon(realDungeon, cards).filter((f) => f.severity === 1)).toEqual([])
  })

  it('reports a written card whose mob left the dungeon, at severity 1', () => {
    const cards = [cardFor({ npcId: 999999, written: true })]
    const [finding] = auditDungeon(realDungeon, cards)
    expect(finding.severity).toBe(1)
    expect(finding.what).toContain('no mob')
  })

  it('demotes the same card to severity 5 when it carries no writing', () => {
    // A stub whose mob left is clutter, not a loss. Severity is what tells the two apart.
    const cards = [cardFor({ npcId: 999999, written: false })]
    const [finding] = auditDungeon(realDungeon, cards)
    expect(finding.severity).toBe(5)
    expect(finding.action).toContain('every other language')
  })

  it('reports a written card that has un-annotated spells, at severity 2', () => {
    const cards = [cardFor({ spells: [{ id: enemy.spells[0].id, note: 'x', tag: 'kick' }] })]
    const findings = auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)
    expect(findings).toHaveLength(1)
    expect(findings[0].detail).toContain(String(enemy.spells[1].id))
  })

  /**
   * WoW gives one ability several spell ids — the cast, the missile, the debuff, the area
   * trigger — all sharing a name, and MDT lists every one it saw the mob cast. Annotating the
   * ability once used to report every other id for it as a gap: on the real 6.2.8 data, 30
   * reported ids across four cards were 8 real gaps and 22 duplicates, and three of the four
   * cards were entirely duplicates.
   */
  it('does not report an id whose ability is already annotated under another id', () => {
    const [first, second] = enemy.spells
    const labels = { [first.id]: 'Ravenous Stomp', [second.id]: 'Ravenous Stomp' }
    const cards = [cardFor({ spells: [{ id: first.id, note: 'x', tag: 'kick' }] })]
    const findings = auditDungeon(realDungeon, cards, labels).filter((f) => f.severity === 2)
    expect(findings.map((f) => f.detail).join(' ')).not.toContain(String(second.id))
  })

  it('still reports an ability no id of which carries a note', () => {
    const [first, second] = enemy.spells
    const labels = { [first.id]: 'Ravenous Stomp', [second.id]: 'Toxic Atrophy' }
    const cards = [cardFor({ spells: [{ id: first.id, note: 'x', tag: 'kick' }] })]
    const [finding] = auditDungeon(realDungeon, cards, labels).filter((f) => f.severity === 2)
    expect(finding.detail).toContain('Toxic Atrophy')
    expect(finding.detail).toContain(String(second.id))
  })

  /**
   * Folding is reported, never silent: two genuinely different abilities can share a name, so a
   * reader has to be able to see what was folded and disagree with it.
   */
  it('names the ids it folded, and what they were folded into', () => {
    const [first, second] = enemy.spells
    const labels = { [first.id]: 'Ravenous Stomp', [second.id]: 'Ravenous Stomp' }
    const cards = [
      cardFor({
        spells: [
          { id: first.id, note: 'x', tag: 'kick' },
          { id: enemy.spells[2].id, note: null, tag: 'todo' },
        ],
      }),
    ]
    const findings = auditDungeon(realDungeon, cards, labels).filter((f) => f.severity === 2)
    expect(findings[0].folded).toContain(String(second.id))
    expect(findings[0].folded).toContain(String(first.id))
  })

  /**
   * Counted in abilities now, so the number matches what the detail line lists. Every one of the
   * mob's spells is labelled here on purpose: an id with no label is its own group by design, so
   * labelling only some of them would leave the count depending on how many spells the fixture
   * mob happens to carry.
   */
  it('counts abilities rather than ids', () => {
    const [first, ...rest] = enemy.spells
    const labels = Object.fromEntries([
      [first.id, 'Ravenous Stomp'],
      ...rest.map((s) => [s.id, 'Toxic Atrophy']),
    ])
    const cards = [cardFor({ spells: [{ id: first.id, note: 'x', tag: 'kick' }] })]
    const [finding] = auditDungeon(realDungeon, cards, labels).filter((f) => f.severity === 2)
    expect(rest.length).toBeGreaterThan(1)
    expect(finding.what).toContain('1 ability')
    expect(finding.detail).toBe(`Toxic Atrophy (${rest.map((s) => s.id).join(', ')})`)
  })

  /** No label table, no grouping: every id stands alone rather than being folded by accident. */
  it('falls back to reporting ids when no labels are supplied', () => {
    const [first, second] = enemy.spells
    const cards = [cardFor({ spells: [{ id: first.id, note: 'x', tag: 'kick' }] })]
    const [finding] = auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)
    expect(finding.detail).toContain(String(second.id))
  })

  /**
   * Abilities are grouped by name, so an unlabelled id needs a key no name can take. Were it keyed
   * by its bare id, a label spelling out those digits would claim it, and the annotation on that
   * label's own spell would hide it as folded.
   */
  it('never folds an unlabelled id into an ability named after that id', () => {
    const [first, second] = enemy.spells
    const labels = { [first.id]: String(second.id) }
    const cards = [cardFor({ spells: [{ id: first.id, note: 'x', tag: 'kick' }] })]
    const findings = auditDungeon(realDungeon, cards, labels).filter((f) => f.severity === 2)
    expect(findings).toHaveLength(1)
    expect(findings[0].detail.split(', ')).toContain(String(second.id))
    expect(findings[0].folded).toBeUndefined()
  })

  it('leaves an unwritten card alone: it is scaffolding, not incomplete writing', () => {
    const cards = [cardFor({ written: false, spells: [] })]
    expect(auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)).toEqual([])
  })

  it('judges severity 2 over every locale at once, not file by file', () => {
    // A `.fr.md` carries text only: a spell the base card gives a `tag:` and no `note:` is
    // deliberately absent from the translation, which is the i18n rule. Judged file by file,
    // the translation gets reported for obeying it.
    const cards = [
      cardFor({
        spells: enemy.spells.map((s, i) => ({ id: s.id, note: i === 0 ? 'x' : null, tag: 'kick' })),
      }),
      cardFor({
        locale: 'fr',
        file: `content/altar-of-fangs/${enemy.id}-mob.fr.md`,
        spells: [{ id: enemy.spells[0].id, note: 'x', tag: null }],
      }),
    ]
    expect(auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)).toEqual([])
  })

  it('reports a spell no locale annotates once, on the base-language card', () => {
    const cards = [
      cardFor({ spells: [{ id: enemy.spells[0].id, note: 'x', tag: null }] }),
      cardFor({
        locale: 'fr',
        file: `content/altar-of-fangs/${enemy.id}-mob.fr.md`,
        spells: [{ id: enemy.spells[0].id, note: 'x', tag: null }],
      }),
    ]
    const findings = auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)
    expect(findings).toHaveLength(1)
    expect(findings[0].file).toBe(`content/altar-of-fangs/${enemy.id}-mob.md`)
    expect(findings[0].detail).toContain(String(enemy.spells[1].id))
  })

  it('falls back to the only card there is when the base language has none', () => {
    const file = `content/altar-of-fangs/${enemy.id}-mob.fr.md`
    const cards = [cardFor({ locale: 'fr', file, spells: [{ id: enemy.spells[0].id, note: 'x', tag: null }] })]
    const findings = auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)
    expect(findings).toHaveLength(1)
    expect(findings[0].file).toBe(file)
  })

  it('counts the mob as written when only one of its locales carries writing', () => {
    const cards = [
      cardFor({ written: false, spells: [] }),
      cardFor({
        locale: 'fr',
        file: `content/altar-of-fangs/${enemy.id}-mob.fr.md`,
        written: true,
        spells: [{ id: enemy.spells[0].id, note: 'x', tag: null }],
      }),
    ]
    const findings = auditDungeon(realDungeon, cards).filter((f) => f.severity === 2)
    expect(findings).toHaveLength(1)
    expect(findings[0].file).toBe(`content/altar-of-fangs/${enemy.id}-mob.md`)
  })

  it('reports every mob with no card at all, at severity 4', () => {
    const findings = auditDungeon(realDungeon, []).filter((f) => f.severity === 4)
    const mobs = new Set(realDungeon.enemies.map((e) => e.id))
    expect(findings).toHaveLength(mobs.size)
    expect(findings[0].action).toContain('scaffold')
  })

  it('reports a translation whose mob left, so the .fr.md is not forgotten', () => {
    const cards = [
      cardFor({ npcId: 999999 }),
      cardFor({ npcId: 999999, locale: 'fr', file: 'content/altar-of-fangs/999999-mob.fr.md' }),
    ]
    const files = auditDungeon(realDungeon, cards).filter((f) => f.severity === 1).map((f) => f.file)
    expect(files).toContain('content/altar-of-fangs/999999-mob.fr.md')
  })

  it('counts one card per mob, whatever its locale, when looking for missing cards', () => {
    const covered = realDungeon.enemies.map((e) =>
      cardFor({ npcId: e.id, file: `content/altar-of-fangs/${e.id}-mob.md`, spells: [], written: true }),
    )
    expect(auditDungeon(realDungeon, covered).filter((f) => f.severity === 4)).toEqual([])
  })
})

describe('annotatedSpellIds', () => {
  it('collects the ids any card annotates, across dungeons and locales', () => {
    const ids = annotatedSpellIds([
      { file: 'a.md', npcId: 1, locale: 'en', spells: [{ id: 11, note: 'x', tag: null }], written: true },
      { file: 'b.fr.md', npcId: 2, locale: 'fr', spells: [{ id: 22, note: null, tag: 'kick' }], written: true },
      { file: 'c.md', npcId: 3, locale: 'en', spells: [{ id: 33, note: null, tag: 'todo' }], written: false },
    ])
    expect([...ids].sort((a, b) => a - b)).toEqual([11, 22])
  })
})
