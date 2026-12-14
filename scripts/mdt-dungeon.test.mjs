// ABOUTME: Tests the MDT dungeon parsing against committed, real .lua fixtures and the committed generated files.
// ABOUTME: Real files, not samples: a sample would only hold the cases we already thought of.

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AFFIX_SPELLS, CURRENT_SEASON, PREVIEW_SEASON, SEASONS, WOWHEAD_LOCALES } from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { LuaExpr, parseAssignment, toPlain } from './lua-table.mjs'
import {
  CC_ORDER,
  extractionLine,
  extractTextureFolder,
  intEntries,
  normaliseCharacteristics,
  normaliseClones,
  normalisePois,
  normaliseSpells,
  parseDungeon,
  POI_SPELLS,
  POI_TYPES,
  readLocalNumber,
  readMdtStrings,
  summarise,
  unwrap,
} from './mdt-dungeon.mjs'

/**
 * A real MDT dungeon file, committed verbatim — see __fixtures__/README.md. Testing against
 * the installed addon would tie the suite to whatever WoW happens to be on the machine, and
 * CI has none at all.
 */
const source = fs.readFileSync(
  fileURLToPath(new URL('./__fixtures__/AltarOfFangs.lua', import.meta.url)),
  'utf8',
)

/** Warnings are collected rather than printed: test output has to stay pristine. */
const warnings = []
const dungeon = parseDungeon(source, 'AltarOfFangs', (w) => warnings.push(w))

describe('Dungeon identity', () => {
  it('reads the index MDT routes reference', () => {
    expect(dungeon.mdtIndex).toBe(164)
  })

  it('resolves the name through the locale lookup and slugifies it', () => {
    expect(dungeon.englishName).toBe('Altar of Fangs')
    expect(dungeon.slug).toBe('altar-of-fangs')
  })

  it('keeps the source filename, so every record stays traceable', () => {
    expect(dungeon.file).toBe('AltarOfFangs')
  })

  it('reads the forces the dungeon requires', () => {
    expect(dungeon.totalCount).toBe(817)
  })

  it('pulls the texture folder out of a concatenated path', () => {
    // customTextures = 'Interface\\AddOns\\'..addonName..'\\Midnight\\Textures\\AltarOfFangs'
    expect(dungeon.textureFolder).toBe('AltarOfFangs')
  })

  it('reports a single floor, which is all the map handles', () => {
    expect(dungeon.sublevelCount).toBe(1)
    expect(warnings).toEqual([])
  })
})

describe('Mobs', () => {
  it('extracts every mob', () => {
    expect(dungeon.enemies).toHaveLength(21)
  })

  it('marks the bosses and leaves the others undefined rather than false', () => {
    // `isBoss: undefined` drops out of the JSON entirely; `false` would bloat every record.
    expect(dungeon.enemies.filter((e) => e.isBoss).length).toBe(3)
    expect(dungeon.enemies.every((e) => e.isBoss === true || e.isBoss === undefined)).toBe(true)
  })

  it('carries the fields the codex renders', () => {
    const chieftain = dungeon.enemies.find((e) => e.id === 270306)
    expect(chieftain).toBeDefined()
    expect(chieftain.name).toBe('Ritual Chieftain')
    expect(chieftain.count).toBe(25)
    expect(chieftain.scale).toBeGreaterThan(0)
  })

  it('defaults a missing scale to 1 rather than leaving it undefined', () => {
    expect(dungeon.enemies.every((e) => typeof e.scale === 'number' && e.scale > 0)).toBe(true)
  })

  it('reads ignoreFortified when MDT sets it, and leaves it undefined otherwise', () => {
    // No dungeon file sets it, in the installed release or in ptr-12.2: only MDT's code reads
    // it (`data.ignoreFortified`). So the real fixture is patched in memory, one enemy gaining
    // the field the way MDT's files write their flags.
    expect(dungeon.enemies.every((e) => e.ignoreFortified === undefined)).toBe(true)
    const patchedSource = source.replace('["id"] = 270306,', '["id"] = 270306,\n    ["ignoreFortified"] = true,')
    expect(patchedSource).not.toBe(source)
    const patched = parseDungeon(patchedSource, 'AltarOfFangs', () => {})
    expect(patched.enemies.find((e) => e.id === 270306).ignoreFortified).toBe(true)
    expect(patched.enemies.filter((e) => e.ignoreFortified !== undefined)).toHaveLength(1)
  })
})

