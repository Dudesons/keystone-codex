// ABOUTME: A dungeon's page: the map, or a route's briefing in its place, beside or under the codex panel or the route panel.
// ABOUTME: Holds the selection and hover state that ties them together, and which of them is in front.

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import DungeonHeader from '../components/DungeonHeader'
import KeyLevelField from '../components/KeyLevelField'
import ViewSwitch from '../components/ViewSwitch'
import UnknownDungeon from '../components/UnknownDungeon'
import DungeonMap, { type MapFocus, type PullMark, type PullShape } from '../components/map/DungeonMap'
import RelayNotice from '../components/map/RelayNotice'
import CodexPanel, { type PullRef } from '../components/codex/CodexPanel'
import RoutePanel from '../components/route/RoutePanel'
import RouteBriefing from '../components/route/RouteBriefing'
import MobPanel from '../components/route/MobPanel'
import ObjectToolbar, { type Tool } from '../components/route/ObjectToolbar'
import ObjectEditor from '../components/route/ObjectEditor'
import { DEFAULT_COLOUR, DEFAULT_SIZE } from '../components/route/BrushControls'
import { DEFAULT_MARKER } from '../components/route/MarkerPalette'
import { loadDungeon } from '../lib/codex'
import { cloneKey, dungeonName, getLookup, getNpcLabel, isDungeon } from '../lib/data'
import { inFront, switchViews, useDocked, type PageMode, type RouteView, type View } from '../lib/docking'
import { keyLevel } from '../lib/health'
import { KeyLevelProvider, useWeeklyAffix } from '../lib/keyLevel'
import type { RaidMarker } from '../lib/mdt/markers'
import { MDT_ARROW_DEFAULTS, MDT_STROKE_DEFAULTS } from '../lib/mdt/objects'
import { toCssColor } from '../lib/mdt/route'
import { useRouteDoc } from '../lib/mdt/useRouteDoc'
import { PULL_OUTLINE_PADDING, convexHull, expandPolygon, toPixels, type Point } from '../lib/geometry'
import { useI18n } from '../lib/i18n/context'
import { usePageTitle } from '../lib/usePageTitle'
import { parseFocus } from '../lib/tips'
import { currentOf, pullAfterMerge } from '../lib/pullSelection'
import type { CloneRef } from '../lib/types'
import { usePullSelection } from './usePullSelection'

/**
 * A side panel folded into a drawer over the map: on its own side, at its docked width, and across
 * the whole map under 640 px, where it is a tab. No `transform`, and nothing else that would make
 * it the containing block of a fixed descendant: `ArrivalDialog`, inside the route panel, is
 * positioned on the viewport and must stay so. `z-10` lifts it over the map, whose own overlays'
 * z-indexes count only inside it. It also makes the drawer a stacking context, so the dialog's `z-50` counts
 * only inside it while the route panel is a drawer: an overlay added between `z-10` and `z-50`
 * would cover the invitation on a narrow screen.
 */
const DRAWER = {
  left: 'absolute inset-y-0 left-0 z-10 w-full sm:w-[360px]',
  right: 'absolute inset-y-0 right-0 z-10 w-full sm:w-[400px]',
}

export default function DungeonPage({ mode, view = 'map' }: { mode: PageMode; view?: RouteView }) {
  const { slug = '', npcId } = useParams()
  const { locale } = useI18n()

  if (!isDungeon(slug)) return <UnknownDungeon />
  use(loadDungeon(slug, locale))

  // The key forces a full remount when the dungeon changes: the route document and the
  // selections start from scratch, with no state left over from one dungeon to the next.
  return <DungeonView key={slug} slug={slug} npcId={npcId} mode={mode} view={view} />
}

