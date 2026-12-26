// ABOUTME: The route side panel: forces, pull list and briefings, MDT import/export of one or several routes, sharing.
// ABOUTME: Owns no route state — every change goes through the actions of useRouteDoc.

import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { DungeonLookup } from '../../lib/data'
import { dungeonName, getNpcLabel } from '../../lib/data'
import type { RouteView } from '../../lib/docking'
import { getMobContent, inlineMarkdown } from '../../lib/content'
import { writtenAtLevel } from '../../lib/damage'
import { pullHealth } from '../../lib/health'
import { frontalList, getIndicators, kickList } from '../../lib/indicators'
import { useKeystone } from '../../lib/keyLevel'
import { encodeMdtString } from '../../lib/mdt/string'
import { MdtUserError } from '../../lib/mdt/errors'
import { decodeRoutes, encodeRoutes, type IncomingRoutes } from '../../lib/mdt/routeBatch'
import { findStoredMatch, shareableRoutes, withStoredUid, type ImportOutcome, type ImportPick } from '../../lib/mdt/routeStore'
import { clickPull, currentOf, openMenuOn, pullAfterDelete, pullAfterMerge } from '../../lib/pullSelection'
import { routeViewPath } from '../../lib/routeAddress'
import { pullMobs } from '../../lib/routeBriefing'
import { seasonOf } from '../../lib/seasons'
import {
  forcesStanding,
  routeStats,
  routeToLua,
  toCssColor,
  type ForcesStanding,
  type Route,
} from '../../lib/mdt/route'
import type { CollabState, RouteActions, RouteList, RouteListActions } from '../../lib/mdt/useRouteDoc'
import { randomRoomCode } from '../../lib/mdt/useRouteDoc'
import { useI18n } from '../../lib/i18n/context'
import type { I18n } from '../../lib/i18n/context'
import type { Locale } from '../../lib/i18n/locales'
import type { Enemy } from '../../lib/types'
import ArrivalDialog from './ArrivalDialog'
import NameField from './NameField'
import ImportReport from './ImportReport'
import PullMenu, { type PullMenuAction } from './PullMenu'
import RouteImportDialog, { type ImportRow } from './RouteImportDialog'
import RouteExportDialog, { type ExportGroup, type PickedRoute } from './RouteExportDialog'
import RouteSwitcher from './RouteSwitcher'
import { useHeldPull } from './useHeldPull'

/**
 * The forces readout is three elements deep — the running total, the percentage and the bar —
 * and all three say the same thing about the same number. Keeping the mapping in one place is
 * what stops them disagreeing.
 */
const FORCES_TOTAL_CLASS: Record<ForcesStanding, string> = {
  short: 'text-ink-100',
  complete: 'text-threat-low',
  over: 'text-threat-lethal',
}
const FORCES_PERCENT_CLASS: Record<ForcesStanding, string> = {
  short: 'text-gold-400',
  complete: 'text-threat-low',
  over: 'text-threat-lethal',
}
const FORCES_BAR_CLASS: Record<ForcesStanding, string> = {
  short: 'bg-gold-500',
  complete: 'bg-threat-low',
  over: 'bg-threat-lethal',
}

interface Props {
  slug: string
  /** What the page draws beside the panel: the heading's link leads to the other one, and the link button copies this one's address. */
  view?: RouteView
  lookup: DungeonLookup
  route: Route
  actions: RouteActions
  /** The dungeon's routes, and what can be done to the list. */
  routeList: RouteList
  listActions: RouteListActions
  /** The selected pulls in click order, never empty: the last is the current pull, which the map feeds. */
  selection: number[]
  onSelectionChange: (selection: number[]) => void
  hoveredPull: number | null
  onHoverPull: (index: number | null) => void
  onFocusMob: (npcId: number) => void
  /** Called when a briefing line is entered. There is no matching "left" call: the column
      deliberately holds the last mob it was given, so leaving has nothing to say. */
  onHoverMob: (enemyIdx: number) => void
  collab: CollabState
  onJoinRoom: (room: string, mode: 'host' | 'guest') => void
  onLeaveRoom: () => void
  onResumeRoom: () => void
  onSetIdentity: (name: string) => void
  pendingRoom: string | null
  /** Called when the invitation is turned down, so the same room is not offered again. */
  onDeclineRoom?: () => void
  /** The route a share link carries. Null when the address carries none. */
  pendingRoute?: string | null
  /** Called only after a successful import, so the page can drop the parameter. */
  onRouteLoaded?: () => void
  onDeclineRoute?: () => void
}

/**
 * A link that carries the room.
 *
 * The build is served statically under a hash router, so the room has to live inside the
 * hash. `location.pathname` already carries whatever prefix the host adds — nothing about
 * the deployment is repeated here.
 */
export function sessionLink(slug: string, room: string): string {
  return `${location.origin}${location.pathname}#/d/${slug}/route?room=${room}`
}