describe('Clones', () => {
  const allClones = dungeon.enemies.flatMap((e) => e.clones)

  it('extracts every clone', () => {
    expect(allClones).toHaveLength(157)
  })

  it('preserves the sparse indices routes reference, without renumbering', () => {
    // High Evolutionist has holes at 5, 6 and 7 — deleting clones in MDT leaves gaps, and
    // compacting them would silently break every saved route.
    const evolutionist = dungeon.enemies.find((e) => e.mdtIdx === 3)
    const indices = evolutionist.clones.map((c) => c.mdtIdx)
    expect(indices).toEqual([1, 2, 3, 4, 8, 9, 10, 11, 12, 13, 14, 15])
  })

  it('keeps every clone index ascending', () => {
    for (const enemy of dungeon.enemies) {
      const indices = enemy.clones.map((c) => c.mdtIdx)
      expect([...indices].sort((a, b) => a - b), enemy.name).toEqual(indices)
    }
  })

  it('reads the MDT coordinates, which are negative on the Y axis', () => {
    expect(allClones.every((c) => typeof c.x === 'number' && typeof c.y === 'number')).toBe(true)
    expect(allClones.some((c) => c.y < 0)).toBe(true)
  })

  it('turns a missing pack into an explicit null, not undefined', () => {
    // `g: null` means "pulls on its own"; undefined would be indistinguishable from a bug.
    expect(allClones.every((c) => c.g === null || typeof c.g === 'number')).toBe(true)
    expect(allClones.some((c) => c.g === null)).toBe(true)
  })

  it('omits the patrol field entirely when a clone does not patrol', () => {
    // Altar of Fangs has no patrolling clone — across the whole season pool there is exactly
    // one, in Temple of Sethraliss. The extraction of a patrol is unit-tested below instead.
    expect(allClones.every((c) => c.patrol === undefined)).toBe(true)
  })
})

describe('Spells and crowd control', () => {
  it('marks interruptible spells and omits the flag elsewhere', () => {
    const spells = dungeon.enemies.flatMap((e) => e.spells)
    expect(spells.some((s) => s.interruptible === true)).toBe(true)
    expect(spells.every((s) => s.interruptible === true || s.interruptible === undefined)).toBe(true)
  })

  it('collects dispel types as a list', () => {
    const dispellable = dungeon.enemies.flatMap((e) => e.spells).filter((s) => s.dispel)
    expect(dispellable.length).toBeGreaterThan(0)
    expect(dispellable.every((s) => s.dispel.length > 0)).toBe(true)
  })

  it('keeps spell ids numeric, as the app looks them up', () => {
    expect(dungeon.enemies.flatMap((e) => e.spells).every((s) => Number.isInteger(s.id))).toBe(true)
  })

  it('lists crowd control in the codex display order', () => {
    for (const enemy of dungeon.enemies) {
      const positions = enemy.cc.map((cc) => CC_ORDER.indexOf(cc)).filter((i) => i >= 0)
      expect([...positions].sort((a, b) => a - b), enemy.name).toEqual(positions)
    }
  })
})

describe('summarise', () => {
  it('counts what the extraction prints', () => {
    expect(summarise(dungeon)).toEqual({ clones: 157, packs: 46, bosses: 3, forces: 963 })
  })

  it('reaches the forces the dungeon requires', () => {
    // Below 100% the extraction missed something; MDT pools always leave slack above it.
    expect(summarise(dungeon).forces).toBeGreaterThanOrEqual(dungeon.totalCount)
  })
})

describe('extractionLine', () => {
  it('prints a populated dungeon’s force coverage', () => {
    expect(extractionLine(dungeon, 'current')).toMatch(
      /^Altar of Fangs +idx=164 +mobs= *\d+ clones= 157 packs= 46 boss=3 forces=963\/817 \(118%\)$/,
    )
  })

  it('prints a populated preview dungeon exactly as a current one', () => {
    expect(extractionLine(dungeon, 'preview')).toBe(extractionLine(dungeon, 'current'))
  })
})

