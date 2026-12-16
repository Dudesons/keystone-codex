// ABOUTME: The interactive map: pan and zoom, mob blips, pack and pull outlines, legend.
// ABOUTME: Rendering only; the pan, zoom and layout arithmetic lives in viewport.ts.

import type { ReactNode, Ref } from 'react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CloneRef, Enemy, Pack } from '../../lib/types'
import {
  cloneKey,
  getNpcLabel,
  parseCloneKey,
  portraitUrl,
  type DungeonLookup,
} from '../../lib/data'
import { getIndicators, tippedPacks } from '../../lib/indicators'
import { useI18n } from '../../lib/i18n/context'
import { MAP_HEIGHT, MAP_WIDTH, roundedPolygonPath, toPixels, type Point } from '../../lib/geometry'
import { useMinHeight, useMinWidth } from '../../lib/media'
import type { Peer } from '../../lib/collab/presence'
import { isTextObject, MDT_STROKE_DEFAULTS, type MdtNote, type MdtObject, type MdtStroke } from '../../lib/mdt/objects'
import type { Markers } from '../../lib/mdt/markers'
import MobStats from '../codex/MobStats'
import MapImage from '../MapImage'
import DrawSurface, { type DrawSurfaceHandle } from './DrawSurface'
import CarriedPull from './CarriedPull'
import MarkerGlyph from './MarkerGlyph'
import NoteLayer from './NoteLayer'
import ObjectLayer from './ObjectLayer'
import PeerCursors from './PeerCursors'
import PoiLayer, { PoiTooltip } from './PoiLayer'
import PullNumber from './PullNumber'
import TextLayer from './TextLayer'
import { usePinch } from './usePinch'
import { usePullDrag } from './usePullDrag'
import {
  BUTTON_STEP,
  WHEEL_STEP,
  badgeArc,
  blipRadius,
  focusTransform,
  toMapPoint,
  zoomAt,
  type Transform,
} from './viewport'

/**
 * The fields a stroke needs to be drawable, for one that exists only while a hand is moving.
 * `color` is never actually painted: the one call site below always supplies `colorOverride`, a
 * peer's own colour rather than MDT's. It is here only because `MdtStroke` requires the field —
 * typed as `MdtStroke` rather than left to inference, so a future required field on that
 * interface surfaces here rather than as a mystery at the call site.
 */
const PREVIEW_STROKE: MdtStroke = {
  kind: 'stroke',
  points: [],
  sublevel: 1,
  color: 'ffffff',
  isArrow: false,
  ...MDT_STROKE_DEFAULTS,
}

/**
 * The smallest window, in CSS pixels, the legend opens in by itself. The legend is 240 × 470 px.
 * Below 640 px wide (Tailwind's `sm`) a folded side panel already covers the whole screen, and the
 * legend would hide half the map. Below 500 px tall the map is shorter than the legend itself:
 * that is a phone held sideways, wider than a tablet but with no room.
 */
export const LEGEND_OPENS_FROM = { width: 640, height: 500 } as const

export interface PullMark {
  color: string
}

export interface PullShape {
  /** The pull's id in the route's document, which names it whatever a peer does to the list. */
  id: string
  index: number
  color: string
  hull: Point[]
  center: Point
  count: number
}

/**
 * Where the map should sit, and a token that changes every time the reader asks again.
 *
 * The token is what makes a second click on the same target work: the points would be equal, and
 * re-applying an effect that has not changed is not something React does. Same reasoning as
 * `flashToken` in `MobTips`.
 */
export interface MapFocus {
  points: Point[]
  token: string
}

const NO_PULLS: PullShape[] = []

interface Props {
  slug: string
  lookup: DungeonLookup
  highlighted?: ReadonlySet<string>
  pullMarks?: ReadonlyMap<string, PullMark>
  /** Per-pull outlines, drawn in route mode the way MDT does. */
  pullShapes?: PullShape[]
  hoveredPull?: number | null
  selectedPack?: number | null
  onCloneClick?: (ref: CloneRef, additive: boolean) => void
  /** The mob under the cursor, or null when it leaves. Fires on every blip enter and leave. */
  onHoverClone?: (ref: CloneRef | null) => void
  /** Right-click on a mob, or a finger's long press. The map neither freezes nor knows what freezing means. */
  onCloneContextMenu?: (ref: CloneRef) => void
  onPullClick?: (index: number) => void
  /** A pull's number was dragged onto another pull. Supplied only while one can be: Route mode, no tool. */
  onMergePull?: (from: number, into: number) => void
  showPackOutlines?: boolean
  onCursorMove?: (p: Point | null) => void
  cursors?: Peer[]
  notice?: ReactNode
  /** The preset's notes and strokes. Route mode only: they belong to an itinerary. */
  objects?: MdtObject[]
  /** Each marked clone's raid marker, by `cloneKey`. Route mode only: they belong to the route. */
  markers?: Markers
  /** The local stroke in progress, drawn with the same layer the committed ones use. */
  previewStroke?: MdtStroke | null
  /** Hide the hover tooltip: something else on the page is already showing the hovered mob. */
  suppressCloneTooltip?: boolean
  /** The object the page is editing, so the layers can mark it. */
  selectedObjectId?: string | null
  /** Clicking an object. Supplied only while something can select one — see the note on hit targets. */
  onSelectObject?: (id: string) => void
  /** Dragging an object, by how far in map pixels. Fires once, on release. */
  onMoveObject?: (id: string, by: Point) => void
  /** The gesture a tool wants, or absent when the map is just a map. */
  drawing?: {
    mode: 'point' | 'line' | 'freehand'
    onProgress?: (points: Point[]) => void
    onCommit: (points: Point[]) => void
  }
  /** Bring these map-pixel points into view instead of fitting the whole map. */
  focus?: MapFocus | null
}

