// ABOUTME: Turns the text of an MDT dungeon file into the shape the app consumes.
// ABOUTME: Pure functions, so extraction can be tested against a committed fixture without WoW.

/**
 * Turns the text of an MDT dungeon file into the shape the app consumes.
 *
 * Separated from the reading and writing so it can be exercised against a committed fixture:
 * the extraction chain otherwise needs a WoW install, which CI does not have and a
 * contributor may not either. Everything here is a pure function of the source text.
 */

import { LuaExpr, parseAssignment, parseKeyedAssignments, toPlain } from './lua-table.mjs'
import { AFFIX_SPELLS, slugify } from './config.mjs'

/**
 * The crowd control MDT lists in `characteristics`, in the codex display order. Insert-only: a name
 * may be added anywhere, but the names already here keep their relative order, since an archived
 * season's committed data is never re-extracted and the committed-data test checks its order.
 */
export const CC_ORDER = [
  'Stun', 'Incapacitate', 'Silence', 'Fear', 'Root', 'Slow', 'Knock', 'Grip',
  'Disorient', 'Polymorph', 'Sap', 'Banish', 'Imprison', 'Hibernate', 'Scare Beast', 'Repentance',
  'Shackle Undead', 'Control Undead', 'Mind Control', 'Sleep Walk', 'Mind Soothe', 'Taunt',
]

/** Dispel types MDT sets as flags on spells. */
export const DISPEL_FLAGS = ['magic', 'curse', 'disease', 'poison', 'bleed', 'enrage']

/**
 * The POI types the codex knows. Every POI is kept as MDT wrote it; which types the map draws,
 * and how, is `PoiLayer`'s call. An unfamiliar type is kept too, and reported.
 */
export const POI_TYPES = [
  'genericItem', 'dungeonEntrance', 'graveyard', 'tuSkip', 'ironDocksIronStar', 'mapLink', 'genericAssignablePOI',
]

/**
 * The locale file MDT loads first. `Locales/enUS.lua` fills MDT's string table unconditionally, and
 * every other locale file, guarded by the client's locale, then overwrites what it translates.
 */
export const MDT_BASE_LOCALE = 'enUS'

/** One of MDT's `Locales/<client>.lua` files, as a Map from its English key to its string. */
const localeTable = (src) =>
  new Map([...parseKeyedAssignments(src, 'L')].filter(([key, value]) => typeof key === 'string' && typeof value === 'string'))

/**
 * MDT's strings in each codex language, as a Map per `lang`.
 *
 * `files` holds the text of `Locales/<client>.lua` by client locale, and `languages` is
 * `WOWHEAD_LOCALES`, which names each language's client. A language's table is the base one with
 * its own file laid over it, as MDT builds it in game: a string the file leaves out reads in English.
 */
export function readMdtStrings(files, languages) {
  const read = (client) => {
    if (typeof files[client] !== 'string') throw new Error(`MDT's Locales/${client}.lua was not read`)
    return localeTable(files[client])
  }
  const base = read(MDT_BASE_LOCALE)
  return Object.fromEntries(
    languages.map(({ lang, client }) => [
      lang,
      client === MDT_BASE_LOCALE ? base : new Map([...base, ...read(client)]),
    ]),
  )
}

/**
 * The note MDT's tooltip shows for a POI type, where MDT names it only in its own code: a shortcut
 * in The Underrot shows `string.format(L["underrotSkipNote"], "\n")` (`Modules/Pointsofinterest.lua`),
 * and the dungeon file says nothing of it. The note opens on the point's title, "Shortcut", which the
 * map gives every shortcut as an interface word, so only what follows that first line is kept.
 */
export const POI_NOTES = { tuSkip: 'underrotSkipNote' }

/**
 * The keys into MDT's string table a point's words are read from, where MDT's tooltip reads them
 * (`Modules/Pointsofinterest.lua`): a point that names itself holds them in `info`; a graveyard
 * holds what unlocks it in `graveyardDescription`, which MDT shows only when it is not empty; and a
 * type in `POI_NOTES` has its note named in MDT's code.
 */
function wordKeys(type, poi) {
  if (type === 'graveyard') return { description: poi.graveyardDescription || undefined }
  if (POI_NOTES[type]) return { note: POI_NOTES[type] }
  return { name: poi.info?.name, description: poi.info?.description }
}