/**
 * A link that carries the route to one of the dungeon's pages: `path` is what follows the slug.
 *
 * The payload is encoded in this one place, so no caller can forget — an MDT string is base64-ish,
 * and `+`, `/` and `=` all mean something else inside a query.
 */
function linkCarryingRoute(slug: string, path: 'route' | 'route/briefing', mdtString: string): string {
  return `${location.origin}${location.pathname}#/d/${slug}/${path}?route=${encodeURIComponent(mdtString)}`
}

/**
 * A link that carries the route itself.
 *
 * Built from `location` for the same reason `sessionLink` is: that is what puts the deployed
 * sub-path in front of the hash, without anything about the deployment being repeated here.
 */
export function routeLink(slug: string, mdtString: string): string {
  return linkCarryingRoute(slug, 'route', mdtString)
}

/**
 * A link that carries the route and leads to its briefing: `routeLink` but for its path. The route
 * is offered for import on arrival the same way, and the reader then stays on the briefing.
 */
export function briefingLink(slug: string, mdtString: string): string {
  return linkCarryingRoute(slug, 'route/briefing', mdtString)
}

/**
 * The length past which a link stops being postable.
 *
 * Not a browser limit — browsers take far more. Discord caps a message at 2000 characters, and
 * Discord is where a route gets handed to a group. The ordinary case is nowhere near it: a route
 * of pulls alone measures 370 to 612 characters, thirty pulls included. What reaches the ceiling
 * is drawing — a route carrying freehand strokes measures about 2116 — so this is an edge worth
 * naming rather than designing around. The link is copied either way: the limit belongs to
 * wherever it is being pasted, and 2116 characters are fine in an email or a wiki.
 */
export const LINK_LIMIT = 1900

/**
 * Import and export failures, as a sentence to show.
 *
 * Only `MdtUserError` is translated: the codec's other errors are diagnostics ("CBOR:
 * truncated string") that mean a bug rather than a bad paste, and are more useful verbatim. An
 * error naming a dungeon carries its slug, and the sentence names it in the reader's language.
 */
function errorText(err: unknown, t: I18n['t'], locale: Locale): string {
  if (err instanceof MdtUserError) {
    const { slug } = err.params
    return t(
      `mdtError.${err.code}`,
      typeof slug === 'string' ? { ...err.params, dungeon: dungeonName(slug, locale) } : err.params,
    )
  }
  return err instanceof Error ? err.message : String(err)
}