export default function DungeonMap({
  slug,
  lookup,
  highlighted,
  pullMarks,
  pullShapes,
  hoveredPull,
  selectedPack,
  onCloneClick,
  onHoverClone,
  onCloneContextMenu,
  onPullClick,
  onMergePull,
  showPackOutlines = true,
  onCursorMove,
  cursors,
  notice,
  objects,
  markers,
  previewStroke,
  suppressCloneTooltip,
  selectedObjectId,
  onSelectObject,
  onMoveObject,
  drawing,
  focus,
}: Props) {
  const { locale } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const [transform, setTransform] = useState<Transform>({ scale: 0.5, tx: 0, ty: 0 })
  const [panning, setPanning] = useState(false)
  const [hoverPack, setHoverPack] = useState<number | null>(null)
  const [hoverClone, setHoverClone] = useState<string | null>(null)
  const [hoverPoi, setHoverPoi] = useState<number | null>(null)
  const wideEnough = useMinWidth(LEGEND_OPENS_FROM.width)
  const tallEnough = useMinHeight(LEGEND_OPENS_FROM.height)
  /**
   * What the reader chose with the *Legend* button, or `null` until they press it. Until then the
   * legend follows the window across `LEGEND_OPENS_FROM`, as the side panels follow theirs; after,
   * a resize never undoes what the reader asked for. Not stored, for the same reason as
   * `hiddenPips` below: a view preference does not outlive the page.
   */
  const [legendChoice, setLegendChoice] = useState<boolean | null>(null)
  /**
   * Open from the start wherever the window has room for it: a pip's letter and a ring's colour
   * are what a reader needs *before* they would know to go looking for the key to them, so the map
   * explains itself rather than waiting to be asked. On a phone it would hide most of the map it
   * explains, so there it waits for the button. The button stays everywhere, because someone who
   * has learnt the code wants the map bare.
   *
   * It sits top-right, which nothing else claims — both tooltips and the relay notice sit along
   * the top-left and centre, and the zoom cluster along the bottom-right, where it stops.
   */
  const legendOpensItself = wideEnough && tallEnough
  const showLegend = legendChoice ?? legendOpensItself
  /**
   * Pip kinds the reader has switched off from the legend.
   *
   * Deliberately not persisted and not shared with a session: it is a view preference, and a
   * peer hiding your pips mid-pull would be a surprise rather than a feature. A reader who hides
   * one and forgets gets the whole map back on reload, which is the failure worth having.
   */
  const [hiddenPips, setHiddenPips] = useState<ReadonlySet<string>>(() => new Set())
  const togglePip = useCallback(
    (name: string) =>
      setHiddenPips((current) => {
        const next = new Set(current)
        if (!next.delete(name)) next.add(name)
        return next
      }),
    [],
  )

  /** The pulls something is written about. Keyed by locale: a translation replaces the tips. */
  const tipPulls = useMemo(
    () => tippedPacks(slug, lookup.dungeon.enemies, locale),
    [slug, lookup, locale],
  )

  const leaveClone = () => {
    setHoverClone(null)
    setHoverPack(null)
    onHoverClone?.(null)
  }

  const drag = useRef<{ pointerId: number; x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null)
  /**
   * The map as the last event left it, which React may not have drawn yet: a finger can land between a move and
   * its render, and what it starts from must count that move.
   */
  const latest = useRef(transform)
  const moveMap = useCallback((next: (current: Transform) => Transform) => {
    latest.current = next(latest.current)
    setTransform(latest.current)
  }, [])
  const pinch = usePinch(latest, moveMap)
  const drawSurface = useRef<DrawSurfaceHandle>(null)
  const legendButton = useRef<HTMLButtonElement>(null)
  const pullDrag = usePullDrag(
    pullShapes ?? NO_PULLS,
    transform,
    onMergePull && ((from, into) => onMergePull(from.index, into.index)),
    (target) => {
      // As a long press anywhere else: the mob beneath, if there is one, answers it like a right-click.
      const key = target.closest('[data-clone]')?.getAttribute('data-clone')
      if (!key) return
      // A tap may have left the hover on another mob. It is not moved to this one: no mouse event follows a number
      // held, so nothing would take it off again.
      leaveClone()
      onCloneContextMenu?.(parseCloneKey(key))
    },
  )
  const { carried } = pullDrag
  const isLit = (shape: PullShape) =>
    hoveredPull === shape.index || shape === carried?.shape || shape === carried?.into

  /**
   * Read through a ref rather than closed over, so `fit` keeps one identity for the life of the
   * component. The `ResizeObserver` effect below depends on `fit`; a `fit` that changed on every
   * render of the parent would tear that observer down and rebuild it constantly, and refit the
   * map out from under a reader mid-pan.
   */
  const focusRef = useRef(focus)
  focusRef.current = focus

  const fit = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const size = { width: el.clientWidth, height: el.clientHeight }
    moveMap(() => focusTransform(focusRef.current?.points ?? [], size))
  }, [moveMap])

  /**
   * Two effects rather than one, because they answer different questions. The first is "does the
   * map need fitting at all" — mount, and a change of dungeon — and always lands on the plain fit,
   * since a fresh dungeon has no focus of its own yet. The second is "did the reader just ask to
   * be shown something", which is the token changing, and only then does `fit` re-read whatever
   * `focus` currently holds.
   *
   * Losing a focus (a click that navigates away from `?focus=`) is not itself a token change to
   * anything — `focus?.token` merely becomes `undefined`, which the second effect's guard treats
   * as "nothing asked", so it does not run `fit` again. Without that guard this would be one effect
   * keyed on `[fit, slug, focus?.token]`, and `focus?.token` going from a key string to `undefined`
   * is a dependency change like any other: the effect would fire, `fit` would find no focus, and
   * the map would snap back to the whole-dungeon view the instant a reader clicked away from a
   * jump — undoing the thing they had just asked to see. Leaving the map exactly where the reader
   * left it is the right answer here, the same posture as an unparseable `?focus=` leaving the map
   * alone rather than throwing.
   */
  useLayoutEffect(fit, [fit, slug])
  useLayoutEffect(() => {
    if (focus?.token) fit()
  }, [fit, focus?.token])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      // Its wheel scrolls it, where the map is too low for all of it.
      if (onSolidLegend(e)) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const pivot = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      const factor = e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP
      const size = { width: el.clientWidth, height: el.clientHeight }
      moveMap((t) => zoomAt(t, factor, pivot, size))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [moveMap])

  const onPointerDownCapture = (e: React.PointerEvent<HTMLElement>) => {
    pullDrag.begin(e)
    // A finger on the legend scrolls it, and makes no pair with one on the map.
    if (onSolidLegend(e)) return
    const isPinch = pinch.press(e, () => {
      // Under *Select*, a first finger that does not pan the map is on an object, which it may be carrying. A
      // pull's number answers for itself: a second finger ends the wait on one, and calls off one in hand, which
      // then takes both fingers.
      if (!drag.current && onMoveObject) return false
      return !pullDrag.press(e)
    })
    if (!isPinch) return
    drawSurface.current?.abandon()
    e.stopPropagation()
  }

  const onPointerMoveCapture = (e: React.PointerEvent<HTMLElement>) => {
    // Nothing else hears them, the peers' cursor included: it would jump from one finger to the other.
    if (pinch.move(e)) e.stopPropagation()
  }

  const onPointerLiftCapture = (e: React.PointerEvent<HTMLElement>) => {
    const left = pinch.lift(e)
    if (!left) return
    const { tx, ty } = latest.current
    // Already a drag: the finger has been moving the map all along, so it has no threshold to cross.
    drag.current = { ...left, tx, ty, moved: true }
    e.stopPropagation()
  }

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (pullDrag.press(e)) return
    if (e.button !== 0) return
    // Beside another finger on the map that holds something, a pan would move what it holds from under it.
    if (pinch.crowded()) return
    const { tx, ty } = latest.current
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, tx, ty, moved: false }
    setPanning(true)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    // `getBoundingClientRect` forces the browser to flush layout — worth skipping on this,
    // the hottest path there is, when nobody has asked for the cursor at all.
    if (onCursorMove) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
      onCursorMove(toMapPoint(transform, { x: e.clientX - rect.left, y: e.clientY - rect.top }))
    }

    if (pullDrag.move(e)) return
    const d = drag.current
    if (d?.pointerId !== e.pointerId) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) > 4) {
      d.moved = true
      // Capture only from here on. A pointer captured at release redirects the click to the
      // capturing element, so capturing on press would aim every click at this container and
      // no blip would ever hear one. Once the press is a drag, that redirection is the point:
      // it keeps the pan alive outside the map, and stops it from landing as a click.
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (d.moved) moveMap((t) => ({ ...t, tx: d.tx + dx, ty: d.ty + dy }))
  }

  const endDrag = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    if (drag.current?.pointerId !== e.pointerId) return
    drag.current = null
    setPanning(false)
  }

  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    pullDrag.release(e)
    endDrag(e)
  }

  const onPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
    pullDrag.cancel(e)
    endDrag(e)
    // A cancelled gesture (a touch interrupted by the browser, say) fires no `pointerleave`:
    // without this, a peer keeps seeing a parked arrow until the pointer happens to cross the
    // container edge some other way.
    onCursorMove?.(null)
  }

  /** Whether an event landed on the map itself, and not on a button, a note or the legend over it. */
  const onMapItself = (e: React.SyntheticEvent) =>
    e.target === e.currentTarget || (e.target as Element).closest('[data-map-canvas]') !== null

  const handleCloneClick = (ref: CloneRef, e: React.MouseEvent) => {
    e.stopPropagation()
    onCloneClick?.(ref, e.ctrlKey || e.metaKey)
  }

  const dimOthers = (highlighted?.size ?? 0) > 0
  const isDimmed = (key: string) => dimOthers && !highlighted?.has(key)

  /**
   * Every blip the map draws, placed once. The blips and the raid markers above them both read this
   * list, so a marker can only ever sit where its blip is drawn, at the size it is drawn.
   */
  const placed = lookup.dungeon.enemies.flatMap((enemy) =>
    enemy.clones.map((clone) => {
      const { x, y } = toPixels(clone.x, clone.y)
      return {
        enemy,
        clone,
        key: cloneKey(enemy.mdtIdx, clone.mdtIdx),
        x,
        y,
        r: blipRadius(enemy, getIndicators(slug, enemy, locale).rank),
      }
    }),
  )

  return (
    <div
      ref={containerRef}
      className="map-surface relative isolate h-full w-full overflow-hidden bg-ink-950"
      data-panning={panning}
      data-carrying={carried !== null}
      data-map-viewport
      onPointerDownCapture={onPointerDownCapture}
      onPointerMoveCapture={onPointerMoveCapture}
      onPointerUpCapture={onPointerLiftCapture}
      onPointerCancelCapture={onPointerLiftCapture}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={() => onCursorMove?.(null)}
      onClickCapture={(e) => {
        if (onMapItself(e) && pullDrag.swallowsClick()) e.stopPropagation()
      }}
      onContextMenuCapture={(e) => {
        // A phone asks for one under a finger held still, which is how a number is caught there.
        if (!onMapItself(e) || !pullDrag.swallowsMenu()) return
        e.preventDefault()
        e.stopPropagation()
      }}
      onTouchEnd={(e) => {
        if (pullDrag.swallowsTap()) e.preventDefault()
      }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        data-map-canvas
        style={{
          width: MAP_WIDTH,
          height: MAP_HEIGHT,
          transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
        }}
      >
        <MapImage
          slug={slug}
          size="full"
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          draggable={false}
          className="absolute inset-0 select-none"
          comingClassName="absolute inset-0 flex select-none items-center justify-center text-6xl font-semibold tracking-[0.2em] text-ink-700"
        />

        <svg
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          className="absolute inset-0"
        >
          <defs>
            {/* A single mask, in relative coordinates: it adapts to the size of every
                portrait without having to declare one per blip. */}
            <clipPath id="blip-clip" clipPathUnits="objectBoundingBox">
              <circle cx="0.5" cy="0.5" r="0.5" />
            </clipPath>
          </defs>

          <PoiLayer pois={lookup.dungeon.pois} onHover={setHoverPoi} />

          {showPackOutlines &&
            [...lookup.packs.values()].map((pack) => (
              <PackOutline
                key={`hull-${pack.g}`}
                pack={pack}
                active={selectedPack === pack.g}
                hovered={hoverPack === pack.g}
              />
            ))}

          {/* Pull outlines: this is how MDT reads as an itinerary. */}
          {pullShapes?.map((shape) => (
            <g
              key={`pull-${shape.index}`}
              data-pull={shape.index}
              onClick={() => onPullClick?.(shape.index)}
              style={{ cursor: 'pointer' }}
            >
              <path
                d={roundedPolygonPath(shape.hull)}
                fill={shape.color}
                fillOpacity={isLit(shape) ? 0.22 : 0.1}
                stroke={shape.color}
                strokeWidth={isLit(shape) ? 6 : 3.5}
                strokeLinejoin="round"
              />
            </g>
          ))}

          {/* The preset's own drawings: over the route's outline, under the mobs. */}
          {objects && (
            <ObjectLayer
              strokes={objects.filter((o): o is MdtStroke => o.kind === 'stroke')}
              selectedId={selectedObjectId}
              onSelect={onSelectObject}
              scale={transform.scale}
              onMove={onMoveObject}
            />
          )}

          {/* The local gesture in progress, at the same depth as a finished stroke. Its own
              `data-testid` prefix, so it can never be counted among the committed strokes
              above. */}
          {previewStroke && (
            <g data-testid="preview-stroke" opacity={0.7}>
              <ObjectLayer strokes={[previewStroke]} testIdPrefix="preview-stroke" />
            </g>
          )}

          {/* Every other peer's gesture in progress, in the colour presence gave them rather
              than MDT's — a single point has no direction, so nothing is drawn for one yet. */}
          {cursors
            ?.filter((p) => !p.isSelf && p.drawing && p.drawing.length > 1)
            .map((p) => (
              <g key={`draw-${p.clientId}`} data-peer-drawing={p.clientId} opacity={0.7}>
                <ObjectLayer
                  strokes={[{ ...PREVIEW_STROKE, points: p.drawing! }]}
                  colorOverride={p.color}
                  testIdPrefix={`peer-drawing-${p.clientId}`}
                />
              </g>
            ))}

          {lookup.dungeon.enemies.flatMap((enemy) =>
            enemy.clones
              .filter((c) => c.patrol?.length)
              .map((clone) => (
                <polyline
                  key={`patrol-${enemy.mdtIdx}-${clone.mdtIdx}`}
                  points={[{ x: clone.x, y: clone.y }, ...clone.patrol!]
                    .map((p) => toPixels(p.x, p.y))
                    .map((p) => `${p.x},${p.y}`)
                    .join(' ')}
                  fill="none"
                  stroke="rgba(74,144,194,0.55)"
                  strokeWidth={3}
                  strokeDasharray="10 8"
                  className="pointer-events-none"
                />
              )),
          )}

          {placed.map(({ enemy, clone, key, x, y, r }) => (
            <Blip
              key={key}
              slug={slug}
              cloneId={key}
              enemy={enemy}
              x={x}
              y={y}
              r={r}
              mark={pullMarks?.get(key)}
              hiddenPips={hiddenPips}
              isHighlighted={highlighted?.has(key) ?? false}
              isHovered={hoverClone === key}
              dimmed={isDimmed(key)}
              inActivePack={clone.g != null && (clone.g === hoverPack || clone.g === selectedPack)}
              onEnter={() => {
                setHoverClone(key)
                setHoverPack(clone.g)
                onHoverClone?.({ enemyIdx: enemy.mdtIdx, cloneIdx: clone.mdtIdx })
              }}
              onLeave={leaveClone}
              onClick={(e) => handleCloneClick({ enemyIdx: enemy.mdtIdx, cloneIdx: clone.mdtIdx }, e)}
              onContextMenu={(e) => {
                // Only on a blip, and only when something actually handles the right-click:
                // with nothing wired to it (the codex tab), the browser's own menu is what
                // a right-click on a mob should still give you.
                if (!onCloneContextMenu) return
                e.preventDefault()
                onCloneContextMenu({ enemyIdx: enemy.mdtIdx, cloneIdx: clone.mdtIdx })
              }}
            />
          ))}

          {/* Over the blips, and drawn whether or not the hulls are: a pull with advice written
              about it is information, not part of the outline's decoration. */}
          {[...lookup.packs.values()]
            .filter((pack) => tipPulls.has(pack.g) && !hiddenPips.has('tips'))
            .map((pack) => (
              <PackTipsMark key={`tips-${pack.g}`} pack={pack} />
            ))}

          {/* Pull numbers at the centre of their outline, as in MDT. One being carried leaves a faded
              copy here, which is where it goes back to. */}
          {pullShapes?.map((shape) => (
            <PullNumber
              key={`num-${shape.index}`}
              shape={shape}
              at={shape.center}
              faded={shape === carried?.shape}
              aimed={shape === carried?.into}
            />
          ))}

          {/* Raid markers, the last of the map's content. Centred on the blip and 60 % of its
              diameter, as MDT draws its own (`DungeonEnemies.lua:95-109`): over the pull's colour,
              which it is meant to stand out from. Drawn here rather than inside the blip, so above
              every blip and every pull number: in a dense pack a later blip can cover an earlier
              one whole, and a marker drawn inside the earlier one would vanish with it. A glyph may
              hide a little of a neighbour's portrait or pips instead. It fades with its blip when
              another mob is highlighted, and lets a tap through to the blip beneath. */}
          {markers &&
            placed
              .filter(({ key }) => key in markers)
              .map(({ key, x, y, r }) => (
                <g
                  key={`marker-${key}`}
                  data-marker={markers[key]}
                  data-marker-clone={key}
                  className="pointer-events-none"
                  opacity={isDimmed(key) ? 0.28 : 1}
                >
                  <MarkerGlyph marker={markers[key]} x={x} y={y} size={r * 1.2} />
                </g>
              ))}
        </svg>

        {/* Over the mobs and their markers, as MDT draws its texts, and zoomed with them. Under the
            drawing surface, so a tool can draw across a text. */}
        {objects && (
          <TextLayer
            texts={objects.filter(isTextObject)}
            scale={transform.scale}
            selectedId={selectedObjectId}
            onSelect={onSelectObject}
            onMove={onMoveObject}
          />
        )}
      </div>

      {/* Mounted before the HUD and legend below: neither of those carries a z-index, so with
          no `z-index` anywhere in this file, paint (and hit) order simply follows DOM order.
          A drawing tool's surface has to be *hittable* — it is the drawing target — so it must
          not become the top-most element while a tool is active, or it swallows every click
          meant for the zoom, fit and legend buttons that come after it. */}
      {drawing && (
        <DrawSurface
          ref={drawSurface}
          transform={transform}
          mode={drawing.mode}
          onProgress={drawing.onProgress}
          onCommit={drawing.onCommit}
        />
      )}

      <MapHud
        transform={transform}
        onFit={fit}
        legendOpen={showLegend}
        legendButton={legendButton}
        onToggleLegend={() => setLegendChoice(!showLegend)}
        onZoom={(dir) =>
          moveMap((t) => {
            const el = containerRef.current
            if (!el) return t
            // The buttons zoom on the middle of the view, where the wheel zooms on the cursor.
            const size = { width: el.clientWidth, height: el.clientHeight }
            const pivot = { x: size.width / 2, y: size.height / 2 }
            return zoomAt(t, dir > 0 ? BUTTON_STEP : 1 / BUTTON_STEP, pivot, size)
          })
        }
      />

      {showLegend && (
        <Legend
          hidden={hiddenPips}
          onToggle={togglePip}
          version={lookup.dungeon.mdtVersion}
          askedFor={!legendOpensItself}
          onClose={() => {
            setLegendChoice(false)
            // The button that had the focus goes with the legend.
            legendButton.current?.focus()
          }}
        />
      )}
      {hoverClone && !suppressCloneTooltip && (
        <CloneTooltip slug={slug} lookup={lookup} cloneKeyStr={hoverClone} />
      )}
      {hoverClone == null && hoverPoi != null && lookup.dungeon.pois[hoverPoi] && (
        <PoiTooltip poi={lookup.dungeon.pois[hoverPoi]} />
      )}
      {cursors && <PeerCursors peers={cursors} transform={transform} />}
      {/* An explicit predicate, not a bare `o.kind === 'note'`: once Task 6 puts a second
          member in the union, `filter` alone hands back `MdtObject[]`. */}
      {objects && (
        <NoteLayer
          notes={objects.filter((o): o is MdtNote => o.kind === 'note' && !isTextObject(o))}
          transform={transform}
          selectedId={selectedObjectId}
          onSelect={onSelectObject}
          onMove={onMoveObject}
          drawingActive={!!drawing}
        />
      )}
      {notice}
      {carried && <CarriedPull carried={carried} scale={transform.scale} />}
    </div>
  )
}