describe('Helpers', () => {
  it('readLocalNumber finds a declaration and reports a missing one', () => {
    expect(readLocalNumber('local dungeonIndex = 164\n', 'dungeonIndex')).toBe(164)
    expect(readLocalNumber('local other = 1\n', 'dungeonIndex')).toBeUndefined()
    expect(readLocalNumber('local n = -12\n', 'n')).toBe(-12)
  })

  it('unwrap prefers a literal, then an identifier, then the raw text', () => {
    const localised = new LuaExpr('L["Name"]')
    localised.literal = 'Name'
    expect(unwrap(localised)).toBe('Name')

    const bare = new LuaExpr('addonName')
    bare.identifier = 'addonName'
    expect(unwrap(bare)).toBe('addonName')

    expect(unwrap(new LuaExpr('MDT.field'))).toBe('MDT.field')
    expect(unwrap('plain')).toBe('plain')
  })

  it('intEntries sorts numerically and drops non-integer keys', () => {
    expect(intEntries({ 10: 'b', 2: 'a', color: 'x' })).toEqual([[2, 'a'], [10, 'b']])
    expect(intEntries(undefined)).toEqual([])
  })

  it('normaliseSpells omits an absent flag rather than denying it', () => {
    expect(normaliseSpells({ 42: { interruptible: true, magic: true } })).toEqual([
      { id: 42, interruptible: true, dispel: ['magic'] },
    ])
    expect(normaliseSpells({ 42: {} })).toEqual([{ id: 42, interruptible: undefined, dispel: undefined }])
    expect(normaliseSpells(undefined)).toEqual([])
  })

  it('normaliseSpells drops the affix spells MDT hangs on the mobs that happen to carry them', () => {
    expect(normaliseSpells({ 1221063: {}, 42: {} })).toEqual([
      { id: 42, interruptible: undefined, dispel: undefined },
    ])
  })

  it('leaves no affix spell in the real fixture, which carries eleven of them', () => {
    expect(source).toContain('1221063')
    const carriers = dungeon.enemies.filter((e) => e.spells.some((s) => AFFIX_SPELLS.includes(s.id)))
    expect(carriers).toEqual([])
  })

  it('normaliseCharacteristics warns about a crowd control it does not know', () => {
    const seen = []
    const cc = normaliseCharacteristics({ Stun: true, Levitate: true }, (w) => seen.push(w))
    expect(cc).toEqual(['Stun', 'Levitate'])
    expect(seen[0]).toContain('Levitate')
  })

  it('normaliseClones defaults the sublevel and keeps the index', () => {
    expect(normaliseClones({ 4: { x: 1, y: -2, g: 5 } })).toEqual([
      { mdtIdx: 4, x: 1, y: -2, g: 5, sublevel: 1, patrol: undefined },
    ])
  })

  it('normaliseClones turns a patrol into a point list, dropping MDT extras', () => {
    // The shape MDT writes: an integer-keyed table of points, each with more fields than the
    // map draws. Only x and y survive.
    const [clone] = normaliseClones({
      1: { x: 0, y: 0, g: null, patrol: { 1: { x: 10, y: -20, sublevel: 1 }, 2: { x: 30, y: -40 } } },
    })
    expect(clone.patrol).toEqual([
      { x: 10, y: -20 },
      { x: 30, y: -40 },
    ])
  })

  it('extractTextureFolder gives up cleanly when there is nothing to read', () => {
    expect(extractTextureFolder(undefined)).toBeNull()
    expect(extractTextureFolder({ 1: {} })).toBeNull()
  })
})

describe('Refusing a source it cannot read', () => {
  it('names the file when dungeonIndex is missing', () => {
    expect(() => parseDungeon('-- nothing here', 'Broken')).toThrow(/Broken/)
  })
})

/**
 * Murder Row's `mapPOIs`, verbatim. Altar of Fangs — the file fixture — declares
 * `MDT.mapPOIs[dungeonIndex] = {}`, so the only real POI data in the season lives here.
 */
