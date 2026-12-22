// ABOUTME: Tests the markdown stub builder and the scaffold plan.
// ABOUTME: Pins the invariant that matters: an existing card is never overwritten.

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readCardFacts } from './card-audit.mjs'
import { parseDungeon } from './mdt-dungeon.mjs'
import { listedTwice } from '../src/test/listedTwice.ts'
import {
  buildDungeonStub,
  buildMobStub,
  mobFileName,
  scaffoldPlan,
  spellText,
  yamlString,
} from './content-stub.mjs'

/** The same committed MDT file the extraction tests use — see __fixtures__/README.md. */
const dungeon = parseDungeon(
  fs.readFileSync(fileURLToPath(new URL('./__fixtures__/AltarOfFangs.lua', import.meta.url)), 'utf8'),
  'AltarOfFangs',
  () => {},
)

/** A spell table of the shape fetch-assets writes. Data, not a stand-in for behaviour. */
const spells = {
  1306911: {
    id: 1306911,
    icon: 'ability_criticalstrike',
    text: {
      en: { name: 'Dismember', range: 'Unlimited range', castTime: '3 sec cast' },
      fr: { name: 'Démembrer' },
    },
  },
}

const chieftain = dungeon.enemies.find((e) => e.id === 270306)

describe('mobFileName', () => {
  it('pairs the npcId with a slug, so the file sorts and greps by id', () => {
    expect(mobFileName({ id: 270306, name: 'Ritual Chieftain' })).toBe('270306-ritual-chieftain.md')
  })

  it('drops apostrophes rather than turning them into separators', () => {
    // "Rav'i" must not become "rav-i".
    expect(mobFileName({ id: 1, name: "Rav'i" })).toBe('1-ravi.md')
    expect(mobFileName({ id: 2, name: 'Xal’atath' })).toBe('2-xalatath.md')
  })

  it('collapses everything else into single dashes', () => {
    expect(mobFileName({ id: 3, name: 'A  B — C!' })).toBe('3-a-b-c.md')
  })

  it('falls back to `mob` when a name slugifies to nothing', () => {
    expect(mobFileName({ id: 4, name: '???' })).toBe('4-mob.md')
  })
})

describe('yamlString', () => {
  it('escapes what would break a double-quoted scalar', () => {
    expect(yamlString('King\'s Rest')).toBe('"King\'s Rest"')
    expect(yamlString('say "hi"')).toBe('"say \\"hi\\""')
    expect(yamlString('a\\b')).toBe('"a\\\\b"')
  })
})

describe('spellText', () => {
  it('reads the base language, whatever else the entry carries', () => {
    expect(spellText(spells, 1306911).name).toBe('Dismember')
  })

  it('returns nothing for a spell it does not know', () => {
    expect(spellText(spells, 999)).toBeUndefined()
    expect(spellText({}, 1306911)).toBeUndefined()
  })
})