/** A note's lines after its first, which titles the point; the whole note when it has one line. */
function afterTitle(note) {
  const at = note.indexOf('%s')
  return at === -1 ? note : note.slice(at + '%s'.length)
}

/**
 * The words of a point, in every language of `strings`, read from the keys `wordKeys` gives.
 *
 * MDT's tooltip looks `info.name` and `info.description` up in its string table, keeps a name it
 * finds no string for as written, and turns each `%s` of a description into a line break
 * (`Modules/Pointsofinterest.lua`). A name's `%d` is left alone: the app fills it with the point's
 * `index`, as it numbers a spell's name. A note becomes the point's description, without its title
 * line. `onMissing` hears of every key no table holds.
 */
function poiText({ name, description, note }, strings, onMissing) {
  if (![name, description, note].some((key) => typeof key === 'string')) return undefined
  const words = (table, key) => {
    if (!table.has(key)) onMissing(key)
    return table.get(key) ?? key
  }
  return Object.fromEntries(
    Object.entries(strings).map(([lang, table]) => [
      lang,
      {
        ...(typeof name === 'string' && { name: words(table, name) }),
        ...(typeof description === 'string' && {
          description: words(table, description).replaceAll('%s', '\n'),
        }),
        ...(typeof note === 'string' && {
          description: afterTitle(words(table, note)).replaceAll('%s', '\n'),
        }),
      },
    ]),
  )
}

/**
 * The spell a POI type stands for, where MDT names it only in its own code. An Iron Star's tooltip
 * is drawn by `MDTTooltip:SetSpellByID(167299)` in MDT's `Modules/Pointsofinterest.lua`; the
 * dungeon file says nothing of it. Written as the POI's `info.spellId`, the field a `genericItem`
 * carries, so `collectSpellIds` fetches its label and the map draws it as it draws an item.
 */
export const POI_SPELLS = { ironDocksIronStar: 167299 }

/**
 * Returns a Lua table's integer-keyed entries, sorted numerically.
 *
 * MDT's indices are *sparse*: deleting a mob or a clone leaves a hole
 * (`clones = { [8] = ..., [13] = ... }`). Those indices are exactly what routes reference,
 * so they must be preserved as-is and never renumbered.
 */
export function intEntries(table) {
  if (!table || typeof table !== 'object') return []
  return Object.entries(table)
    .filter(([k]) => /^\d+$/.test(k))
    .map(([k, v]) => [Number(k), v])
    .sort((a, b) => a[0] - b[0])
}

/** Resolves the value of a `local <name> = <number>` at the top of the file. */
export function readLocalNumber(src, name) {
  const m = new RegExp(`local\\s+${name}\\s*=\\s*(-?\\d+)`).exec(src)
  return m ? Number(m[1]) : undefined
}

/** Unfolds `plain(expr)`: LuaExpr values coming from `L["X"]` carry their literal. */
export function unwrap(value) {
  if (value instanceof LuaExpr) return value.literal ?? value.identifier ?? value.raw
  return value
}