function PackOutline({ pack, active, hovered }: { pack: Pack; active: boolean; hovered: boolean }) {
  return (
    <path
      d={roundedPolygonPath(pack.hull)}
      fill={active ? 'rgba(224,181,82,0.16)' : hovered ? 'rgba(224,181,82,0.10)' : 'rgba(0,0,0,0.14)'}
      stroke={active ? '#e0b552' : hovered ? 'rgba(224,181,82,0.75)' : 'rgba(20,24,34,0.45)'}
      strokeWidth={active ? 4 : 2.5}
      strokeLinejoin="round"
      className="pointer-events-none"
    />
  )
}

/**
 * A pull with something written about it.
 *
 * On the pack rather than on a blip: a tip naming `packs:` is advice about taking this group of
 * mobs, and the card it is written on is only where the sentence lives. It sits above the hull
 * rather than at its centre, which is where the blips are.
 */
function PackTipsMark({ pack }: { pack: Pack }) {
  const { t } = useI18n()
  const y = Math.min(...pack.hull.map((p) => p.y)) - 12
  return (
    <g data-badge="tips" data-pack={pack.g} className="pointer-events-none">
      <title>{t('map.badgeTipsPull', { g: pack.g })}</title>
      <circle cx={pack.center.x} cy={y} r={11} fill="#e0b552" stroke="#0b0d12" strokeWidth={2} />
      <text
        x={pack.center.x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={15}
        fontWeight={700}
        fill="#0b0d12"
      >
        ?
      </text>
    </g>
  )
}

interface BlipProps {
  slug: string
  cloneId: string
  enemy: Enemy
  x: number
  y: number
  /** The radius the blip is drawn at, which the raid marker above it is sized from. */
  r: number
  mark?: PullMark
  /** Pip kinds the reader has switched off in the legend. */
  hiddenPips: ReadonlySet<string>
  isHighlighted: boolean
  isHovered: boolean
  dimmed: boolean
  inActivePack: boolean
  onEnter: () => void
  onLeave: () => void
  onClick: (e: React.MouseEvent) => void
  onContextMenu?: (e: React.MouseEvent) => void
}

function Blip({
  slug,
  cloneId,
  enemy,
  x,
  y,
  r,
  mark,
  hiddenPips,
  isHighlighted,
  isHovered,
  dimmed,
  inActivePack,
  onEnter,
  onLeave,
  onClick,
  onContextMenu,
}: BlipProps) {
  const { t, locale } = useI18n()
  const ind = getIndicators(slug, enemy, locale)
  const emphasised = isHighlighted || isHovered

  // Indicator pips, laid out in an arc above the portrait.
  const badges: { name: string; color: string; glyph: string; title: string }[] = []
  if (ind.kick) badges.push({ name: 'kick', color: '#d64550', glyph: 'K', title: t('map.badgeKick') })
  if (ind.frontalSpells.length)
    badges.push({ name: 'frontal', color: '#cf6fa0', glyph: 'F', title: t('map.badgeFrontal') })
  if (ind.tankBuster)
    badges.push({ name: 'tank', color: '#4a90c2', glyph: 'T', title: t('map.badgeTank') })
  if (ind.dispel.length)
    badges.push({ name: 'dispel', color: '#7f6fd0', glyph: 'D', title: t('map.badgeDispel') })
  // Only a general tip: that one is about the mob, so it belongs on the mob. A scoped tip is
  // about the pull and is marked on the pack instead — see `PackTipsMark`. `hasTips` stays the
  // card's question, which is neither of these.
  if (ind.generalTips)
    badges.push({ name: 'tips', color: '#e0b552', glyph: '?', title: t('map.badgeTips') })
  const shown = badges.filter((b) => !hiddenPips.has(b.name))
  const placements = badgeArc(shown.length, { x, y }, r)

  return (
    <g
      data-clone={cloneId}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={onClick}
      onContextMenu={onContextMenu}
      style={{ cursor: 'pointer' }}
      opacity={dimmed ? 0.28 : 1}
    >
      {emphasised && (
        <circle cx={x} cy={y} r={r + 12} fill="#e0b552" fillOpacity={0.18} stroke="#e0b552" strokeWidth={4} />
      )}
      {ind.priority && !mark && (
        <circle cx={x} cy={y} r={r + 4.5} fill="none" stroke={ind.ring} strokeWidth={2} strokeOpacity={0.55} />
      )}

      <circle cx={x} cy={y} r={r} fill="#12161f" />
      {enemy.displayId && (
        <image
          href={portraitUrl(enemy.displayId)}
          x={x - r}
          y={y - r}
          width={r * 2}
          height={r * 2}
          clipPath="url(#blip-clip)"
          preserveAspectRatio="xMidYMid slice"
        />
      )}

      {/* In route mode the pull colour wins: it is what you read first. */}
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={mark ? mark.color : 'none'}
        fillOpacity={mark ? 0.55 : 0}
        stroke={mark ? mark.color : emphasised || inActivePack ? '#e0b552' : ind.ring}
        strokeWidth={ind.rank === 'boss' ? 4 : 3}
      />

      {/* No raid marker here: the map draws them in a layer of their own, above every blip, so a
          later blip cannot cover one. See the end of the map's SVG. */}

      {/* No pull number here: it belongs to the pull, once, at its outline — see the route
          overlay above. Stamped per clone it drew the same digit eleven times across a big pull,
          over blips already filled and stroked in that pull's colour and already inside its
          hull, which hovering lights up as a whole. */}

      {shown.map((badge, i) => {
        const { x: bx, y: by, r: br } = placements[i]
        return (
          <g key={badge.name} data-badge={badge.name} className="pointer-events-none">
            <title>{badge.title}</title>
            <circle cx={bx} cy={by} r={br} fill={badge.color} stroke="#0b0d12" strokeWidth={1.5} />
            <text
              x={bx}
              y={by}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={br * 1.3}
              fontWeight={700}
              fill="#0b0d12"
            >
              {badge.glyph}
            </text>
          </g>
        )
      })}
    </g>
  )
}

/** Whether an event is for the legend where it takes the pointer: see `Legend`. */
const onSolidLegend = (e: { target: EventTarget | null }) =>
  (e.target as Element).closest('[data-map-legend="solid"]') !== null

function MapHud({
  transform,
  onFit,
  onZoom,
  legendOpen,
  legendButton,
  onToggleLegend,
}: {
  transform: Transform
  onFit: () => void
  onZoom: (dir: number) => void
  legendOpen: boolean
  legendButton: Ref<HTMLButtonElement>
  onToggleLegend: () => void
}) {
  const { t, formatPercent } = useI18n()
  const btn =
    'h-8 w-8 rounded border border-ink-700 bg-ink-900/90 text-ink-300 hover:text-gold-400 hover:border-gold-500 transition'
  return (
    <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
      <span className="mr-1 rounded bg-ink-900/90 px-2 py-1 text-xs text-ink-400 tabular-nums">
        {formatPercent(transform.scale * 100)}
      </span>
      <button
        ref={legendButton}
        className={`${btn} w-auto px-2 text-xs ${legendOpen ? 'border-gold-500 text-gold-400' : ''}`}
        // Said as well as coloured: whether the legend is open depends on the window too.
        aria-pressed={legendOpen}
        onClick={onToggleLegend}
      >
        {t('map.legend')}
      </button>
      <button className={btn} onClick={() => onZoom(-1)} title={t('map.zoomOut')}>
        −
      </button>
      <button className={btn} onClick={() => onZoom(1)} title={t('map.zoomIn')}>
        +
      </button>
      <button className={`${btn} w-auto px-2 text-xs`} onClick={onFit} title={t('map.fit')}>
        {t('map.fit')}
      </button>
    </div>
  )
}

function Legend({
  hidden,
  onToggle,
  version,
  askedFor,
  onClose,
}: {
  hidden: ReadonlySet<string>
  onToggle: (name: string) => void
  version: string
  /** The window is too small for it to open by itself: the reader asked for it, and it covers most of the map. */
  askedFor: boolean
  onClose: () => void
}) {
  const { t } = useI18n()
  const scroller = useRef<HTMLDivElement>(null)
  /** Measured rather than worked out from the window: how tall the legend is depends on the language. */
  const [scrolls, setScrolls] = useState(false)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const solid = askedFor || scrolls
  // `name` is the pip's own key, the same one the blip tags its `data-badge` with.
  const rows: [name: string, color: string, glyph: string, label: string][] = [
    ['kick', '#d64550', 'K', t('legend.kick')],
    ['frontal', '#cf6fa0', 'F', t('legend.frontal')],
    ['tank', '#4a90c2', 'T', t('legend.tank')],
    ['dispel', '#7f6fd0', 'D', t('legend.dispel')],
    ['tips', '#e0b552', '?', t('legend.tips')],
  ]
  const ringRows: [string, string][] = [
    ['#cf3f52', t('legend.ring.lethal')],
    ['#d97036', t('legend.ring.high')],
    ['#c9992f', t('legend.ring.medium')],
    ['#5b8f6a', t('legend.ring.low')],
    ['#e0b552', t('legend.ring.boss')],
    ['rgba(180,190,210,0.75)', t('legend.ring.unknown')],
  ]
  // Three rows rather than one for the miniboss: a boss blip has always been bigger than trash
  // and nothing ever said so, and explaining half a vocabulary is worse than explaining none.
  const blipRows: [number, string][] = [
    [10, t('legend.blip.boss')],
    [8, t('legend.blip.miniboss')],
    [6, t('legend.blip.trash')],
  ]
  return (
    // `pointer-events-none` on the panel: open from the start where there is room, it covers the
    // top-right of the map for good, and a mob that a pan or a zoom brings underneath it would
    // otherwise stop answering the cursor. The pip rows opt back in individually with `pointer-events-auto`, so
    // the map still hears a click through everything here that is only explanation — which is
    // why the credit below is text and not a link, and why nothing else in here is clickable.
    //
    // Solid, it keeps its presses instead: a finger has to scroll it without panning the map, and a tap
    // on its words must not open the card of a mob hidden beneath. The notes' pins come later in the page and
    // would lie over it, hence the `z-10`, which the map's `isolate` keeps from the panels around it.
    //
    // It stops short of the zoom cluster: 12 px above it and below the cluster, the cluster's 32, and 8 between.
    <div
      className={`${solid ? 'z-10' : 'pointer-events-none'} absolute top-3 right-3 flex max-h-[calc(100%-4rem)] w-60 flex-col rounded border border-ink-700 bg-ink-900/95 text-xs shadow-lg`}
      data-map-legend={solid ? 'solid' : 'open'}
      onPointerDown={solid ? (e) => e.stopPropagation() : undefined}
    >
      {solid && (
        <button
          type="button"
          aria-label={t('common.close')}
          onClick={onClose}
          className="absolute top-1 right-1 h-8 w-8 rounded bg-ink-900 text-base text-ink-300 transition hover:text-gold-400"
        >
          ×
        </button>
      )}
      <div ref={scroller} className="thin-scroll min-h-0 overflow-y-auto overscroll-contain p-3">
        <div className="mb-1.5 text-[10px] font-bold tracking-widest text-ink-400">{t('legend.pips')}</div>
        {rows.map(([name, color, glyph, label]) => {
          const off = hidden.has(name)
          return (
            <button
              key={name}
              type="button"
              aria-pressed={!off}
              // Named explicitly: read from its contents the name comes out as the glyph welded to
              // the label — "KSpell to interrupt (from MDT)" — which is the label with noise in
              // front of it. The glyph is there to be matched against the map by eye.
              aria-label={label}
              onClick={() => onToggle(name)}
              // Opacity rather than a strikethrough or a swatch change: what a switched-off row
              // has to look like is the map without it, and the map's own pips are what fade.
              className={`pointer-events-auto mb-1 flex w-full items-center gap-2 rounded text-left transition hover:bg-ink-800 ${
                off ? 'opacity-40' : ''
              }`}
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-ink-950"
                style={{ background: color }}
              >
                {glyph}
              </span>
              <span className="text-ink-300">{label}</span>
            </button>
          )
        })}
        <div className="mt-2.5 mb-1.5 text-[10px] font-bold tracking-widest text-ink-400">
          {t('legend.ring')}
        </div>
        {ringRows.map(([color, label]) => (
          <div key={label} className="mb-1 flex items-center gap-2">
            <span
              className="h-4 w-4 shrink-0 rounded-full border-[3px] bg-ink-850"
              style={{ borderColor: color }}
            />
            <span className="text-ink-300">{label}</span>
          </div>
        ))}

        <div className="mt-2.5 mb-1.5 text-[10px] font-bold tracking-widest text-ink-400">
          {t('legend.blip')}
        </div>
        {blipRows.map(([size, label]) => (
          <div key={label} className="mb-1 flex items-center gap-2">
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              <span
                className="shrink-0 rounded-full bg-ink-600"
                style={{ width: size, height: size }}
              />
            </span>
            <span className="text-ink-300">{label}</span>
          </div>
        ))}

        {/* The credit the codex and route tabs have nowhere else to put: both fill the viewport,
            so `SiteFooter` only reaches the home and briefing pages. Text and no link, because
            the panel is transparent to the pointer and a link here could not be clicked. */}
        <div className="mt-2.5 mb-1 text-[10px] font-bold tracking-widest text-ink-400">
          {t('credits.sources')}
        </div>
        <p className="text-[10px] leading-snug text-ink-500">
          {t('credits.mdt', { version })} {t('credits.blizzardShort')}
        </p>
      </div>
    </div>
  )
}

function CloneTooltip({
  slug,
  lookup,
  cloneKeyStr,
}: {
  slug: string
  lookup: DungeonLookup
  cloneKeyStr: string
}) {
  const { t, locale } = useI18n()
  const entry = lookup.cloneByKey.get(cloneKeyStr)
  if (!entry) return null
  const { enemy, clone } = entry
  const pack = clone.g != null ? lookup.packs.get(clone.g) : null
  const ind = getIndicators(slug, enemy, locale)
  // Either fragment can be absent on its own (a loner outside any patrol, or a patrol member
  // with no pack), so the separator only belongs between two fragments that both exist.
  const meta = [
    pack ? t('map.pack', { g: pack.g, n: pack.count }) : null,
    clone.patrol?.length ? t('map.patrol') : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div
      data-testid="clone-tooltip"
      className="pointer-events-none absolute top-3 left-3 max-w-72 rounded border border-ink-700 bg-ink-900/95 px-3 py-2 text-sm shadow-lg"
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold text-ink-100">{getNpcLabel(enemy, locale).name}</span>
        {ind.rank === 'boss' && <span className="text-xs text-gold-400">{t('map.boss')}</span>}
        {ind.rank === 'miniboss' && (
          <span className="text-xs text-ink-300">{t('map.miniboss')}</span>
        )}
      </div>
      <MobStats enemy={enemy} dungeon={lookup.dungeon} />
      {meta && <div className="mt-0.5 text-xs text-ink-400">{meta}</div>}
      {(ind.kick || ind.tankBuster || ind.dispel.length) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {ind.kick && <Chip color="#d64550">{t('map.toKick')}</Chip>}
          {ind.tankBuster && <Chip color="#4a90c2">{t('map.tankBuster')}</Chip>}
          {ind.dispel.map((d) => (
            <Chip key={d} color="#7f6fd0">
              {d}
            </Chip>
          ))}
        </div>
      )}
      {ind.hasTrap && (
        <div className="mt-1 text-xs text-threat-lethal">⚠ {t('map.trapDocumented')}</div>
      )}
    </div>
  )
}

function Chip({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
      style={{ color, borderColor: `${color}66`, background: `${color}1a` }}
    >
      {children}
    </span>
  )
}