describe('buildMobStub', () => {
  const stub = buildMobStub(chieftain, spells)

  it('pre-fills what is mechanical', () => {
    expect(stub).toContain(`npcId: ${chieftain.id}`)
    expect(stub).toContain('name: "Ritual Chieftain"   # auto')
    expect(stub).toContain(`count: ${chieftain.count}`)
  })

  it('leaves blank exactly what takes human judgement', () => {
    // The value must be empty: a default would be a judgement nobody made.
    expect(stub).toMatch(/^threat:$/m)
    expect(stub).toMatch(/^role:$/m)
    expect(stub).toMatch(/^rank:$/m)
    expect(stub).toMatch(/^trap:$/m)
  })

  it('offers the shape vocabulary without the rank in it, and prompts for the rank apart', () => {
    // `miniboss` was in the role list until it became a rank. A scaffold still offering it
    // would recreate the confusion the field exists to end.
    expect(stub).toContain('# TO FILL IN: caster | melee | patrol | add')
    expect(stub).toContain('# OPTIONAL — overrides MDT: boss | miniboss')
    expect(stub).not.toContain('patrol | miniboss')
  })

  it('tags every spell `todo`, which does not count as written', () => {
    const tags = stub.match(/^ {4}tag: \w+$/gm) ?? []
    expect(tags.length).toBe(chieftain.spells.length)
    expect(tags.every((t) => t.endsWith('todo'))).toBe(true)
  })

  it('quotes the spell name and its facts as a comment, not as data', () => {
    expect(stub).toContain('    name: "Dismember"   # auto')
    expect(stub).toContain('    # 3 sec cast · Unlimited range')
  })

  it('omits the name line for a spell it cannot resolve', () => {
    const unknown = { ...chieftain, id: 1, spells: [{ id: 999 }], cc: [] }
    const out = buildMobStub(unknown, spells)
    expect(out).toContain('  - id: 999')
    expect(out).not.toContain('name: "Dismember"')
  })

  it('records the dispel type MDT declares', () => {
    const withDispel = { ...chieftain, id: 2, spells: [{ id: 999, dispel: ['magic', 'curse'] }] }
    expect(buildMobStub(withDispel, spells)).toContain('dispel: magic/curse')
  })

  it('marks bosses and says nothing for the others', () => {
    const boss = dungeon.enemies.find((e) => e.isBoss)
    expect(buildMobStub(boss, spells)).toContain('isBoss: true')
    expect(buildMobStub(chieftain, spells)).not.toContain('isBoss')
  })

  it('lists applicable crowd control, and omits the line when there is none', () => {
    const immune = { ...chieftain, cc: [] }
    const controllable = { ...chieftain, cc: ['Stun', 'Fear'] }
    expect(buildMobStub(immune, spells)).not.toContain('Applicable CC')
    expect(buildMobStub(controllable, spells)).toContain('Applicable CC (auto, from MDT): Stun, Fear')
  })

  it('produces frontmatter the content loader can parse', () => {
    expect(stub.startsWith('---\n')).toBe(true)
    expect(stub.match(/^---$/gm)).toHaveLength(2)
  })

  it('advertises tips without turning the field on', () => {
    // Commented out on purpose: an empty `tips:` would parse to null on every scaffolded card.
    expect(stub).toContain('# tips:')
    expect(stub).not.toMatch(/^tips:/m)
  })

  it('counts as a stub, not as a written card', () => {
    // Through the rule the codex and mdt:report share: no prose, no trap, no threat, no tip, no
    // real tag.
    expect(readCardFacts(stub, 'x.md').written).toBe(false)
  })
})

describe('buildDungeonStub', () => {
  it('pre-fills the known M+ timers and flags the unknown ones', () => {
    expect(buildDungeonStub({ slug: 'murder-row', englishName: 'Murder Row' })).toContain('timer: 34')
    const unknown = buildDungeonStub({ slug: 'altar-of-fangs', englishName: 'Altar of Fangs' })
    expect(unknown).toMatch(/^timer:$/m)
    expect(unknown).toContain('TO FILL IN')
  })

  it('lays out the sections a route plan needs', () => {
    const stub = buildDungeonStub(dungeon)
    expect(stub).toContain('## Route plan')
    expect(stub).toContain('## Affixes')
  })

  it('offers the boss-order override, empty', () => {
    // Empty is the right default: mdtIdx is correct for every dungeon but one, and a
    // pre-filled guess would be a claim the scaffold cannot make.
    expect(buildDungeonStub(dungeon)).toMatch(/^bosses:$/m)
  })
})