export function extractTextureFolder(dungeonMaps) {
  // dungeonMaps[1].customTextures = 'Interface\\AddOns\\'..addonName..'\\Midnight\\Textures\\<Folder>'
  const level = dungeonMaps?.['1'] ?? dungeonMaps?.[1]
  const raw = level?.customTextures
  const source = raw instanceof LuaExpr ? raw.raw : typeof raw === 'string' ? raw : ''
  const segments = source.match(/[\\/]([A-Za-z0-9_]+)'/g)
  if (!segments?.length) return null
  return segments[segments.length - 1].replace(/^[\\/]/, '').replace(/'$/, '')
}

export function normaliseSpells(spells) {
  if (!spells || typeof spells !== 'object') return []
  return Object.entries(spells)
    // The seasonal affix is not a trait of the mob it happens to be recorded on — see
    // AFFIX_SPELLS. Dropped here so no re-extraction can put it back.
    .filter(([id]) => !AFFIX_SPELLS.includes(Number(id)))
    .map(([id, flags]) => {
      const dispel = DISPEL_FLAGS.filter((f) => flags?.[f] === true)
      return {
        id: Number(id),
        // MDT only sets `interruptible` when it is relevant; its absence is not a denial.
        interruptible: flags?.interruptible === true ? true : undefined,
        dispel: dispel.length ? dispel : undefined,
      }
    })
}

export function normaliseCharacteristics(characteristics, onWarn = console.warn) {
  if (!characteristics || typeof characteristics !== 'object') return []
  const known = CC_ORDER.filter((cc) => characteristics[cc] === true)
  const extra = Object.keys(characteristics).filter((k) => characteristics[k] === true && !CC_ORDER.includes(k))
  if (extra.length) onWarn(`  ! unknown characteristics, add them to CC_ORDER: ${extra.join(', ')}`)
  return [...known, ...extra]
}

export function normaliseClones(clones) {
  return intEntries(clones).map(([mdtIdx, clone]) => {
    const patrol = intEntries(clone.patrol).map(([, p]) => ({ x: p.x, y: p.y }))
    return {
      // The index as MDT references it in routes — sparse, so kept exactly as found.
      mdtIdx,
      x: clone.x,
      y: clone.y,
      g: clone.g ?? null,
      sublevel: clone.sublevel ?? 1,
      patrol: patrol.length ? patrol : undefined,
    }
  })
}

/**
 * Flattens `mapPOIs`, which MDT indexes by sublevel and then by POI.
 *
 * The sublevel lives in the outer key rather than in the entry, so it is carried down: a POI
 * that lost it could not be matched against the floor being drawn. Reading the entries as one
 * flat list — the old shape — silently stored the sublevel's whole table as a single POI.
 *
 * Given MDT's `strings` (`readMdtStrings`), a point that names itself gets its words in every
 * language as `info.text`; a word no string table holds is reported once per dungeon. So does a
 * graveyard or a shortcut MDT says what unlocks, as its description.
 */
export function normalisePois(mapPOIs, onWarn = console.warn, strings) {
  const reported = new Set()
  const onMissing = (key) => {
    if (reported.has(key)) return
    reported.add(key)
    onWarn(`  ! MDT's locale files have no string for "${key}": kept as written`)
  }
  return intEntries(mapPOIs).flatMap(([sublevel, list]) =>
    intEntries(list).map(([, poi]) => {
      const type = unwrap(poi.type)
      if (!POI_TYPES.includes(type)) onWarn(`  ! unknown POI type, add it to POI_TYPES: ${type}`)
      const spellId = POI_SPELLS[type]
      const text = strings && poiText(wordKeys(type, poi), strings, onMissing)
      const info = spellId ? { spellId } : text ? { ...poi.info, text } : undefined
      return { ...poi, type, ...(info && { info }), sublevel }
    }),
  )
}

/**
 * A dungeon's name in every language of `strings`, read from the key MDT's own dungeon menu names it
 * by: `MDT.dungeonList[dungeonIndex] = L["DenOfNalorakk"]`. That name can differ from `englishName`
 * in English too — "Kings' Rest" against "King's Rest" — and it is the one the game shows. A key no
 * string table holds is reported, and the dungeon keeps `englishName` in every language.
 */
function dungeonText(key, englishName, strings, onWarn) {
  if (typeof key !== 'string') return undefined
  if (Object.values(strings).some((table) => !table.has(key))) {
    onWarn(`  ! MDT's locale files have no string for "${key}": ${englishName} keeps its English name`)
  }
  return Object.fromEntries(
    Object.entries(strings).map(([lang, table]) => [lang, { name: table.get(key) ?? englishName }]),
  )
}

/**
 * Parses one dungeon out of its `.lua` source.
 *
 * `file` is the MDT filename: it names the dungeon when `mapInfo.englishName` is missing, and
 * is kept in the output so the origin of every record stays traceable. `strings`, MDT's strings
 * from `readMdtStrings`, give the dungeon its name in every language, and the map points that
 * name themselves their words.
 */
export function parseDungeon(src, file, onWarn = console.warn, strings) {
  const dungeonIndex = readLocalNumber(src, 'dungeonIndex')
  if (dungeonIndex === undefined) throw new Error(`${file}: dungeonIndex not found`)

  const mapInfo = toPlain(parseAssignment(src, 'mapInfo'), { arrays: false }) ?? {}
  const dungeonMaps = toPlain(parseAssignment(src, 'dungeonMaps'), { arrays: false }) ?? {}
  const subLevels = toPlain(parseAssignment(src, 'dungeonSubLevels'), { arrays: false }) ?? {}
  const totalCount = toPlain(parseAssignment(src, 'dungeonTotalCount'), { arrays: false }) ?? {}
  const pois = toPlain(parseAssignment(src, 'mapPOIs'), { arrays: false }) ?? {}
  const rawEnemies = toPlain(parseAssignment(src, 'dungeonEnemies'), { arrays: false })

  const englishName = unwrap(mapInfo.englishName) ?? file
  const slug = slugify(englishName)
  const text = strings && dungeonText(unwrap(parseAssignment(src, 'dungeonList')), englishName, strings, onWarn)

  const enemies = intEntries(rawEnemies).map(([mdtIdx, enemy]) => ({
    mdtIdx,
    id: enemy.id,
    name: enemy.name,
    count: enemy.count ?? 0,
    health: enemy.health,
    level: enemy.level,
    scale: enemy.scale ?? 1,
    displayId: enemy.displayId,
    creatureType: enemy.creatureType,
    isBoss: enemy.isBoss === true ? true : undefined,
    ignoreFortified: enemy.ignoreFortified === true ? true : undefined,
    encounterID: enemy.encounterID,
    instanceID: enemy.instanceID,
    stealth: enemy.stealth === true ? true : undefined,
    stealthDetect: enemy.stealthDetect === true ? true : undefined,
    cc: normaliseCharacteristics(enemy.characteristics, onWarn),
    spells: normaliseSpells(enemy.spells),
    clones: normaliseClones(enemy.clones),
  }))

  const sublevelCount = Object.keys(subLevels).length || 1
  if (sublevelCount !== 1) {
    onWarn(`  ! ${englishName} has ${sublevelCount} floors — the map only handles one for now`)
  }

  return {
    slug,
    file,
    mdtIndex: dungeonIndex,
    englishName,
    ...(text && { text }),
    mapID: mapInfo.mapID,
    teleportId: mapInfo.teleportId,
    textureFolder: extractTextureFolder(dungeonMaps),
    totalCount: totalCount.normal ?? 0,
    sublevelCount,
    enemies,
    pois: normalisePois(pois, onWarn, strings),
  }
}

/** Counts worth printing after an extraction, and worth checking against MDT's own totals. */
export function summarise(dungeon) {
  const clones = dungeon.enemies.reduce((n, e) => n + e.clones.length, 0)
  const packs = new Set(
    dungeon.enemies.flatMap((e) => e.clones.map((c) => c.g).filter((g) => g != null)),
  )
  const bosses = dungeon.enemies.filter((e) => e.isBoss).length
  const forces = dungeon.enemies.reduce((n, e) => n + e.count * e.clones.length, 0)
  return { clones, packs: packs.size, bosses, forces }
}

/**
 * The line the extraction prints for one dungeon.
 *
 * The reachable force total must cover the required total, otherwise extraction missed something.
 * A preview dungeon MDT lists before populating it reads `no mobs yet`: its development data has a
 * gap to wait out, not a miss. An empty dungeon of the current season gets no such pass — there it
 * means an MDT format change or a broken file, and it reads as the shortfall it is.
 */
export function extractionLine(dungeon, status) {
  const head = `${dungeon.englishName.padEnd(22)} idx=${String(dungeon.mdtIndex).padEnd(4)} `
  if (dungeon.enemies.length === 0 && status === 'preview') return `${head}no mobs yet`
  const stats = summarise(dungeon)
  const coverage = dungeon.totalCount ? Math.round((stats.forces / dungeon.totalCount) * 100) : 0
  const flag = coverage < 100 ? '  <-- not enough forces' : ''
  return (
    `${head}mobs=${String(dungeon.enemies.length).padStart(3)} clones=${String(stats.clones).padStart(4)} ` +
    `packs=${String(stats.packs).padStart(3)} boss=${stats.bosses} ` +
    `forces=${stats.forces}/${dungeon.totalCount} (${coverage}%)${flag}`
  )
}
