// ABOUTME: The reference dictionary of UI strings, and the key types derived from it.
// ABOUTME: Holds no game term: mob and spell names come from the MDT and Wowhead pipeline.

/**
 * The reference dictionary. Every other language is typed against it, so `tsc` fails on any
 * key that is missing or left over — that check replaces a completeness test.
 *
 * Game terms are absent on purpose: mob names come from MDT, spell names and descriptions
 * from Wowhead. Writing a translation of either here would be a bug.
 */

export const en = {
  // Shared across panels
  'common.back': '← Back',
  'common.close': 'Close',
  'common.delete': 'Delete',
  'common.cancel': 'Cancel',
  'common.forces.one': '{n} force',
  'common.forces.other': '{n} forces',
  'common.noForce': 'no forces',
  'common.units.one': '{n} unit',
  'common.units.other': '{n} units',
  'common.health': '{n} HP',
  'common.packs.one': '{n} pack',
  'common.packs.other': '{n} packs',
  'common.minutes': '{n} min',

  // Loading
  'load.loading': 'Loading…',
  'load.failed': 'The codex could not load this page. A new version may have been published, or the connection dropped.',
  'load.reload': 'Reload',

  // A page that threw
  'crash.failed': 'Something broke while showing this page. That is a bug in the codex.',
  'crash.route':
    'A route of yours is saved in this browser as you edit it. A session’s route stays with those still in it: reload, then join them again.',
  'crash.detail': 'If it happens again, pass this on:',

  // Language switcher
  'locale.label': 'Language',
  'locale.en': 'EN',
  'locale.fr': 'FR',

  // Home
  'home.eyebrow': '{expansion} · SEASON {n}',
  'home.title': 'Mythic+ Codex',
  'home.intro':
    'The {n} dungeons of the pool, their packs and their traps. Click a dungeon to open its map and its codex, import an MDT route or build one.',
  'home.bosses.one': '{n} boss',
  'home.bosses.other': '{n} bosses',
  'home.cards': '{written}/{total} cards',
  'home.dataComing': 'Data coming',
  'season.picker': 'Season',
  'season.option': '{expansion} · Season {n}',
  'season.preview': '{expansion} · Season {n} — preview',
  'season.previewNote':
    '{expansion} · Season {n} — preview, not live yet · mobs, positions and routes may change before release',
  'season.archived': '{expansion} · Season {n} — archived',
  'season.banner': '{expansion} · Season {n} — archived · MDT data {version}',
  'season.bannerPreview':
    '{expansion} · Season {n} — preview, not live yet · MDT dev data {version} · routes target MDT’s development version',
  'season.short': '{expansion} S{n}',
  'season.shortPreview': '{expansion} S{n} · preview',

  // Tips index
  'nav.tips': 'Tips',
  'tipsIndex.title': 'Tips',
  'tipsIndex.intro':
    'Everything written about a pull or a mob, dungeon by dungeon. Follow a dungeon to its map, or a chip to the pull it names.',
  'tipsIndex.empty': 'No tips have been written for this season yet.',

  // Credits. Sentences and link labels are separate keys on purpose: a translator gets whole
  // sentences to work with, and no anchor has to be interpolated into one.
  'credits.mdt': 'Mob data, packs, forces and maps come from Mythic Dungeon Tools {version}.',
  'credits.mdtPreview':
    'Mob data, packs, forces and maps come from Mythic Dungeon Tools {version} ({season}) and {previewVersion} ({preview}).',
  'credits.wowhead': 'Spell and creature names, icons and descriptions come via Wowhead.',
  'credits.cards': 'The cards — threats, traps, spell notes and tips — are written by hand, in content/.',
  'credits.blizzard':
    'World of Warcraft material belongs to Blizzard Entertainment. This project is neither affiliated with nor endorsed by Blizzard Entertainment.',
  'credits.blizzardShort': 'World of Warcraft material belongs to Blizzard Entertainment.',
  'credits.link.licence': 'GPL-2.0',
  'credits.link.source': 'Source',
  'credits.link.contribute': 'Contribute',
  'credits.sources': 'SOURCES',

  // Dungeon page
  'dungeon.unknown': 'Unknown dungeon.',
  'dungeon.backHome': 'Back to home',
  'dungeon.noMobs': 'MDT’s development version has no mobs for this dungeon yet.',
  'dungeon.route': 'route “{name}”',
  'dungeon.keyLevel': 'Key level',
  'dungeon.weeklyAffix': 'Weekly affix',
  'affix.fortified': 'Fortified',
  'affix.tyrannical': 'Tyrannical',
  'tab.overview': 'Overview',
  'tab.codex': 'Codex',
  'tab.route': 'Route',
  // The bar that brings a view to the front on a screen too narrow to dock the side panels.
  'view.label': 'Show',
  'view.map': 'Map',
  'view.briefing': 'Briefing',
  'view.tools': 'Mob & tools',

  // Highlights page
  'highlights.mobs': 'MOBS TO KNOW',
  // A shortlisted mob's trap moved onto its row; what is left here belongs to the mobs the
  // shortlist dropped, so the heading says so rather than reading as a list of everything.
  'highlights.traps': 'OTHER TRAPS',
  'highlights.tips': 'MOB TIPS',
  'highlights.bosses': 'BOSSES',
  'highlights.trap': 'Trap',

  // Codex panel
  'codex.pack': 'Pack {n}',
  'codex.inThisPack': '×{n} in this pack',
  'codex.bosses': 'BOSSES',
  'codex.trash': 'TRASH · {n} mobs',

  // Mob card
  'mob.boss': 'BOSS',
  'mob.miniboss': 'MINIBOSS',
  'mob.pull': 'Pull {n}',
  'mob.trap': 'THE TRAP',
  'mob.ccApplicable': 'APPLICABLE CC',
  'mob.ccImmune': 'Immune to every CC listed by MDT.',
  'mob.ccUnknown': 'MDT has no CC data for this dungeon.',
  'mob.damageLevel': 'Damage at +{n}, before armour and defensives',
  'mob.unknownSpell': 'Spell {id}',
  'mob.untranslated': 'Not translated yet',
  'mob.propose': 'Propose a tip or a correction',
  'mob.unwritten': 'Nobody has written this card yet.',
  'mob.writeIt': 'Write it yourself',

  // Tips
  'tip.section': 'TIPS',
  'tip.play': 'Play video',
  'tip.collapse': 'Fold the video away',
  'tip.openOnYouTube': 'Open on YouTube',
  'tip.jump': 'Has tips — jump to them',
  'tip.pack': 'Pack {g}',
  'tip.packs': 'Packs {list}',
  'tip.anywhere': 'Wherever it stands',
  'tip.showOnMap': 'Show on the map',

  // Threat levels — the ring on the map, the badge on the card
  'threat.low': 'Harmless',
  'threat.medium': 'Watch out',
  'threat.high': 'Dangerous',
  'threat.lethal': 'Lethal',

  // Roles — a closed vocabulary of the written entry, like the threat level
  'role.caster': 'Caster',
  'role.melee': 'Melee',
  'role.patrol': 'Patrol',
  'role.add': 'Encounter add',

  // Spell tags
  'tag.kick': 'KICK',
  'tag.frontal': 'FRONTAL',
  'tag.dodge': 'DODGE',
  'tag.dispel': 'DISPEL',
  'tag.tank': 'TANK',
  'tag.soak': 'SOAK',
  'tag.ignore': 'IGNORE',
  'tag.todo': '—',
  'tagFilter.label': 'Put forward',

  // Map HUD and legend
  'map.legend': 'Legend',
  'map.coming': 'Map coming',
  'map.zoomIn': 'Zoom in',
  'map.zoomOut': 'Zoom out',
  'map.fit': 'Fit',
  'map.boss': 'boss',
  'map.miniboss': 'miniboss',
  'map.pack': 'pack {g} ({n})',
  'map.patrol': 'patrol',
  'map.toKick': 'to kick',
  'map.tankBuster': 'tank buster',
  'map.trapDocumented': 'documented trap',
  'map.badgeKick': 'To interrupt',
  'map.badgeFrontal': 'Frontal',
  'map.badgeTank': 'Tank buster',
  'map.badgeDispel': 'Dispel',
  'map.badgeTips': 'Has tips',
  'map.badgeTipsPull': 'Something written about pull {g}',
  'map.item': 'usable item',
  'map.dungeonEntrance': 'Dungeon entrance',
  'map.graveyard': 'Graveyard',
  'map.shortcut': 'Shortcut',
  'map.note': 'note',
  'map.share': 'of the dungeon',
  'map.score': 'efficiency',
  'map.toolNote': 'Note',
  'map.toolArrow': 'Arrow',
  'map.toolLine': 'Line',
  'map.toolFreehand': 'Draw',
  'map.toolSelect': 'Select',
  'map.toolErase': 'Erase',
  'map.toolMarker': 'Raid marker',
  'map.undo': 'Undo',
  'map.redo': 'Redo',
  'map.clearDrawings': 'Delete all drawings',
  'map.colour': 'Colour',
  'map.thickness': 'Thickness',
  'map.colourRed': 'Red',
  'map.colourOrange': 'Orange',
  'map.colourYellow': 'Yellow',
  'map.colourGreen': 'Green',
  'map.colourBlue': 'Blue',
  'map.colourPurple': 'Purple',
  'map.colourPink': 'Pink',
  'map.colourWhite': 'White',
  'map.sizeSmall': 'Thin',
  'map.sizeMedium': 'Medium',
  'map.sizeLarge': 'Thick',
  'map.noteText': 'Note text',
  'map.text': 'Text',
  'map.notePlaceHint': 'Click the map to place a note.',
  'map.markerNone': 'None',
  'map.markersClear': 'Clear all markers',
  'map.markerNote': 'A planning note: nothing marks the mob in game.',
  // Interface words, not pipeline labels: MDT reads these names from the game client's globals
  // (`RAID_TARGET_<n>`), which no MDT locale file or Wowhead label carries. See the raid markers
  // design, decision 7.
  'marker.star': 'Star',
  'marker.circle': 'Circle',
  'marker.diamond': 'Diamond',
  'marker.triangle': 'Triangle',
  'marker.moon': 'Moon',
  'marker.square': 'Square',
  'marker.cross': 'Cross',
  'marker.skull': 'Skull',
  // Interface words too, for the role icons of a text: decision 5 of
  // docs/plans/2026-12-15-text-icon-tags-design.md.
  'textIcon.tank': 'Tank',
  'textIcon.healer': 'Healer',
  'textIcon.dps': 'Damage',
  'legend.pips': 'PIPS',
  'legend.ring': 'RING',
  'legend.kick': 'Spell to interrupt (from MDT)',
  'legend.frontal': 'Frontal cone (declared in the card)',
  'legend.tank': 'Tank buster (declared in the card)',
  'legend.dispel': 'Dispellable spell (from MDT)',
  'legend.tips': 'Something written about this mob, or this pull',
  'legend.ring.lethal': 'Lethal threat',
  'legend.ring.high': 'Dangerous',
  'legend.ring.medium': 'Watch out',
  'legend.ring.low': 'Harmless',
  'legend.ring.boss': 'Boss',
  'legend.ring.unknown': 'Threat not assessed',
  'legend.blip': 'BLIP SIZE',
  'legend.blip.boss': 'Boss',
  'legend.blip.miniboss': 'Miniboss',
  'legend.blip.trash': 'Everything else',

  // Route panel
  'route.namePlaceholder': 'Route name',
  'routes.toggle': 'Routes',
  'routes.locked': 'Leave the session to change route',
  'routes.create': '+ New route',
  'routes.duplicate': 'Duplicate',
  'routes.delete': 'Delete…',
  'routes.deleteQuestion': 'Delete “{name}”?',
  'route.forces': 'Forces',
  'route.copy': 'Copy MDT string',
  'route.copySeveral': 'Copy several…',
  'route.addPull': '+ Pull',
  'route.pulls': 'PULLS · {n}',
  'route.selectSeveral': 'Select several',
  'route.emptyPull': 'empty — click a pack on the map',
  'route.briefing': '▸ Briefing',
  'briefing.toMap': 'Back to the map',
  'briefing.noPulls': 'This route holds no mob yet. Add packs to a pull on the map, and its briefing shows here.',
  'route.hide': '▾ Hide',
  'route.moveUp': 'Move up',
  'route.moveDown': 'Move down',
  'route.pullActions': 'Pull actions',
  'route.insertBefore': 'Insert before',
  'route.insertAfter': 'Insert after',
  'route.mergeUp': 'Merge up',
  'route.mergeDown': 'Merge down',
  'route.merge': 'Merge',
  'route.mergeInto': 'Merge into pull {n}',
  'route.clearPull': 'Clear pull',
  'route.clearPulls': 'Clear pulls',
  'route.hint':
    'Click a pack on the map to add it to the current pull. Ctrl+click targets a single mob. Clicking again removes it. In the list, Ctrl+click and Shift+click select several pulls. On the map, drag a pull’s number onto another pull to merge them; with a finger, hold the number first.',
  'route.import': 'IMPORT',
  'route.importPlaceholder': 'Paste an MDT string here (!~MDT2~… or legacy format)',
  'route.importAction': 'Import',
  'route.clear': 'Clear',
  'route.prio': 'PRIO',
  'route.kickList': 'kick: {spells}',
  'route.frontalList': 'frontal: {spells}',
  'route.copied': 'MDT string copied. Paste it into MDT in game (Import).',
  'route.codeCopied': 'Session code copied.',
  'route.linkCopied': 'Session link copied.',
  'route.copyRouteLink': 'Copy a link to this route',
  'route.copyBriefingLink': 'Copy a link to this briefing',
  'route.routeLinkCopied': 'Link copied.',
  'route.routeLinkLong':
    'Link copied, but it is {n} characters — too long for a Discord message. To share a route this size, open a session instead.',
  'route.offerTitle': 'A shared route',
  'route.routeOffer': 'This link carries a route. Loading it adds it to your routes.',
  'route.routeOfferInSession': 'This link carries a route. Loading it replaces the session’s route, for everyone in it.',
  'route.acceptRoute': 'Load this route',
  'route.declineRoute': 'Not now',
  'route.imported.one': '“{name}” imported: {n} pull.',
  'route.imported.other': '“{name}” imported: {n} pulls.',
  'route.hoverAMob': 'Hover a mob on the map to read its entry. Right-click to keep it here.',
  'route.unpin': 'Stop holding this mob',

  // Collaborative editing
  'collab.heading': 'SHARED SESSION',
  'collab.connecting': 'connecting…',
  'collab.connected.one': '{n} connected',
  'collab.connected.other': '{n} connected',
  'collab.copyCode': 'Copy the code',
  'collab.copyLink': 'Copy the link',
  'collab.leave': 'Leave',
  'collab.keepCopy': 'Keep a copy',
  'collab.copyKept': '“{name}” added to your routes.',
  'collab.editTogether': 'EDIT TOGETHER',
  'collab.openSession': 'Open a session with this route',
  'collab.codePlaceholder': 'CODE',
  'collab.join': 'Join',
  'collab.invitationTitle': 'A shared session',
  'collab.invitation': 'Join room {room} — your own routes stay as they are.',
  'collab.acceptInvitation': 'Join room {room}',
  'collab.declineInvitation': 'Not now',
  'collab.name': 'Your name',
  'collab.namePlaceholder': 'Name',
  'collab.hint':
    'The route syncs live through a relay. Joining leaves your own routes as they are.',
  'collab.relayStalled': 'The relay is not answering. Your local route is safe.',
  'collab.awaitingRoom': 'Fetching the room’s route…',
  'collab.paused': 'paused — nobody was here',
  'collab.resume': 'Return to the room',

  // Search. Holds no mob or spell name: those come from the pipeline, like everywhere else.
  'search.open': 'Search',
  'search.label': 'Search mobs and spells',
  'search.placeholder': 'A mob, a spell, or an id',
  'search.viaSpell': 'casts {spell}',
  'search.empty': 'Nothing matches “{query}”',
  'search.failed': 'Search could not load. A new version may have been published, or the connection dropped.',
  'search.showing': 'Showing {shown} of {total}',
  'search.hint': '↑↓ to move · Enter to open · Esc to close',

  // MDT import errors addressed to the user. The codec's diagnostic errors stay in English
  // in the code and are surfaced as-is: whoever sees one is opening a ticket anyway.
  'mdtError.noValue': 'Invalid MDT preset: no “value” field.',
  'mdtError.notInPool':
    'This dungeon (MDT index {mdtIndex}) is not one this codex covers — the route cannot be imported here.',
  'mdtError.emptyString': 'Empty string.',
  'mdtError.unknownFormat':
    'Unrecognised format. Paste a string exported by MDT (it starts with “!~MDT2~” or “!”).',
  'mdtError.wrongDungeon':
    'This route is for {dungeon}. Open that dungeon to import it — loaded here, its pulls would point at different mobs.',
  'mdtError.batchTooNew': 'This string comes from a newer version of MDT than this codex can read.',
  'mdtError.batchEmpty': 'This string holds no route.',
  'mdtError.batchInSession':
    'This string carries several routes. In a session, an import replaces the shared route with a single route: leave the session to import them into your lists.',
  'routeImport.title.one': 'Import a route',
  'routeImport.title.other': 'Import routes',
  'routeImport.summary.one': 'This string holds {n} route.',
  'routeImport.summary.other': 'This string holds {n} routes. Pick the ones to import.',
  'routeImport.single': 'This route is for {dungeon}.',
  'routeImport.singleMatch': 'You already have it as “{name}”.',
  'routeImport.pulls.one': '{n} pull',
  'routeImport.pulls.other': '{n} pulls',
  'routeImport.replace': 'Replace “{name}”',
  'routeImport.replaceTitle': 'Replaces your route “{name}”. Unticked, the route is imported as a copy.',
  'routeImport.unknownDungeon': 'MDT dungeon {mdtIndex}',
  'routeImport.notCovered': 'This codex does not cover this dungeon.',
  'routeImport.import': 'Import ({n})',
  'routeImport.cancel': 'Cancel',
  'routeImport.added': '“{name}” added.',
  'routeImport.replaced': '“{name}” replaced “{old}”.',
  'routeImport.copy': '“{name}” added as a copy: you already had “{match}”.',
  'routeImport.open': 'Open {dungeon}',
  'routeImport.leftOut': 'Not imported: {parts}.',
  'routeImport.unticked.one': '{n} unticked',
  'routeImport.unticked.other': '{n} unticked',
  'routeImport.uncovered.one': '{n} for a dungeon this codex does not cover',
  'routeImport.uncovered.other': '{n} for dungeons this codex does not cover',
  'routeExport.title': 'Copy several routes',
  'routeExport.summary': 'Tick the routes to put in one MDT string. MDT imports them all at once.',
  'routeExport.group': '{dungeon} ({n}/{total})',
  'routeExport.copy': 'Copy ({n})',
  'routeExport.cancel': 'Cancel',
  'routeExport.none': 'You have no route to share in this season yet: a route needs an enemy in a pull, or a drawing.',
  'routeExport.copied.one': '{n} route copied as an MDT string. Paste it into MDT in game (Import).',
  'routeExport.copied.other': '{n} routes copied as one MDT string. Paste it into MDT in game (Import).',
} as const

export type TranslationKey = keyof typeof en

export type Dictionary = Record<TranslationKey, string>

type BaseOf<K, Suffix extends string> = K extends `${infer B}.${Suffix}` ? B : never

/** Keys that exist in both a `.one` and a `.other` variant, the only ones `plural()` takes. */
export type PluralKey = Extract<BaseOf<TranslationKey, 'one'>, BaseOf<TranslationKey, 'other'>>