const POIS_LUA = `MDT.mapPOIs[dungeonIndex] = {
  [1] = {
    [1] = {
      ["type"] = "dungeonEntrance",
      ["x"] = 779.77130254431,
      ["y"] = -509.595640162,
      ["sizeMult"] = 1.5,
    },
    [2] = {
      ["type"] = "genericItem",
      ["x"] = 679.39639902037,
      ["y"] = -424.870189594,
      ["info"] = {
        ["texture"] = 236999,
        ["spellId"] = 1223570,
        ["size"] = 15,
      },
    },
    [3] = {
      ["type"] = "genericItem",
      ["x"] = 505.61695608532,
      ["y"] = -387.2334648551,
      ["info"] = {
        ["texture"] = 1003586,
        ["spellId"] = 1270638,
        ["size"] = 10,
      },
    },
  },
};`

describe('POIs', () => {
  const parsed = toPlain(parseAssignment(POIS_LUA, 'mapPOIs'), { arrays: false })

  it('flattens the sublevel index MDT nests them under', () => {
    const pois = normalisePois(parsed, () => {})
    expect(pois).toHaveLength(3)
    expect(pois.every((p) => p.sublevel === 1)).toBe(true)
  })

  it('keeps the entrance and its size multiplier', () => {
    const [entrance] = normalisePois(parsed, () => {})
    expect(entrance.type).toBe('dungeonEntrance')
    expect(entrance.x).toBeCloseTo(779.7713, 3)
    expect(entrance.y).toBeCloseTo(-509.5956, 3)
    expect(entrance.sizeMult).toBe(1.5)
  })

  it('keeps the spell an item points at', () => {
    const item = normalisePois(parsed, () => {})[1]
    expect(item.type).toBe('genericItem')
    expect(item.info).toEqual({ texture: 236999, spellId: 1223570, size: 15 })
  })

  it('keeps an unknown type and reports it', () => {
    // No season file declares an unfamiliar type, so this table is ours: what is under test
    // is our handling of the unknown, which by definition has no real sample.
    const warned = []
    const pois = normalisePois({ 1: { 1: { type: 'riftPortal', x: 1, y: -2 } } }, (w) => warned.push(w))
    expect(pois).toHaveLength(1)
    expect(pois[0].type).toBe('riftPortal')
    expect(warned.join(' ')).toContain('riftPortal')
  })
})

/** MDT's own locale files, committed verbatim from 6.3.35 — see __fixtures__/README.md. */
const LOCALE_FILES = Object.fromEntries(
  ['enUS', 'frFR'].map((client) => [
    client,
    fs.readFileSync(fileURLToPath(new URL(`./__fixtures__/Locales/${client}.lua`, import.meta.url)), 'utf8'),
  ]),
)
const strings = readMdtStrings(LOCALE_FILES, WOWHEAD_LOCALES)

describe('MDT’s strings', () => {
  it('reads each codex language from the locale file of its client', () => {
    expect(strings.en.get('Berry Bush')).toBe('Berry Bush')
    expect(strings.fr.get('Berry Bush')).toBe('Buisson à baies')
  })

  it('reads a string a language leaves untranslated in English, as MDT shows it in game', () => {
    // MDT 6.3.35's French file translates every string its English one has, so the gap is ours:
    // a French file with no strings at all.
    const french = readMdtStrings({ ...LOCALE_FILES, frFR: '' }, WOWHEAD_LOCALES).fr
    expect(french.get('Berry Bush')).toBe('Berry Bush')
  })

  it('names the locale file it was not given', () => {
    expect(() => readMdtStrings({ enUS: LOCALE_FILES.enUS }, WOWHEAD_LOCALES)).toThrow(/frFR/)
  })
})

describe('The dungeon’s own name', () => {
  const named = parseDungeon(source, 'AltarOfFangs', () => {}, strings)

  it('reads it in every language from the key MDT’s dungeon menu names it by', () => {
    // MDT.dungeonList[dungeonIndex] = L["AltarOfFangs"]
    expect(named.text).toEqual({ en: { name: 'Altar of Fangs' }, fr: { name: 'Autel des crochets' } })
  })

  it('writes it beside englishName, which stays the dungeon’s identity', () => {
    expect(Object.keys(named).slice(0, 5)).toEqual(['slug', 'file', 'mdtIndex', 'englishName', 'text'])
    expect(named.englishName).toBe('Altar of Fangs')
  })

  it('writes no name when it is given no strings to read it from', () => {
    expect(dungeon.text).toBeUndefined()
  })

  it('keeps englishName in every language for a key no locale file holds, and reports it', () => {
    // Thraegar's Stand reached ptr-12.2 after 6.3.35, whose locale files these are.
    const warned = []
    const thraegar = parseDungeon(
      fs.readFileSync(fileURLToPath(new URL('./__fixtures__/ThraegarsStand.lua', import.meta.url)), 'utf8'),
      'ThraegarsStand',
      (w) => warned.push(w),
      strings,
    )
    expect(thraegar.text).toEqual({ en: { name: "Thraegar's Stand" }, fr: { name: "Thraegar's Stand" } })
    expect(warned).toEqual([
      `  ! MDT's locale files have no string for "ThraegarsStand": Thraegar's Stand keeps its English name`,
    ])
  })
})