describe('scaffoldPlan', () => {
  it('writes one card per distinct npcId, not per MDT entry', () => {
    // A mob appearing twice in dungeonEnemies as a variant shares its card.
    const plan = scaffoldPlan(dungeon, spells, [])
    const distinct = new Set(dungeon.enemies.map((e) => e.id)).size
    expect(plan.mobs).toBe(distinct)
    expect(plan.create).toHaveLength(distinct + 1) // + _dungeon.md
  })

  it('lists in one card the spells of every entry MDT has under the npc id', () => {
    const { dungeon: twice, first, second } = listedTwice(dungeon)
    const plan = scaffoldPlan(twice, spells, [])
    const stubs = plan.create.filter((f) => f.name.startsWith(`${first.id}-`))
    expect(stubs.map((f) => f.name)).toEqual([mobFileName(first)])
    expect(readCardFacts(stubs[0].content, stubs[0].name).spells.map((s) => s.id)).toEqual(
      [...first.spells, ...second.spells].map((s) => s.id),
    )
  })

  it('adds the dungeon card alongside the mobs', () => {
    const plan = scaffoldPlan(dungeon, spells, [])
    expect(plan.create.map((f) => f.name)).toContain('_dungeon.md')
  })

  it('NEVER rebuilds a card that already exists', () => {
    // The one thing in this repository that cannot be regenerated is someone's judgement.
    const everyCard = scaffoldPlan(dungeon, spells, []).create.map((f) => f.name)
    const plan = scaffoldPlan(dungeon, spells, everyCard)
    expect(plan.create).toEqual([])
    expect(plan.kept).toBe(plan.mobs + 1)
  })

  it('adds only what is missing when the folder is half filled', () => {
    const plan = scaffoldPlan(dungeon, spells, ['_dungeon.md', mobFileName(chieftain)])
    expect(plan.kept).toBe(2)
    expect(plan.create.map((f) => f.name)).not.toContain('_dungeon.md')
    expect(plan.create.map((f) => f.name)).not.toContain(mobFileName(chieftain))
    expect(plan.create).toHaveLength(plan.mobs - 1)
  })

  it("knows a mob's card by its npc id, so a mob MDT renamed keeps the card it had", () => {
    // Two cards for one npc id would leave the codex showing whichever it reads last.
    const plan = scaffoldPlan(dungeon, spells, [`${chieftain.id}-its-former-name.md`])
    expect(plan.kept).toBe(1)
    expect(plan.create.map((f) => f.name)).not.toContain(mobFileName(chieftain))
  })

  it('does not take a translation, or another mob whose id starts the same, for its card', () => {
    const translation = mobFileName(chieftain).replace('.md', '.fr.md')
    const plan = scaffoldPlan(dungeon, spells, [translation, `${chieftain.id}1-longer-id.md`])
    expect(plan.kept).toBe(0)
    expect(plan.create.map((f) => f.name)).toContain(mobFileName(chieftain))
  })

  it('gives every planned file content', () => {
    for (const file of scaffoldPlan(dungeon, spells, []).create) {
      expect(file.content.length, file.name).toBeGreaterThan(0)
      expect(file.name.endsWith('.md'), file.name).toBe(true)
    }
  })
})

/**
 * `src/lib/content.test.ts` needs an untouched scaffold stub to parse, and the codex is now
 * fully written, so no real one is left. The fixture it uses is committed under
 * `content/__fixtures__/` and generated by this very builder from the real MDT file above.
 *
 * This test is what keeps it honest: if the scaffold template changes and the committed stub
 * is not regenerated, the fixture stops representing what `npm run scaffold` produces and the
 * parsing tests would be validating a shape the repository no longer emits.
 */
describe('The committed content fixture', () => {
  const path = fileURLToPath(new URL('../content/__fixtures__/270306-ritual-chieftain.md', import.meta.url))
  const realSpells = JSON.parse(
    fs.readFileSync(fileURLToPath(new URL('../src/data/generated/spells.json', import.meta.url)), 'utf8'),
  )

  it('is exactly what buildMobStub produces today', () => {
    expect(fs.readFileSync(path, 'utf8')).toBe(buildMobStub(chieftain, realSpells))
  })
})