export default function RoutePanel({
  slug,
  view = 'map',
  lookup,
  route,
  actions,
  routeList,
  listActions,
  selection,
  onSelectionChange,
  hoveredPull,
  onHoverPull,
  onFocusMob,
  onHoverMob,
  collab,
  onJoinRoom,
  onLeaveRoom,
  onResumeRoom,
  onSetIdentity,
  pendingRoom,
  onDeclineRoom,
  pendingRoute,
  onRouteLoaded,
  onDeclineRoute,
}: Props) {
  const { t, plural, formatPercent, formatHealth, locale } = useI18n()
  const keystone = useKeystone()
  // Read for the room alone, which the heading's link keeps.
  const [searchParams] = useSearchParams()
  const [importText, setImportText] = useState('')
  /** The panel's one channel for what the reader must read: a sentence, or what an import did. */
  const [message, setMessage] = useState<
    | { kind: 'ok' | 'error'; text: string }
    | { kind: 'report'; outcomes: ImportOutcome[]; unticked: number; uncovered: number }
    | null
  >(null)
  /** A pasted string's routes, while the list asks which to import. */
  const [pasted, setPasted] = useState<{ rows: ImportRow[]; batch: boolean } | null>(null)
  /** The routes worth sharing of this dungeon's season, while the export list is open. */
  const [exportGroups, setExportGroups] = useState<ExportGroup[] | null>(null)
  /** The pull whose briefing is open, if any: one at a time. */
  const [expanded, setExpanded] = useHeldPull(route.pulls)
  /**
   * The pull being dragged, and the row it would land on. Both null when nothing is dragging. The pull
   * is followed through a peer's edits; the row stays, being whichever is under the pointer.
   */
  const [dragFrom, setDragFrom] = useHeldPull(route.pulls)
  const [dropOver, setDropOver] = useState<number | null>(null)
  /** The pull whose menu is open, if any: one at a time. */
  const [menuFor, setMenuFor] = useState<number | null>(null)
  // The index names a row only while the list is as it was, so a change in what the rows hold
  // closes the menu: a peer's move keeps their number. What they hold is compared, not the
  // `route.pulls` reference, which is new on every document update, a peer's drawing included.
  // Done while rendering, so no commit shows a menu open on a row it was not opened on.
  const rowsHeld = JSON.stringify(route.pulls)
  const [seenRows, setSeenRows] = useState(rowsHeld)
  if (seenRows !== rowsHeld) {
    setSeenRows(rowsHeld)
    setMenuFor(null)
  }

  /** Whether a plain click adds and removes pulls, as Ctrl+click does: a phone has no Ctrl. */
  const [selecting, setSelecting] = useState(false)

  const current = currentOf(selection)
  const selectOnly = (i: number) => onSelectionChange([i])

  /** Whether pull `i`'s menu acts on the whole selection. */
  const actsOnSeveral = (i: number) => selection.length > 1 && selection.includes(i)

  const openMenu = (i: number) => {
    const next = openMenuOn(selection, i)
    if (next !== selection) onSelectionChange(next)
    setMenuFor(i)
  }

  const endDrag = () => {
    setDragFrom(null)
    setDropOver(null)
  }

  /**
   * What an entry of a pull's menu does to the document, and the pull selected afterwards: the one
   * MDT selects (`Modules/Pulls.lua:330`, `339`, `380`, `402`). A merged pull sits where its
   * destination does among the pulls left.
   */
  const runPullAction = (i: number, action: PullMenuAction) => {
    switch (action) {
      case 'insertBefore':
        actions.addPull(i)
        selectOnly(i)
        break
      case 'insertAfter':
        actions.addPull(i + 1)
        selectOnly(i + 1)
        break
      case 'mergeUp':
        actions.mergePull(i, i - 1)
        selectOnly(i - 1)
        break
      case 'mergeDown':
        actions.mergePull(i, i + 1)
        selectOnly(i)
        break
      case 'merge':
        actions.mergePulls(
          selection.filter((p) => p !== i),
          i,
        )
        selectOnly(pullAfterMerge(selection, i))
        break
      case 'clear':
        if (actsOnSeveral(i)) {
          actions.clearPulls(selection)
          selectOnly(current)
        } else {
          actions.clearPull(i)
          selectOnly(i)
        }
        break
      case 'delete':
        actions.removePulls(selection)
        selectOnly(pullAfterDelete(selection, i, route.pulls.length))
        break
    }
    setSelecting(false)
  }

  const stats = routeStats(route, lookup)
  const standing = forcesStanding(stats.percent)

  /** Whether anything has been pulled yet — a route with no clones is nothing to show. */
  const hasRoute = route.pulls.some((pull) => pull.clones.length > 0)

  /**
   * A guest whose room's route has not arrived holds an empty document. A paused guest is not
   * waiting: it holds the route, though pausing leaves it unsynced.
   */
  const awaitingRoom = collab.status !== 'paused' && collab.mode === 'guest' && !collab.synced && !hasRoute

  /** Distinct mobs in a pull, with their unit count. */
  const mobsByPull = useMemo(() => route.pulls.map((pull) => pullMobs(pull, lookup)), [route.pulls, lookup])

  /**
   * The rows the import list shows for a string, or null when it imports at once: a single route of
   * this dungeon that matches no stored route, exactly as an import always worked. Everything else —
   * a batch, another dungeon's route, a route the reader already has — is picked from the list first.
   * Matches are read without writing (`findStoredMatch`), so this can run while rendering.
   */
  const rowsFor = (incoming: IncomingRoutes): ImportRow[] | null => {
    const rows = incoming.routes.map((route) => ({
      route,
      match: route.slug ? findStoredMatch(route.slug, route.uid) : null,
    }))
    if (!incoming.batch && rows[0].route.slug === slug && !rows[0].match) return null
    return rows
  }

  /**
   * Where a pasted or linked string goes. In a session it replaces the shared route, for everyone, as
   * it always has, and a batch is refused: a session shares one route. Outside one it joins the list
   * and opens, as MDT's import does (`Modules/Presets.lua:466-482`), at once or after the import list
   * (`rowsFor`). Returns the route opened, or null while the list asks.
   */
  const receive = (mdt: string, from: 'paste' | 'link'): Route | null => {
    const incoming = decodeRoutes(mdt)
    if (collab.status !== 'off') {
      if (incoming.batch) throw new MdtUserError('batchInSession')
      return actions.importRoute(mdt)
    }
    const rows = rowsFor(incoming)
    if (!rows) return listActions.add(mdt)
    if (from === 'paste') setPasted({ rows, batch: incoming.batch })
    return null
  }

  /**
   * A link's string, decoded as a paste would be: its rows when it needs the list, shown in place of
   * the route card. A string that does not decode keeps the card, whose button reports the error.
   * Worked out again when the link, the session or the dungeon changes; `rowsFor` reads storage, which
   * only this page's own imports change while the link stands.
   */
  const linked = useMemo(() => {
    if (!pendingRoute || collab.status !== 'off') return null
    try {
      const incoming = decodeRoutes(pendingRoute)
      const rows = rowsFor(incoming)
      return rows && { rows, batch: incoming.batch }
    } catch {
      return null
    }
  }, [pendingRoute, collab.status, slug])
  const importOffer = pasted
    ? { ...pasted, from: 'paste' as const }
    : linked
      ? { ...linked, from: 'link' as const }
      : null

  /** The list's picks, imported and reported, then the field emptied or the link dropped. */
  const handlePicks = (picks: ImportPick[]) => {
    if (!importOffer) return
    const left = importOffer.rows.filter((row) => !picks.some((p) => p.route === row.route))
    try {
      const { opened, outcomes } = listActions.importRoutes(picks)
      if (opened) selectOnly(Math.max(0, opened.pulls.length - 1))
      setMessage({
        kind: 'report',
        outcomes,
        unticked: left.filter((row) => row.route.slug !== null).length,
        uncovered: left.filter((row) => row.route.slug === null).length,
      })
      if (importOffer.from === 'paste') setImportText('')
      else onRouteLoaded?.()
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
      // A refused offer is dropped, as `handleAcceptRoute` does: left standing, the list would stay
      // open over the error, and a second click would import the routes already written again.
      if (importOffer.from === 'link') onDeclineRoute?.()
    }
    setPasted(null)
  }

  const cancelImport = () => (importOffer?.from === 'link' ? onDeclineRoute?.() : setPasted(null))

  /** A list action, then the opened route's last pull current, as after an import. */
  const runListAction = (act: () => Route) => {
    try {
      const opened = act()
      selectOnly(Math.max(0, opened.pulls.length - 1))
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }

  const handleImport = () => {
    try {
      // In a session, a route for another dungeon is refused by `importRoute` itself and arrives here
      // as an `MdtUserError`, translated below like any other; a batch is refused the same way, by
      // `receive`. The refusal is raised before the document is touched, so the reader gets an error
      // message and the route they had. Outside a session, such a route is offered in the import list.
      const imported = receive(importText, 'paste')
      if (!imported) return
      selectOnly(Math.max(0, imported.pulls.length - 1))
      setImportText('')
      setMessage({
        kind: 'ok',
        text: plural('route.imported', imported.pulls.length, { name: imported.name }),
      })
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }

  /**
   * The import a share link offers.
   *
   * Performed here rather than in the page because this is where the reporting lives: a payload
   * that will not decode, or, in a session, one for another dungeon or a batch, arrives as the same
   * `MdtUserError` a bad paste does and is translated by the same `errorText`. The page only decides whether a route
   * is on offer at all.
   */
  const handleAcceptRoute = () => {
    if (!pendingRoute) return
    try {
      const imported = receive(pendingRoute, 'link')
      if (!imported) return
      selectOnly(Math.max(0, imported.pulls.length - 1))
      setMessage({
        kind: 'ok',
        text: plural('route.imported', imported.pulls.length, { name: imported.name }),
      })
      onRouteLoaded?.()
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
      // Refused offers are dropped rather than left standing: the message says what happened,
      // and a button that will fail again the same way is not worth offering twice.
      onDeclineRoute?.()
    }
  }

  /** The route on screen as an MDT string, under the uid MDT recognises it by at the next import. */
  const exported = (): string => encodeMdtString(routeToLua({ ...route, uid: actions.ensureUid() }))

  const handleCopyRouteLink = async () => {
    try {
      const link = view === 'briefing' ? briefingLink(slug, exported()) : routeLink(slug, exported())
      await navigator.clipboard.writeText(link)
      // The over-length case is reported as an error, not because copying failed — it did not —
      // but because this panel has one channel for something the reader must actually read, and
      // a success tone would let it pass unnoticed.
      setMessage(
        link.length > LINK_LIMIT
          ? { kind: 'error', text: t('route.routeLinkLong', { n: link.length }) }
          : { kind: 'ok', text: t('route.routeLinkCopied') },
      )
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }

  const handleExport = async () => {
    try {
      await navigator.clipboard.writeText(exported())
      setMessage({ kind: 'ok', text: t('route.copied') })
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }

  /**
   * The export list, opened on the routes worth sharing of every dungeon of this one's season, as MDT's
   * *Multiple Routes* export lists the season selected in MDT (`Modules/RouteBatch.lua:454`). Read on the
   * click, never while rendering: `shareableRoutes` migrates what a visit would.
   */
  const openExport = () => {
    const slugs = seasonOf(slug)?.dungeons ?? [slug]
    setExportGroups(slugs.map((s) => ({ slug: s, routes: shareableRoutes(s) })).filter((g) => g.routes.length > 0))
  }

  /**
   * The reader's own route on screen, or null for a guest, whose screen shows the room's route, which is
   * none of theirs. A host's room route is saved to their own current key.
   */
  const ownOpenRoute = collab.mode === 'guest' ? null : { slug, id: routeList.current }

  /**
   * The ticked routes as one MDT string on the clipboard, each under its uid: a lone route as its own
   * string (`encodeRoutes`). The open route's uid comes from the document, which is saved over the stored
   * route at every edit.
   */
  const handleExportSeveral = async (routes: PickedRoute[]) => {
    setExportGroups(null)
    try {
      const isOpen = (r: PickedRoute) => r.slug === ownOpenRoute?.slug && r.id === ownOpenRoute.id
      const mdts = routes.map((r) => withStoredUid(r.slug, r, isOpen(r) ? actions.ensureUid() : undefined))
      await navigator.clipboard.writeText(encodeRoutes(mdts))
      setMessage({
        kind: 'ok',
        text: routes.length === 1 ? t('route.copied') : plural('routeExport.copied', routes.length),
      })
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }

  return (
    <div className="space-y-4">
      {/* Not a card in this column: what a shared link asks has to be answered before anything
          else here is worth looking at, and this panel is a narrow strip on the right that
          somebody arriving from a link has no reason to scroll. Accepting still reports through
          this panel's own message line, which is why the handler stays here. */}
      <ArrivalDialog
        collab={collab}
        pendingRoom={pendingRoom}
        pendingRoute={linked ? null : pendingRoute}
        onJoinRoom={onJoinRoom}
        onDeclineRoom={onDeclineRoom}
        onSetIdentity={onSetIdentity}
        onAcceptRoute={handleAcceptRoute}
        onDeclineRoute={onDeclineRoute}
      />

      {importOffer && (
        <RouteImportDialog
          // Another string is another list: its ticks start afresh.
          key={importOffer.rows.map((row) => row.route.mdt).join('|')}
          rows={importOffer.rows}
          batch={importOffer.batch}
          onImport={handlePicks}
          onCancel={cancelImport}
        />
      )}

      {exportGroups && (
        <RouteExportDialog
          groups={exportGroups}
          startTicked={ownOpenRoute}
          onCopy={handleExportSeveral}
          onCancel={() => setExportGroups(null)}
        />
      )}

      <section className="rounded-lg border border-ink-700 bg-ink-850 p-3">
        {/* `relative`: the route list beside the name drops down across this whole row. */}
        <div className="relative flex gap-2">
          <input
            value={route.name}
            onChange={(e) => actions.setName(e.target.value)}
            className="min-w-0 flex-1 rounded border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100 focus:border-gold-500 focus:outline-none"
            placeholder={t('route.namePlaceholder')}
          />
          <RouteSwitcher
            entries={routeList.entries}
            current={routeList.current}
            locked={routeList.locked}
            onOpenRoute={(id) => runListAction(() => listActions.open(id))}
            onCreate={() => runListAction(listActions.create)}
            onDuplicate={() => runListAction(listActions.duplicate)}
            onRemove={() => runListAction(listActions.remove)}
          />
        </div>

        <div className="mt-3 flex items-baseline justify-between text-sm">
          <span className="text-ink-400">{t('route.forces')}</span>
          <span className="tabular-nums">
            <span className={FORCES_TOTAL_CLASS[standing]}>{stats.total}</span>
            <span className="text-ink-600"> / {stats.required}</span>
            <span className={`ml-2 ${FORCES_PERCENT_CLASS[standing]}`}>
              {formatPercent(stats.percent, 1)}
            </span>
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-800">
          <div
            data-standing={standing}
            className={`h-full rounded-full ${FORCES_BAR_CLASS[standing]}`}
            style={{ width: `${Math.min(100, stats.percent)}%` }}
          />
        </div>

        <div className="mt-3 flex gap-2">
          <button
            onClick={handleExport}
            className="flex-1 rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20"
          >
            {t('route.copy')}
          </button>
          <button
            onClick={openExport}
            className="flex-1 rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t('route.copySeveral')}
          </button>
          <button
            onClick={handleCopyRouteLink}
            className="flex-1 rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t(view === 'briefing' ? 'route.copyBriefingLink' : 'route.copyRouteLink')}
          </button>
          <button
            onClick={() => {
              actions.addPull()
              // Switch to the pull we just created, otherwise the next click on the map
              // would feed the old one.
              selectOnly(route.pulls.length)
            }}
            className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t('route.addPull')}
          </button>
        </div>
      </section>

      {/* A pause is a decision, not a failure: "fetching the route" would be a lie while the
          socket is closed on purpose. */}
      {awaitingRoom && (
        <p className="rounded border border-ink-700 bg-ink-850 px-3 py-2 text-xs text-ink-400">
          {t('collab.awaitingRoom')}
        </p>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[10px] font-bold tracking-widest text-ink-400">
            {t('route.pulls', { n: route.pulls.length })}
          </h3>
          <span className="flex-1" />
          {/* A link and not a button: the briefing and the map are addresses, as the tabs are. */}
          <Link
            to={routeViewPath(slug, view === 'briefing' ? 'map' : 'briefing', searchParams.get('room'))}
            className="rounded border border-ink-700 px-2 py-1 text-[10px] text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t(view === 'briefing' ? 'view.map' : 'view.briefing')}
          </Link>
          <button
            type="button"
            aria-pressed={selecting}
            onClick={() => setSelecting(!selecting)}
            className={`rounded border px-2 py-1 text-[10px] transition ${
              selecting
                ? 'border-gold-400 bg-gold-500/15 text-gold-400'
                : 'border-ink-700 text-ink-400 hover:border-gold-500 hover:text-gold-400'
            }`}
          >
            {t('route.selectSeveral')}
          </button>
        </div>
        <ol className="space-y-1.5">
          {route.pulls.map((pull, i) => {
            const active = i === current
            const selected = selection.includes(i)
            const forces = stats.cumulative[i] - (i > 0 ? stats.cumulative[i - 1] : 0)
            const mobs = mobsByPull[i]
            const isOpen = expanded === i
            const isDropTarget = dragFrom != null && dragFrom !== i && dropOver === i

            return (
              <li
                key={i}
                data-pull-row={i}
                data-selected={selected ? 'true' : undefined}
                aria-current={active ? 'true' : undefined}
                draggable
                data-drop-target={isDropTarget ? 'true' : undefined}
                onDragStart={(e) => {
                  setDragFrom(i)
                  // Firefox ends a drag in silence once its row has left the page (its bug 460801), which
                  // leaves the row it was over here.
                  setDropOver(null)
                  // Heard on the row itself, not through React: a browser ends a drag on the element it
                  // started from, and a peer's deletion may have taken the list's last rows off the page.
                  e.currentTarget.addEventListener('dragend', endDrag, { once: true })
                  // Firefox refuses to start a drag without payload, and `effectAllowed`
                  // is what makes the cursor say "move" rather than "copy".
                  e.dataTransfer?.setData?.('text/plain', String(i))
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => {
                  if (dragFrom == null) return
                  // Without this the browser refuses the drop outright.
                  e.preventDefault()
                  setDropOver(i)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  // One call, whatever the distance: `movePull` takes an arbitrary delta, so
                  // dropping four rows down is a single edit rather than four replicated ones.
                  if (dragFrom != null && dragFrom !== i) {
                    actions.movePull(dragFrom, i - dragFrom)
                    selectOnly(i)
                  }
                  endDrag()
                }}
                onContextMenu={(e) => {
                  // As in MDT, a right-click on the row opens its menu, in place of the browser's.
                  e.preventDefault()
                  openMenu(i)
                }}
                // Shift+click would otherwise also select the page's text between two rows.
                onMouseDown={(e) => {
                  if (e.shiftKey) e.preventDefault()
                }}
                onClick={(e) =>
                  onSelectionChange(
                    clickPull(selection, i, {
                      toggle: e.ctrlKey || e.metaKey || (selecting && !e.shiftKey),
                      range: e.shiftKey,
                    }),
                  )
                }
                onMouseEnter={() => onHoverPull(i)}
                onMouseLeave={() => onHoverPull(null)}
                className={`cursor-pointer rounded border transition ${
                  dragFrom === i ? 'opacity-40 ' : ''
                }${isDropTarget ? 'ring-1 ring-gold-500 ' : ''}${
                  active
                    ? 'border-gold-500 bg-gold-500/10'
                    : selected
                      ? 'border-gold-500 bg-ink-850'
                      : hoveredPull === i
                        ? 'border-ink-600 bg-ink-800'
                        : 'border-ink-700 bg-ink-850'
                }`}
              >
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-ink-950"
                    style={{ background: toCssColor(pull.color) }}
                  >
                    {i + 1}
                  </span>
                  <span className="flex-1 truncate text-xs text-ink-300">
                    {mobs.length
                      ? mobs.map((m) => `${m.n}× ${getNpcLabel(m.enemy, locale).name}`).join(', ')
                      : t('route.emptyPull')}
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-400 tabular-nums">
                    +{forces} · {formatPercent((stats.cumulative[i] / stats.required) * 100)}
                  </span>
                </div>

                {/* The pull briefing: what you need to know before engaging it. */}
                {isOpen && mobs.length > 0 && (
                  <div className="border-t border-ink-700/60 px-2 py-2">
                    {mobs.map(({ enemy, n }) => (
                      <PullMobLine
                        key={enemy.mdtIdx}
                        slug={slug}
                        enemy={enemy}
                        n={n}
                        onClick={() => onFocusMob(enemy.id)}
                        onHover={() => onHoverMob(enemy.mdtIdx)}
                      />
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1 px-2 pb-1.5 text-[10px]">
                  <button
                    className="rounded px-1 text-ink-500 hover:text-gold-400"
                    onClick={(e) => (e.stopPropagation(), setExpanded(isOpen ? null : i))}
                  >
                    {isOpen ? t('route.hide') : t('route.briefing')}
                  </button>
                  {/* The footer rather than the top line, which already carries the mob list
                      and the forces and is where a long pull truncates. */}
                  {mobs.length > 0 && (
                    <span data-testid="pull-health" className="text-ink-500 tabular-nums">
                      {t('common.health', { n: formatHealth(pullHealth(pull.clones, lookup, keystone)) })}
                    </span>
                  )}
                  <span className="flex-1" />
                  <button
                    className="rounded px-1 text-ink-600 hover:text-gold-400"
                    onClick={(e) => (e.stopPropagation(), actions.movePull(i, -1), selectOnly(Math.max(0, i - 1)))}
                    title={t('route.moveUp')}
                  >
                    ▲
                  </button>
                  <button
                    className="rounded px-1 text-ink-600 hover:text-gold-400"
                    onClick={(e) => (e.stopPropagation(), actions.movePull(i, 1), selectOnly(Math.min(route.pulls.length - 1, i + 1)))}
                    title={t('route.moveDown')}
                  >
                    ▼
                  </button>
                  <button
                    className="rounded px-1 text-ink-600 hover:text-threat-lethal"
                    onClick={(e) => (e.stopPropagation(), actions.removePull(i), selectOnly(Math.max(0, i - 1)))}
                  >
                    {t('common.delete')}
                  </button>
                  <PullMenu
                    index={i}
                    count={route.pulls.length}
                    several={actsOnSeveral(i)}
                    open={menuFor === i}
                    onOpenChange={(open) => (open ? openMenu(i) : setMenuFor(null))}
                    onAction={(action) => runPullAction(i, action)}
                  />
                </div>
              </li>
            )
          })}
        </ol>
        <p className="mt-2 text-[11px] text-ink-600">{t('route.hint')}</p>
      </section>

      <CollabSection
        slug={slug}
        collab={collab}
        onJoinRoom={onJoinRoom}
        onLeaveRoom={onLeaveRoom}
        onResumeRoom={onResumeRoom}
        onSetIdentity={onSetIdentity}
        onKeepCopy={
          collab.mode === 'guest' && !awaitingRoom
            ? () => {
                try {
                  setMessage({ kind: 'ok', text: t('collab.copyKept', { name: listActions.keepCopy() }) })
                } catch (err) {
                  setMessage({ kind: 'error', text: errorText(err, t, locale) })
                }
              }
            : undefined
        }
        onMessage={setMessage}
      />

      <section className="rounded-lg border border-ink-700 bg-ink-850 p-3">
        <h3 className="mb-2 text-[10px] font-bold tracking-widest text-ink-400">{t('route.import')}</h3>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder={t('route.importPlaceholder')}
          rows={3}
          className="thin-scroll w-full resize-none rounded border border-ink-700 bg-ink-900 px-2 py-1.5 font-mono text-[11px] text-ink-300 focus:border-gold-500 focus:outline-none"
        />
        <div className="mt-2 flex gap-2">
          <button
            onClick={handleImport}
            disabled={!importText.trim()}
            className="flex-1 rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400 disabled:opacity-40"
          >
            {t('route.importAction')}
          </button>
          <button
            onClick={() => (actions.reset(), selectOnly(0))}
            className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-500 hover:border-threat-lethal hover:text-threat-lethal"
          >
            {t('route.clear')}
          </button>
        </div>
      </section>

      {message?.kind === 'report' && (
        <ImportReport slug={slug} outcomes={message.outcomes} unticked={message.unticked} uncovered={message.uncovered} />
      )}
      {message && message.kind !== 'report' && (
        <p
          className={`rounded border px-3 py-2 text-xs ${
            message.kind === 'ok'
              ? 'border-threat-low/40 bg-threat-low/10 text-threat-low'
              : 'border-threat-lethal/40 bg-threat-lethal/10 text-threat-lethal'
          }`}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}

function PullMobLine({
  slug,
  enemy,
  n,
  onClick,
  onHover,
}: {
  slug: string
  enemy: Enemy
  n: number
  onClick: () => void
  onHover: () => void
}) {
  const { t, locale } = useI18n()
  const keystone = useKeystone()
  const ind = getIndicators(slug, enemy, locale)
  const kicks = kickList(slug, enemy, locale)
  // Only frontals reach the briefing. `dodge` and `soak` stay in the codex: `dodge` is used
  // across the entries for anything worth noticing, so printing it here would bury the rest.
  const frontals = frontalList(slug, enemy, locale)
  const trap = getMobContent(slug, enemy.id, locale)?.trap

  return (
    <div
      data-mob={enemy.id}
      className="mb-1.5 rounded px-1 py-0.5 last:mb-0 hover:bg-ink-800"
      onClick={(e) => (e.stopPropagation(), onClick())}
      onMouseEnter={onHover}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-ink-100">
          {n}× {getNpcLabel(enemy, locale).name}
        </span>
        {ind.tankBuster && <span className="text-[9px] font-bold text-tag-tank">{t('tag.tank')}</span>}
        {ind.priority && <span className="text-[9px] font-bold text-gold-400">{t('route.prio')}</span>}
      </div>
      {kicks.length > 0 && (
        <div className="text-[11px] text-tag-kick">
          {t('route.kickList', { spells: kicks.map((k) => k.name).join(', ') })}
        </div>
      )}
      {frontals.length > 0 && (
        <div className="text-[11px] text-tag-frontal">
          {t('route.frontalList', { spells: frontals.map((f) => f.name).join(', ') })}
        </div>
      )}
      {trap && (
        <div className="text-[11px] text-threat-lethal">
          ⚠ <span dangerouslySetInnerHTML={{ __html: writtenAtLevel(inlineMarkdown(trap), enemy, keystone, locale) }} />
        </div>
      )}
    </div>
  )
}

function CollabSection({
  slug,
  collab,
  onJoinRoom,
  onLeaveRoom,
  onResumeRoom,
  onSetIdentity,
  onKeepCopy,
  onMessage,
}: {
  slug: string
  collab: CollabState
  onJoinRoom: (room: string, mode: 'host' | 'guest') => void
  onLeaveRoom: () => void
  onResumeRoom: () => void
  onSetIdentity: (name: string) => void
  /** A guest's way to keep the room's route among its own; a host's route already is. */
  onKeepCopy?: () => void
  onMessage: (m: { kind: 'ok' | 'error'; text: string }) => void
}) {
  const { t, plural, locale } = useI18n()
  const [code, setCode] = useState('')
  const hasName = !!collab.identity?.trim()

  if (collab.status !== 'off') {
    return (
      <section className="rounded-lg border border-threat-low/40 bg-threat-low/5 p-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold tracking-widest text-threat-low">
              {t('collab.heading')}
            </div>
            <div className="mt-0.5 font-mono text-lg tracking-widest text-ink-100">{collab.room}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-ink-300">
              {collab.status === 'paused'
                ? t('collab.paused')
                : collab.status === 'connected'
                  ? plural('collab.connected', collab.peers.length)
                  : t('collab.connecting')}
            </div>
            <NameField identity={collab.identity} onSetIdentity={onSetIdentity} t={t} />
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          {collab.status === 'paused' ? (
            <button
              onClick={onResumeRoom}
              className="flex-1 rounded border border-threat-low/60 px-2 py-1 text-xs text-threat-low hover:border-gold-500 hover:text-gold-400"
            >
              {t('collab.resume')}
            </button>
          ) : (
            <>
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(collab.room ?? '')
                  onMessage({ kind: 'ok', text: t('route.codeCopied') })
                }}
                className="flex-1 rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
              >
                {t('collab.copyCode')}
              </button>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(sessionLink(slug, collab.room ?? ''))
                    onMessage({ kind: 'ok', text: t('route.linkCopied') })
                  } catch (err) {
                    onMessage({ kind: 'error', text: errorText(err, t, locale) })
                  }
                }}
                className="flex-1 rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
              >
                {t('collab.copyLink')}
              </button>
            </>
          )}
          <button
            onClick={onLeaveRoom}
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-500 hover:border-threat-lethal hover:text-threat-lethal"
          >
            {t('collab.leave')}
          </button>
        </div>
        {onKeepCopy && (
          <button
            onClick={onKeepCopy}
            className="mt-2 w-full rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t('collab.keepCopy')}
          </button>
        )}
      </section>
    )
  }

  return (
    <section className="rounded-lg border border-ink-700 bg-ink-850 p-3">
      <h3 className="mb-2 text-[10px] font-bold tracking-widest text-ink-400">
        {t('collab.editTogether')}
      </h3>
      <NameField identity={collab.identity} onSetIdentity={onSetIdentity} t={t} />
      <button
        onClick={() => onJoinRoom(randomRoomCode(), 'host')}
        disabled={!hasName}
        className="w-full rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20 disabled:opacity-40"
      >
        {t('collab.openSession')}
      </button>
      <div className="mt-2 flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={t('collab.codePlaceholder')}
          maxLength={6}
          className="w-24 rounded border border-ink-700 bg-ink-900 px-2 py-1.5 text-center font-mono text-xs tracking-widest text-ink-100 focus:border-gold-500 focus:outline-none"
        />
        <button
          onClick={() => onJoinRoom(code.trim(), 'guest')}
          disabled={!hasName || code.trim().length < 4}
          className="flex-1 rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400 disabled:opacity-40"
        >
          {t('collab.join')}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-ink-600">{t('collab.hint')}</p>
    </section>
  )
}