/**
 * Two of Den of Nalorakk's points and one of Murder Row's, verbatim from MDT 6.3.35, under their
 * own indices: a point numbered and pointing at a spell, an offering that names itself and
 * describes itself, and a snitch whose name leaves a `%d` for its number.
 */
const NAMED_POIS_LUA = `MDT.mapPOIs[dungeonIndex] = {
  [1] = {
    [3] = {
      ["type"] = "genericAssignablePOI",
      ["x"] = 199.9,
      ["y"] = -431,
      ["index"] = 2,
      ["textAnchor"] = "LEFT",
      ["textAnchorTo"] = "RIGHT",
      ["info"] = {
        ["texture"] = 135265,
        ["spellId"] = 1271545,
        ["size"] = 15,
        ["fontSize"] = 6,
        ["textOffsetX"] = 1,
        ["textOffsetY"] = 0,
      },
    },
    [5] = {
      ["type"] = "genericAssignablePOI",
      ["x"] = 205.51918350488,
      ["y"] = -317.40444367503,
      ["textAnchor"] = "TOP",
      ["textAnchorTo"] = "BOTTOM",
      ["info"] = {
        ["name"] = "Barrel of Apples",
        ["description"] = "Acquire 6 Offerings",
        ["atlas"] = "ChatBallon",
        ["size"] = 20,
        ["fontSize"] = 5,
        ["textOffsetX"] = 0,
        ["textOffsetY"] = 3,
      },
    },
    [6] = {
      ["type"] = "genericAssignablePOI",
      ["x"] = 643.15357254173,
      ["y"] = -516.87104180165,
      ["index"] = 1,
      ["textAnchor"] = "RIGHT",
      ["textAnchorTo"] = "LEFT",
      ["info"] = {
        ["name"] = "Snitch %d Interrogated",
        ["texture"] = 2056011,
        ["size"] = 10,
        ["fontSize"] = 5,
        ["textOffsetX"] = -1,
        ["textOffsetY"] = 0,
      },
    },
  },
};`

describe('POIs that name themselves', () => {
  const parsed = toPlain(parseAssignment(NAMED_POIS_LUA, 'mapPOIs'), { arrays: false })
  const warned = []
  const [numberedSpell, offering, snitch] = normalisePois(parsed, (w) => warned.push(w), strings)

  it('knows the type, so it warns about none of them', () => {
    expect(POI_TYPES).toContain('genericAssignablePOI')
    expect(warned).toEqual([])
  })

  it('gives a named point its words in every language, from MDT’s locale files', () => {
    expect(offering.info.text).toEqual({
      en: { name: 'Barrel of Apples', description: 'Acquire 6 Offerings' },
      fr: { name: 'Tonneau de pommes', description: 'Obtenez 6 offrandes' },
    })
  })

  it('keeps what MDT wrote beside its words', () => {
    expect(offering).toMatchObject({
      type: 'genericAssignablePOI',
      textAnchor: 'TOP',
      sublevel: 1,
      info: { name: 'Barrel of Apples', description: 'Acquire 6 Offerings', atlas: 'ChatBallon', size: 20 },
    })
  })

  it('leaves a numbered name’s %d to the app, with the number beside it', () => {
    expect(snitch.index).toBe(1)
    expect(snitch.info.text).toEqual({
      en: { name: 'Snitch %d Interrogated' },
      fr: { name: 'Mouchard %d interrogé' },
    })
  })

  it('gives a point that names a spell no words of its own: the spell has them', () => {
    expect(numberedSpell.index).toBe(2)
    expect(numberedSpell.info.spellId).toBe(1271545)
    expect(numberedSpell.info.text).toBeUndefined()
  })

  it('turns each %s of a description into a line break, as MDT’s tooltip does', () => {
    // No point's description holds a `%s` yet, so this table is ours; the string is MDT's own.
    const [point] = normalisePois(
      { 1: { 1: { type: 'genericAssignablePOI', x: 1, y: -2, info: { description: 'CannonNote' } } } },
      () => {},
      strings,
    )
    expect(point.info.text.en.description).toBe('Heavy Cannon\nUsable by players\nDamages both enemies and allies')
  })

  it('keeps a word MDT has no string for as written, and reports it once', () => {
    // No real point names a missing string, so these are ours: what is under test is the gap.
    const own = []
    const point = { type: 'genericAssignablePOI', x: 1, y: -2, info: { name: 'Unheard Of' } }
    const pois = normalisePois({ 1: { 1: point, 2: point } }, (w) => own.push(w), strings)
    expect(pois.map((p) => p.info.text)).toEqual([
      { en: { name: 'Unheard Of' }, fr: { name: 'Unheard Of' } },
      { en: { name: 'Unheard Of' }, fr: { name: 'Unheard Of' } },
    ])
    expect(own).toHaveLength(1)
    expect(own[0]).toContain('Unheard Of')
  })

  it('writes no words when it is given no strings to read them from', () => {
    expect(normalisePois(parsed, () => {})[1].info.text).toBeUndefined()
  })
})