function DungeonView({
  slug,
  npcId,
  mode,
  view,
}: {
  slug: string
  npcId?: string
  mode: PageMode
  /** What the route page draws between its panels. The codex page has the map alone. */
  view: RouteView
}) {
  const navigate = useNavigate()
  const { t, locale } = useI18n()
  const lookup = getLookup(slug)!

  // The room a join link carries. `?room=` stays in the URL after arrival, so a reload offers
  // the invitation again rather than reconnecting silently — but leaving the session it led to
  // must not offer it right back to the person who just escaped it. `declined` holds the
  // specific code just left, not a flag: a flag would keep suppressing every *other* room a
  // later link might carry, for as long as the tab stayed mounted. Component state, so a
  // reload (a fresh `declined`) still offers the room again.
  const [searchParams] = useSearchParams()
  const [declined, setDeclined] = useState<string | null>(null)
  const room = searchParams.get('room')
  const pendingRoom = room && room !== declined ? room : null

  // The route a share link carries, held the same way `room` is and for the same reason: a
  // reader who declined must not be offered it again by the next render, while a reload should
  // offer it. A room outranks it: two cards at once is a choice nobody asked for.
  const [declinedRoute, setDeclinedRoute] = useState<string | null>(null)
  const routeParam = searchParams.get('route')
  const pendingRoute = routeParam && routeParam !== declinedRoute && !pendingRoom ? routeParam : null

  // `mode` is which address you're on, not state — an invitation must still reach the route
  // panel no matter which tab it arrived on, so a codex address carrying `?room=` redirects to
  // the route one, keeping the room in the query. A join link pasted into a tab already on this
  // dungeon only changes the hash, which does not remount `DungeonPage` — reacting to
  // `pendingRoom` here is what makes the invitation appear without a reload. It only ever pushes
  // you onto the route address: once there, choosing another tab is not undone by this effect.
  useEffect(() => {
    if (mode === 'route') return
    if (pendingRoom) {
      navigate(`/d/${slug}/route?room=${pendingRoom}`, { replace: true })
      return
    }
    // A route link reaches the route panel for the same reason an invitation does: that is
    // where a route is looked at, whichever tab the address happened to name.
    if (pendingRoute) {
      navigate(`/d/${slug}/route?route=${encodeURIComponent(pendingRoute)}`, { replace: true })
    }
  }, [pendingRoom, pendingRoute, mode, navigate, slug])

  /**
   * Called by the panel once an import has actually succeeded.
   *
   * The parameter is removed rather than left in place, which is the one thing here that differs
   * from `?room=`. A room stays in the URL so a reload offers it again, and rejoining is
   * harmless. A route is not: outside a session, accepting the same import again would add a
   * second copy of it to the list, and in a session it would replace the shared route.
   *
   * The view is kept: a briefing link leads to the briefing of the route it carried. On a screen
   * too narrow to dock the route panel, where the offer was read, the briefing comes to the front.
   */
  const routeLoaded = useCallback(() => {
    if (view === 'briefing') {
      navigate(`/d/${slug}/route/briefing`, { replace: true })
      setChosen('map')
      return
    }
    navigate(`/d/${slug}/route`, { replace: true })
  }, [navigate, slug, view])

  const declineRoute = useCallback(() => setDeclinedRoute(routeParam), [routeParam])

  /**
   * Turning the invitation down, which is the same act as leaving the session it would have
   * opened: both mean this tab is not to be offered that room again. A reload still offers it,
   * because `declined` is component state and `?room=` stays in the address.
   */
  const declineRoom = useCallback(() => setDeclined(room), [room])

  const [selectedPack, setSelectedPack] = useState<number | null>(null)
  const [hoveredNpc, setHoveredNpc] = useState<number | null>(null)
  const [focusNpc, setFocusNpc] = useState<number | null>(null)
  const [hoveredPull, setHoveredPull] = useState<number | null>(null)

  /** The mob the route tab's left column shows, by its MDT index. Kept when the cursor leaves the
      map, so the entry stays readable. */
  const [panelIdx, setPanelIdx] = useState<number | null>(null)
  /** Set by a right-click: the column stops following the hover until it is released. */
  const [frozenIdx, setFrozenIdx] = useState<number | null>(null)
  /** The mob under the cursor right now, null once it leaves — not the same thing as the one
      the column shows. Needed only to tell whether the map tooltip would repeat the column: see
      `suppressCloneTooltip` below. */
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)

  /** The active drawing tool, or null when the map is just a map. */
  const [tool, setTool] = useState<Tool | null>(null)
  /**
   * The brush the next stroke takes. Local on purpose, and deliberately not in the document: it
   * is a preference about what this person draws next, not part of the route, so two people in a
   * session each keep their own rather than fighting over one.
   */
  const [colour, setColour] = useState(DEFAULT_COLOUR)
  const [size, setSize] = useState(DEFAULT_SIZE)
  /**
   * The marker the next tap sets, or `null` for *None*. Local, as the brush is, and for the same
   * reason: a preference about the next tap, not part of the route.
   */
  const [chosenMarker, setChosenMarker] = useState<RaidMarker | null>(DEFAULT_MARKER)
  /** The object being edited, by its id. Selecting one writes nothing to the route. */
  const [selectedObject, setSelectedObject] = useState<string | null>(null)
  /** The gesture in flight, in map pixels. Empty between gestures. */
  const [progress, setProgress] = useState<Point[]>([])

  const {
    route,
    actions,
    routeList,
    listActions,
    collab,
    joinRoom,
    leaveRoom,
    resumeRoom,
    setIdentity,
    setCursor,
    setDrawing,
    canUndo,
    canRedo,
  } = useRouteDoc(slug, lookup.dungeon.mdtIndex)

  const [selection, setSelection] = usePullSelection(route.pulls)
  /** The pull a mob clicked on the map goes to. */
  const currentPull = currentOf(selection)

  /** Joining or leaving a session can put another route on screen, where the other pulls selected
      would be whichever ones sit at the same places. The one kept is the one on screen. */
  const keepCurrentPull = useCallback(() => setSelection([currentPull]), [currentPull, setSelection])

  // `undefined` outside a session, the same guard `onCursorMove` uses below: a solo session
  // must publish nothing.
  const publishDrawing = collab.status === 'off' ? undefined : setDrawing

  // A stand-in for `publishDrawing` that the tool-change effect below can read without
  // depending on it. `publishDrawing` flips between `undefined` and `setDrawing` whenever a
  // session opens, pauses or closes — an identity change that effect must not react to, since
  // nothing about a session status flip is a reason to clear the current selection. Updated
  // every render, so the effect always reaches the latest value despite reading through a ref.
  const publishDrawingRef = useRef(publishDrawing)
  publishDrawingRef.current = publishDrawing

  const editing = route.objects.find((o) => o.id === selectedObject) ?? null

  // `sublevel: 1` is hardcoded: every committed dungeon's objects are on sublevel 1, and
  // nothing in the app reads `sublevel` yet.
  const placeNote = (at: Point) => {
    setSelectedObject(actions.addObject({ kind: 'note', at, sublevel: 1, text: '' }))
    // The editor replaces the mob card in the left column, which a narrow screen may have folded
    // away. `handleObjectClick` does not do this: that press can begin a drag of the note, and
    // covering the map mid-drag would break it.
    setChosen('tools')
  }

  /**
   * What clicking an object does — the whole difference between the two tools that can hit one.
   *
   * Erase reuses Select's hit targets rather than growing its own: the wide invisible band over a
   * stroke and a note's pin already exist, and the tool only changes what the click means. That
   * is also why neither tool mounts a `DrawSurface` — a full-map surface would sit over both.
   */
  const handleObjectClick = useCallback(
    (id: string) => {
      if (tool !== 'erase') {
        setSelectedObject(id)
        return
      }
      actions.removeObject(id)
      // The editor is showing whatever was selected; erasing that very object must not leave it
      // pointed at something the route no longer shows.
      setSelectedObject((current) => (current === id ? null : current))
    },
    [tool, actions],
  )

  /**
   * The gesture the active tool wants. One surface serves every tool: a note's click is just the
   * degenerate case of a drag that never moved.
   */
  const drawing = useMemo(() => {
    if (tool === 'note') {
      return { mode: 'point' as const, onCommit: (points: Point[]) => placeNote(points[0]) }
    }
    if (tool === 'arrow' || tool === 'line') {
      const isArrow = tool === 'arrow'
      return {
        mode: 'line' as const,
        onProgress: (points: Point[]) => {
          setProgress(points)
          publishDrawing?.(points)
        },
        onCommit: (points: Point[]) => {
          // A press that never moved has no direction and no length: nothing to draw.
          if (points.length < 2) return
          actions.addObject({
            kind: 'stroke',
            points,
            sublevel: 1,
            color: colour,
            isArrow,
            // MDT's own defaults still decide `smooth` and `layer`: an arrow it wrote carries no
            // `smooth` key at all, and its line is smoothed as its pencil stroke is
            // (`Modules/Toolbar.lua:451-459`). The width is the one the brush is for.
            ...(isArrow ? MDT_ARROW_DEFAULTS : MDT_STROKE_DEFAULTS),
            size,
          })
        },
      }
    }
    if (tool === 'freehand') {
      return {
        mode: 'freehand' as const,
        onProgress: (points: Point[]) => {
          setProgress(points)
          publishDrawing?.(points)
        },
        onCommit: (points: Point[]) => {
          // Under two points there is no line, only a click that missed.
          if (points.length < 2) return
          actions.addObject({
            kind: 'stroke',
            points,
            sublevel: 1,
            color: colour,
            isArrow: false,
            ...MDT_STROKE_DEFAULTS,
            size,
          })
        },
      }
    }
    return undefined
  }, [tool, actions, publishDrawing, colour, size])

  // Leaving Route mode drops the active tool too, not merely the panel that shows it: `mode`
  // is a URL param, not a remount, so `tool` would otherwise survive the switch and keep
  // handing `drawing` to the map — landing a full-surface hit target over the codex tab's
  // blips, with nothing in that tab wired to give it a gesture. The briefing drops it for another
  // reason: with the tool goes the object it selected, which Delete would otherwise remove from a
  // map nobody is looking at.
  useEffect(() => {
    if (mode !== 'route' || view === 'briefing') setTool(null)
  }, [mode, view])

  // The map takes the reader's cursor off the peers' maps when the pointer leaves it, and hears of
  // no pointer once it is no longer drawn: an address that changes under a pointer resting on the
  // map, as Back and Forward change it, would leave the arrow where the reader no longer is.
  useEffect(() => {
    if (view === 'briefing') setCursor(null)
  }, [view, setCursor])

  // Escape drops the active tool and the current selection, Delete removes the selected object,
  // and Ctrl/Cmd+Z undoes or redoes the last one. Only listens in Route mode: the codex tab
  // never has a tool, a selection or an object edit to act on.
  useEffect(() => {
    if (mode !== 'route') return
    const onKey = (e: KeyboardEvent) => {
      // A key pressed in a text field is text, not a command. Without this, Delete eats the
      // object whose text you are editing and Ctrl+Z fights the field's own undo.
      const target = e.target as HTMLElement | null
      const typing =
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.isContentEditable === true
      if (typing) return

      if (e.key === 'Escape') {
        setTool(null)
        setSelectedObject(null)
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedObject) {
        e.preventDefault()
        actions.removeObject(selectedObject)
        setSelectedObject(null)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) actions.redo()
        else actions.undo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mode, selectedObject, actions])

  // A tool change starts with no preview, for this session and for every peer, and with no
  // selection either — both are state about the thing a *previous* tool was in the middle of.
  // Without clearing the selection here, switching away from Select leaves `selectedObject` set
  // with nothing on screen still showing it (the halo is gated on `tool === 'select'`), and
  // `Delete` would go on removing an object nothing looked selected. Placing a note selects it
  // for editing without changing `tool`, so that flow does not run through here and is untouched.
  //
  // Most gestures already publish their own clear on release or cancel, but dropping the tool
  // mid-drag (Escape, or leaving Route mode) unmounts `DrawSurface` without either firing —
  // locally that just leaves a stale, now-orphaned gesture to flash as the next tool's preview,
  // but over the wire it is worse: with nothing else left to publish the clear, the last
  // non-empty stroke stays on awareness indefinitely, and every teammate keeps rendering the
  // abandoned half-stroke until this session starts a whole new gesture.
  //
  // Keyed on `tool` alone, not `[tool, publishDrawing]`: `publishDrawing` changes identity on
  // every session status flip (see its own definition above), and a session opening or closing
  // mid-edit is not a tool change — it must not wipe a selection nobody asked to drop. Reading
  // it through `publishDrawingRef` is what lets this effect skip that dependency while still
  // reaching whichever `publishDrawing` is current at the moment the tool actually changes.
  useEffect(() => {
    setProgress([])
    publishDrawingRef.current?.([])
    setSelectedObject(null)
  }, [tool])

  const handleJoinRoom = useCallback(
    (code: string, as: 'host' | 'guest') => {
      keepCurrentPull()
      joinRoom(code, as)
    },
    [joinRoom, keepCurrentPull],
  )

  // A session that just ended must not offer its room right back — whether left from the
  // panel or from the relay notice, both go through here.
  const handleLeaveRoom = useCallback(() => {
    keepCurrentPull()
    setDeclined(room)
    leaveRoom()
  }, [leaveRoom, room, keepCurrentPull])

  const selectedMob = npcId ? Number(npcId) : null
  // The title names the dungeon and the view in the reader's language; a mob's card names the mob first.
  const titledMob = selectedMob == null ? undefined : lookup.dungeon.enemies.find((enemy) => enemy.id === selectedMob)
  usePageTitle({
    focus: titledMob && getNpcLabel(titledMob, locale).name,
    page: [
      dungeonName(slug, locale),
      mode === 'codex' ? t('tab.codex') : view === 'briefing' ? t('view.briefing') : t('tab.route'),
    ],
  })
  const hasRoute = route.pulls.some((p) => p.clones.length > 0)
  /** The level every health on the page is shown at: the route's, or +10 until one is picked. */
  const level = keyLevel(route.difficulty)
  const [affix, setAffix] = useWeeklyAffix()

  // A briefing chip links to `…/codex/mob/<npc>#spell-<id>`. Reading the fragment here rather
  // than in the panel keeps the panel router-free, the same split as `selectedMob` above.
  const { hash, key } = useLocation()
  const focusSpell = Number(/^#spell-(\d+)$/.exec(hash)?.[1]) || null

  /**
   * Where a jump wants the map, resolved from `?focus=`.
   *
   * A pull is resolved through its hull, which `data.ts` already computed in map pixels; a mob
   * through its own clones, which are still in MDT coordinates. Resolving to nothing — an unknown
   * pull, or `mob` with no mob in the path — yields null and the map stays fitted, rather than
   * aiming at an empty box.
   *
   * `key` is the token: it changes on every navigation, including one to the identical URL, so
   * clicking the same chip twice moves the map twice.
   */
  const focusParam = searchParams.get('focus')
  const focus = useMemo<MapFocus | null>(() => {
    const target = parseFocus(focusParam)
    if (!target) return null

    const points =
      'mob' in target
        ? selectedMob == null
          ? []
          : lookup.dungeon.enemies
              .filter((e) => e.id === selectedMob)
              .flatMap((e) => e.clones.map((c) => toPixels(c.x, c.y)))
        : target.packs.flatMap((g) => lookup.packs.get(g)?.hull ?? [])

    return points.length ? { points, token: key } : null
  }, [focusParam, selectedMob, lookup, key])

  const docked = useDocked()
  /**
   * Which view the reader brought to the front, on a screen too narrow to dock every panel. The
   * right panel to begin with: on a phone, reading the codex or the route comes before the map.
   */
  const [chosen, setChosen] = useState<View>('panel')
  const front = inFront(chosen, mode, docked, view)

  // The map and the briefing are two addresses of one page, and the link between them sits in the
  // route panel: on a screen too narrow to dock it, following that link has to show what it leads
  // to, not leave the panel over it. Checked before the tab's rule below, which wins when both
  // change at once: leaving the briefing for the Codex tab is an arrival on a tab.
  const [viewSeen, setViewSeen] = useState(view)
  if (view !== viewSeen) {
    setViewSeen(view)
    setChosen('map')
  }

  // A tab is an arrival: `DungeonView` is keyed by the dungeon alone, so the Codex and Route tabs
  // change `mode` without a remount, and the choice made on the other tab would otherwise follow
  // the reader across. Checked before the rules below, so a place or an invitation that arrives
  // with the tab still wins: the last `setChosen` of a render is the one that holds.
  const [modeSeen, setModeSeen] = useState(mode)
  if (mode !== modeSeen) {
    setModeSeen(mode)
    setChosen('panel')
  }

  // A new place asked of the map brings the map to the front: a pull chip in a card jumps it, and
  // on a phone the jump would otherwise happen behind the codex. Compared with the last token seen
  // rather than run in an effect, so arriving with `?focus=` counts as a change too.
  const [focusSeen, setFocusSeen] = useState<string | undefined>(undefined)
  if (focus?.token !== focusSeen) {
    setFocusSeen(focus?.token)
    if (focus) setChosen('map')
  }

  // A new invitation or shared route brings the route panel to the front, since the dialog that
  // offers it lives inside that panel. Adjusted while rendering, not in an effect: `ArrivalDialog`
  // places focus once, when its offer appears, and an effect would let it appear first inside a
  // hidden panel, where `focus()` lands nowhere. On a change of value only: a room stays in the
  // address for the whole session, and must not pin the panel in front. Checked after the focus,
  // so an address carrying both opens on the invitation.
  const offer = pendingRoom ?? pendingRoute
  const [offerSeen, setOfferSeen] = useState<string | null>(null)
  if (offer !== offerSeen) {
    setOfferSeen(offer)
    if (offer) setChosen('panel')
  }

  const pullMarks = useMemo(() => {
    const map = new Map<string, PullMark>()
    if (mode !== 'route') return map
    // Colour only: a marked clone is painted in its pull's colour, and the pull's *number* is
    // drawn once at the outline rather than on every mob it contains.
    for (const pull of route.pulls) {
      for (const ref of pull.clones) {
        map.set(cloneKey(ref.enemyIdx, ref.cloneIdx), { color: toCssColor(pull.color) })
      }
    }
    return map
  }, [mode, route])

  /** Outline around each pull's clones — how MDT reads as an itinerary. */
  const pullShapes = useMemo<PullShape[]>(() => {
    if (mode !== 'route') return []
    return route.pulls.flatMap((pull, index) => {
      const points = pull.clones
        .map((ref) => lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx)))
        .filter((e) => e != null)
        .map((e) => toPixels(e!.clone.x, e!.clone.y))
      if (!points.length) return []

      const hull = expandPolygon(convexHull(points), PULL_OUTLINE_PADDING)
      return [
        {
          // A pull holding a mob is in the document, which gives each of its pulls an id.
          id: pull.id!,
          index,
          color: toCssColor(pull.color),
          hull,
          center: {
            x: points.reduce((s, p) => s + p.x, 0) / points.length,
            y: points.reduce((s, p) => s + p.y, 0) / points.length,
          },
          count: pull.clones.length,
        },
      ]
    })
  }, [mode, route, lookup])

  /** A pull's number dropped on another pull: the merge of the pull's menu, whatever is selected. */
  const mergePullInto = (from: number, into: number) => {
    actions.mergePull(from, into)
    setSelection([pullAfterMerge([from], into)])
  }

  /** Which pull each mob belongs to: this is what ties the codex to the route. */
  const pullByEnemy = useMemo(() => {
    const map = new Map<number, PullRef>()
    route.pulls.forEach((pull, index) => {
      for (const ref of pull.clones) {
        const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
        if (entry && !map.has(entry.enemy.mdtIdx)) {
          map.set(entry.enemy.mdtIdx, { index, color: toCssColor(pull.color) })
        }
      }
    })
    return map
  }, [route, lookup])

  const highlighted = useMemo(() => {
    const set = new Set<string>()

    // Hovering a pull in the list highlights its mobs on the map, and the other way round.
    if (hoveredPull != null && route.pulls[hoveredPull]) {
      for (const ref of route.pulls[hoveredPull].clones) {
        set.add(cloneKey(ref.enemyIdx, ref.cloneIdx))
      }
      return set
    }

    const target = hoveredNpc ?? focusNpc ?? selectedMob
    if (target == null) return set
    for (const enemy of lookup.dungeon.enemies) {
      if (enemy.id !== target) continue
      for (const clone of enemy.clones) set.add(cloneKey(enemy.mdtIdx, clone.mdtIdx))
    }
    return set
  }, [hoveredNpc, focusNpc, selectedMob, hoveredPull, route.pulls, lookup])

  const handleCloneClick = useCallback(
    (ref: CloneRef, additive: boolean) => {
      const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
      if (!entry) return

      if (mode === 'codex') {
        setSelectedPack(entry.clone.g ?? null)
        // The panel scrolls to the clicked unit rather than leaving you to look for it.
        setFocusNpc(entry.enemy.id)
        // Folded into a drawer, the codex has to come to the front, or the click changes a list
        // nobody can see. Docked beside the map, choosing it changes nothing on screen.
        setChosen('panel')
        if (selectedMob != null) navigate(`/d/${slug}/codex`)
        return
      }

      // With the marker tool up, a tap marks the one clone tapped — MDT stores a marker per clone,
      // never per pack — and leaves the pulls alone. Tapping the marker already there takes it
      // off, and *None* takes off whatever is there.
      if (tool === 'marker') {
        const current = route.markers[cloneKey(ref.enemyIdx, ref.cloneIdx)]
        actions.setMarker(ref, chosenMarker === null || current === chosenMarker ? null : chosenMarker)
        return
      }

      const targets: CloneRef[] =
        additive || entry.clone.g == null ? [ref] : (lookup.packs.get(entry.clone.g)?.members ?? [ref])
      actions.toggleClones(currentPull, targets)
    },
    [lookup, mode, currentPull, actions, navigate, slug, selectedMob, tool, chosenMarker, route.markers],
  )

  const handleHoverClone = useCallback(
    (ref: CloneRef | null) => {
      const idx = ref?.enemyIdx ?? null
      setCursorIdx(idx)
      // A null means the cursor left a blip: the column keeps what it had.
      if (idx != null && frozenIdx == null) setPanelIdx(idx)
    },
    [frozenIdx],
  )

  /**
   * A pull's briefing names its mobs; hovering one puts its entry in the column, so the pack
   * can be read without hunting for its blips. `cursorIdx` stays untouched on purpose — it
   * exists only to tell whether the map's tooltip would repeat the column, and a cursor in the
   * right-hand panel is over no blip at all.
   */
  const handleHoverMob = useCallback(
    (enemyIdx: number) => {
      if (frozenIdx == null) setPanelIdx(enemyIdx)
    },
    [frozenIdx],
  )

  const handleCloneContextMenu = useCallback((ref: CloneRef) => {
    setFrozenIdx(ref.enemyIdx)
    setPanelIdx(ref.enemyIdx)
    // The card is frozen in the left column, which a narrow screen may have folded away.
    setChosen('tools')
  }, [])

  const panelEnemy = panelIdx != null ? (lookup.enemyByIdx.get(panelIdx) ?? null) : null

  /** Said over whatever stands between the panels: a relay that stops answering is as silent on a
      route's briefing as on the map, and the briefing follows the session's edits too. */
  const relayNotice =
    collab.status === 'off' ? undefined : (
      <RelayNotice
        // A pause is a decision, not a failure: "the relay is not answering" would be
        // a lie, and the panel already says what happened.
        stalled={collab.status !== 'paused' && !collab.synced}
        onLeave={handleLeaveRoom}
      />
    )

  return (
    <KeyLevelProvider level={level} affix={affix}>
      <div className="flex h-full flex-col">
        <DungeonHeader
          slug={slug}
          lookup={lookup}
          view={mode}
          note={hasRoute ? t('dungeon.route', { name: route.name }) : undefined}
        >
          <KeyLevelField level={level} onLevel={actions.setDifficulty} affix={affix} onAffix={setAffix} />
          {collab.status !== 'off' && (
            <span className="rounded border border-threat-low/40 bg-threat-low/10 px-2 py-1 text-[11px] text-threat-low">
              {collab.room} · {collab.peers.length}
            </span>
          )}
        </DungeonHeader>

        <ViewSwitch
          mode={mode}
          view={view}
          views={switchViews(mode, docked, view)}
          front={front}
          onChoose={setChosen}
        />

        <div className="relative flex min-h-0 flex-1">
          {mode === 'route' && view === 'map' && (
            <aside
              data-testid="mob-panel"
              hidden={!docked.tools && front !== 'tools'}
              className={`thin-scroll space-y-2 overflow-y-auto border-r border-ink-800 bg-ink-900 p-3 ${
                docked.tools ? 'w-[360px] shrink-0' : DRAWER.left
              }`}
            >
              <ObjectToolbar
                tool={tool}
                onTool={setTool}
                colour={colour}
                size={size}
                onColour={setColour}
                onSize={setSize}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={actions.undo}
                onRedo={actions.redo}
                marker={chosenMarker}
                onMarker={setChosenMarker}
                canClearMarkers={Object.keys(route.markers).length > 0}
                onClearMarkers={actions.clearMarkers}
                canClearDrawings={route.objects.length > 0}
                onClearDrawings={() => {
                  actions.clearObjects()
                  // Whatever was selected went with the rest.
                  setSelectedObject(null)
                }}
              />
              {/* Weighing a pack and marking the map are different tasks; 360px shared between
                  them would serve neither. What decides is whether there is an object to edit, not
                  whether a tool is up: with a tool up and nothing selected the editor has only a
                  hint to show, and trading a whole mob card for a sentence takes the codex away
                  from someone whose hand is on the pencil but whose eye is still on the pack. */}
              {editing == null ? (
                <MobPanel
                  slug={slug}
                  dungeon={lookup.dungeon}
                  enemy={panelEnemy}
                  frozen={frozenIdx != null}
                  onUnfreeze={() => setFrozenIdx(null)}
                />
              ) : (
                <ObjectEditor
                  object={editing}
                  onChange={(o) => o.id && actions.updateObject(o.id, o)}
                  onDelete={() => {
                    if (editing?.id) actions.removeObject(editing.id)
                    setSelectedObject(null)
                  }}
                />
              )}
            </aside>
          )}
          {mode === 'route' && view === 'briefing' ? (
            // The briefing scrolls inside itself, and the relay's notice must not scroll away with
            // it: this box takes the briefing's place in the row, stretches it to its own height as
            // the row did, and is what the notice is laid over.
            <div className="relative flex min-w-0 flex-1">
              <RouteBriefing slug={slug} lookup={lookup} route={route} current={currentPull} />
              {relayNotice}
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <DungeonMap
                slug={slug}
                lookup={lookup}
                highlighted={highlighted}
                pullMarks={pullMarks}
                pullShapes={pullShapes}
                objects={mode === 'route' ? route.objects : undefined}
                markers={mode === 'route' ? route.markers : undefined}
                hoveredPull={hoveredPull}
                selectedPack={mode === 'codex' ? selectedPack : null}
                onCloneClick={handleCloneClick}
                // Route mode only: in the codex tab nothing reads `cursorIdx`/`panelIdx`, so
                // wiring this unconditionally would re-render `DungeonView` — and with it an
                // unmemoised `CodexPanel` full of `MobCard`s — on every blip enter and leave for no
                // reader at all.
                onHoverClone={mode === 'route' ? handleHoverClone : undefined}
                onCloneContextMenu={mode === 'route' ? handleCloneContextMenu : undefined}
                // Hidden whenever nothing is frozen (the column already follows the hover), and
                // also while the cursor sits on the very mob just frozen by a right-click — that
                // gesture leaves the map's own `hoverClone` pointed at that mob, and a tooltip
                // would repeat exactly what the column now pins. Compared by enemy, not clone
                // key: hovering a *different clone of the same frozen enemy* hides the tooltip too,
                // on purpose — the column already shows that enemy's numbers, so repeating them in
                // a tooltip would be the same redundancy this suppression exists to prevent.
                suppressCloneTooltip={mode === 'route' && (frozenIdx == null || cursorIdx === frozenIdx)}
                selectedObjectId={tool === 'select' ? selectedObject : null}
                onSelectObject={tool === 'select' || tool === 'erase' ? handleObjectClick : undefined}
                onMoveObject={tool === 'select' ? actions.moveObject : undefined}
                drawing={drawing}
                previewStroke={
                  progress.length > 1
                    ? {
                        kind: 'stroke',
                        points: progress,
                        sublevel: 1,
                        color: colour,
                        isArrow: tool === 'arrow',
                        ...(tool === 'arrow' ? MDT_ARROW_DEFAULTS : MDT_STROKE_DEFAULTS),
                        size,
                      }
                    : null
                }
                onPullClick={(i) => setSelection([i])}
                // With a tool picked, a press on the map is the tool's, as in MDT.
                onMergePull={mode === 'route' && tool === null ? mergePullInto : undefined}
                focus={focus}
                showPackOutlines
                cursors={collab.status === 'off' ? undefined : collab.peers}
                onCursorMove={collab.status === 'off' ? undefined : setCursor}
                notice={relayNotice}
              />
            </div>
          )}

          <aside
            hidden={!docked.panel && front !== 'panel'}
            className={`thin-scroll overflow-y-auto border-l border-ink-800 bg-ink-900 p-3 ${
              docked.panel ? 'w-[400px] shrink-0' : DRAWER.right
            }`}
          >
            {mode === 'codex' ? (
              <CodexPanel
                slug={slug}
                lookup={lookup}
                selectedPack={selectedPack}
                selectedMob={selectedMob}
                focusNpc={focusNpc}
                focusSpell={focusSpell}
                pullByEnemy={pullByEnemy}
                onSelectMob={(id) => {
                  setFocusNpc(id)
                  navigate(id == null ? `/d/${slug}/codex` : `/d/${slug}/codex/mob/${id}`)
                }}
                onHoverMob={setHoveredNpc}
                onClearSelection={() => {
                  setSelectedPack(null)
                  setFocusNpc(null)
                }}
              />
            ) : (
              <RoutePanel
                slug={slug}
                view={view}
                lookup={lookup}
                route={route}
                actions={actions}
                routeList={routeList}
                listActions={listActions}
                selection={selection}
                onSelectionChange={setSelection}
                hoveredPull={hoveredPull}
                onHoverPull={setHoveredPull}
                onFocusMob={(id) => {
                  setFocusNpc(id)
                  navigate(`/d/${slug}/codex/mob/${id}`)
                }}
                onHoverMob={handleHoverMob}
                collab={collab}
                onJoinRoom={handleJoinRoom}
                onLeaveRoom={handleLeaveRoom}
                onResumeRoom={resumeRoom}
                onSetIdentity={setIdentity}
                pendingRoom={pendingRoom}
                onDeclineRoom={declineRoom}
                pendingRoute={pendingRoute}
                onRouteLoaded={routeLoaded}
                onDeclineRoute={declineRoute}
              />
            )}
          </aside>
        </div>
      </div>
    </KeyLevelProvider>
  )
}