/**
 * MDT's lines for Iron Docks' unlock condition, verbatim from `ptr-12.2`'s `Locales/enUS.lua` (line
 * 419) and `Locales/frFR.lua` (line 423). The string arrived after 6.3.35, so the committed locale
 * files lack it: it is laid over them here, rather than committing the development branch's files.
 */
const GRIMRAIL = {
  enUS: 'L["Unlocks after defeating Grimrail Enforcers"] = "Unlocks after defeating Grimrail Enforcers"',
  frFR: 'L["Unlocks after defeating Grimrail Enforcers"] = "Se déverrouille après avoir vaincu les Massacreurs du Tristerail"',
}
const previewStrings = readMdtStrings(
  { enUS: `${LOCALE_FILES.enUS}\n${GRIMRAIL.enUS}\n`, frFR: `${LOCALE_FILES.frFR}\n${GRIMRAIL.frFR}\n` },
  WOWHEAD_LOCALES,
)

/** The one point of a `mapPOIs` table, read with `words` as the extraction reads it. */
const onlyPoint = (lua, onWarn, words = previewStrings) =>
  normalisePois(toPlain(parseAssignment(lua, 'mapPOIs'), { arrays: false }), onWarn, words)[0]

/**
 * Iron Docks' and Uldaman's graveyards and The Underrot's shortcut, verbatim from MDT's `ptr-12.2`
 * (`Midnight/IronDocks.lua`, `UldamanLegacyOfTyr.lua` and `TheUnderrot.lua`), under their own indices.
 */
const IRON_DOCKS_GRAVEYARD_LUA = `MDT.mapPOIs[dungeonIndex] = {
  [1] = {
    [2] = {
      ["template"] = "DeathReleasePinTemplate",
      ["type"] = "graveyard",
      ["x"] = 724.44479173964,
      ["y"] = -427.48094307747,
      ["graveyardDescription"] = "Unlocks after defeating Grimrail Enforcers",
    },
  },
};`
const ULDAMAN_GRAVEYARD_LUA = `MDT.mapPOIs[dungeonIndex] = {
  [1] = {
    [1] = {
      ["template"] = "DeathReleasePinTemplate",
      ["type"] = "graveyard",
      ["x"] = 658.24367640427,
      ["y"] = -228.09070486075,
      ["graveyardDescription"] = "",
    },
  },
};`
const UNDERROT_SHORTCUT_LUA = `MDT.mapPOIs[dungeonIndex] = {
  [1] = {
    [1] = {
      ["template"] = "MapLinkPinTemplate",
      ["type"] = "tuSkip",
      ["x"] = 467.89305691257,
      ["y"] = -289.02272233371,
    },
  },
};`

describe('Graveyards and shortcuts, and what unlocks them', () => {
  const warned = []
  const ironDocks = onlyPoint(IRON_DOCKS_GRAVEYARD_LUA, (w) => warned.push(w))
  const uldaman = onlyPoint(ULDAMAN_GRAVEYARD_LUA, (w) => warned.push(w))
  const underrot = onlyPoint(UNDERROT_SHORTCUT_LUA, (w) => warned.push(w))

  it('gives a graveyard the condition MDT unlocks it on, in every language', () => {
    expect(ironDocks.info.text).toEqual({
      en: { description: 'Unlocks after defeating Grimrail Enforcers' },
      fr: { description: 'Se déverrouille après avoir vaincu les Massacreurs du Tristerail' },
    })
  })

  it('keeps the graveyard as MDT wrote it beside its words', () => {
    expect(ironDocks).toMatchObject({
      template: 'DeathReleasePinTemplate',
      type: 'graveyard',
      graveyardDescription: 'Unlocks after defeating Grimrail Enforcers',
      sublevel: 1,
    })
  })

  it('gives a graveyard MDT leaves undescribed no words, as its tooltip shows none', () => {
    expect(uldaman.info).toBeUndefined()
    expect(uldaman.graveyardDescription).toBe('')
  })

  it('gives a shortcut the condition of the note MDT’s code shows for it, without the note’s title line', () => {
    // The note reads "Shortcut%sUnlocks after…": its first line is the title the map's interface
    // word already gives every shortcut.
    expect(underrot.info.text).toEqual({
      en: { description: 'Unlocks after killing Sporecaller Zancha' },
      fr: { description: 'Se déverrouille après avoir tué Zancha le Mande-spores' },
    })
  })

  it('warns of none of them', () => {
    expect(warned).toEqual([])
  })

  it('keeps a whole note that has no title line to leave out', () => {
    // MDT's notes all hold a `%s` today, so this table is ours: what is under test is the gap.
    const untitled = { en: new Map([['underrotSkipNote', 'Unlocks after killing Sporecaller Zancha']]) }
    expect(onlyPoint(UNDERROT_SHORTCUT_LUA, () => {}, untitled).info.text).toEqual({
      en: { description: 'Unlocks after killing Sporecaller Zancha' },
    })
  })
})

/**
 * A dungeon MDT's development branch lists before populating it — Thraegar's Stand on `ptr-12.2`,
 * committed verbatim (see __fixtures__/README.md). A preview season carries dungeons in exactly
 * this state, and the extraction has to write them rather than stop on them.
 */
describe('A dungeon MDT has not populated yet', () => {
  const emptyWarnings = []
  const empty = parseDungeon(
    fs.readFileSync(fileURLToPath(new URL('./__fixtures__/ThraegarsStand.lua', import.meta.url)), 'utf8'),
    'ThraegarsStand',
    (w) => emptyWarnings.push(w),
  )

  it('keeps its identity', () => {
    expect(empty.slug).toBe('thraegars-stand')
    expect(empty.mdtIndex).toBe(170)
    expect(empty.englishName).toBe("Thraegar's Stand")
  })

  it('reads into an empty enemy list and no forces, without a warning', () => {
    expect(empty.enemies).toEqual([])
    expect(empty.totalCount).toBe(0)
    expect(summarise(empty)).toEqual({ clones: 0, packs: 0, bosses: 0, forces: 0 })
    expect(emptyWarnings).toEqual([])
  })

  it('names no texture folder and no map id, which build:maps has to skip', () => {
    expect(empty.textureFolder).toBeNull()
    expect(empty.mapID).toBeUndefined()
    expect(empty.pois).toEqual([])
  })

  it('reads as no mobs yet in a preview, whose development data has a gap to wait out', () => {
    expect(extractionLine(empty, 'preview')).toMatch(/^Thraegar's Stand +idx=170 +no mobs yet$/)
  })

  it('reads as the shortfall it is in the current season, where it means a broken file', () => {
    expect(extractionLine(empty, 'current')).toMatch(/forces=0\/0 \(0%\) {2}<-- not enough forces$/)
  })
})

/**
 * What the parser wrote into src/data/generated/, every season's, read back. A crowd control or a
 * map point the parser does not know is kept with a warning nobody reads once the run is over;
 * these fail instead.
 */
describe('The committed data', () => {
  const committed = readGeneratedDungeons()
  /** The dungeons MDT is read for: an archived season's files are frozen and may predate names. */
  const read = new Set(
    SEASONS.filter((s) => s.id === CURRENT_SEASON || s.id === PREVIEW_SEASON).flatMap((s) => s.dungeons),
  )

  it('names every dungeon MDT is read for in every language', () => {
    const live = committed.filter((d) => read.has(d.file))
    expect(live.length).toBeGreaterThan(0)
    for (const d of live) {
      for (const { lang } of WOWHEAD_LOCALES) expect(d.text?.[lang]?.name, `${d.slug} (${lang})`).toBeTruthy()
    }
  })

  it('shows the name MDT’s menu gives, which can differ from englishName in English too', () => {
    const kings = committed.find((d) => d.slug === 'kings-rest')
    expect(kings.englishName).toBe("King's Rest")
    expect(kings.text?.en?.name).toBe("Kings' Rest")
    expect(kings.text?.fr?.name).toBe('Repos des rois')
  })

  it('lists only crowd control CC_ORDER knows, in its order', () => {
    for (const d of committed) {
      for (const enemy of d.enemies) {
        const positions = enemy.cc.map((cc) => CC_ORDER.indexOf(cc))
        expect(positions, `${d.slug}: ${enemy.name}`).not.toContain(-1)
        expect([...positions].sort((x, y) => x - y), `${d.slug}: ${enemy.name}`).toEqual(positions)
      }
    }
  })

  it('holds only POI types POI_TYPES knows', () => {
    const types = new Set(committed.flatMap((d) => (d.pois ?? []).map((p) => p.type)))
    expect([...types].filter((t) => !POI_TYPES.includes(t))).toEqual([])
  })

  it('gives every point that names itself its words in every language', () => {
    const named = committed.flatMap((d) =>
      (d.pois ?? []).filter((p) => p.info?.name || p.info?.description).map((p) => ({ slug: d.slug, poi: p })),
    )
    expect(named.length).toBeGreaterThan(0) // otherwise this proves nothing
    for (const { slug, poi } of named) {
      for (const { lang } of WOWHEAD_LOCALES) {
        const words = poi.info.text?.[lang]
        if (poi.info.name) expect(words?.name, `${slug}: ${poi.info.name} (${lang})`).toBeTruthy()
        if (poi.info.description) expect(words?.description, `${slug}: ${poi.info.description} (${lang})`).toBeTruthy()
      }
    }
  })

  it('gives every graveyard MDT describes, and every shortcut, its condition in every language', () => {
    const landmarks = committed.flatMap((d) =>
      (d.pois ?? [])
        .filter((p) => (p.type === 'graveyard' && p.graveyardDescription) || p.type === 'tuSkip')
        .map((p) => ({ slug: d.slug, poi: p })),
    )
    expect(landmarks.length).toBeGreaterThan(0) // otherwise this proves nothing
    for (const { slug, poi } of landmarks) {
      for (const { lang } of WOWHEAD_LOCALES) {
        expect(poi.info?.text?.[lang]?.description, `${slug}: ${poi.type} (${lang})`).toBeTruthy()
      }
    }
  })

  it('reads Iron Docks’ graveyard and The Underrot’s shortcut in MDT’s own words', () => {
    const first = (slug, type) => committed.find((d) => d.slug === slug).pois.find((p) => p.type === type)
    expect(first('iron-docks', 'graveyard').info.text).toEqual({
      en: { description: 'Unlocks after defeating Grimrail Enforcers' },
      fr: { description: 'Se déverrouille après avoir vaincu les Massacreurs du Tristerail' },
    })
    expect(first('the-underrot', 'tuSkip').info.text).toEqual({
      en: { description: 'Unlocks after killing Sporecaller Zancha' },
      fr: { description: 'Se déverrouille après avoir tué Zancha le Mande-spores' },
    })
  })

  it('points Iron Docks’ three stars at the spell MDT shows in their tooltip', () => {
    const stars = committed.find((d) => d.slug === 'iron-docks').pois.filter((p) => p.type === 'ironDocksIronStar')
    expect(stars).toHaveLength(3)
    expect(stars.map((p) => p.info?.spellId)).toEqual([
      POI_SPELLS.ironDocksIronStar,
      POI_SPELLS.ironDocksIronStar,
      POI_SPELLS.ironDocksIronStar,
    ])
    expect(POI_SPELLS.ironDocksIronStar).toBe(167299)
  })
})
