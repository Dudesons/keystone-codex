// ABOUTME: The frame of a dialog centred over the map: a dimmed backdrop, and Escape or a press outside
// ABOUTME: to dismiss it. The arrival offers and the import list share it, so both answer alike.

import type { ReactNode } from 'react'

interface Props {
  /** The id of the dialog's own heading, which names it. */
  titleId: string
  /** Escape and a press on the backdrop: the dialog's own way of saying no. */
  onDismiss?: () => void
  children: ReactNode
}

export default function DialogFrame({ titleId, onDismiss, children }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onDismiss?.()
      }}
    >
      {/* A backdrop, not a button: it carries no label and is not a control in its own right.
          `fixed`, not `absolute`: the container carries padding so the card never touches the edge
          of a small screen, and an absolute backdrop would resolve against that padding box —
          leaving an undimmed strip along the bottom. */}
      <div
        data-dialog-backdrop
        className="fixed inset-0 bg-ink-950/70"
        onClick={() => onDismiss?.()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-gold-500/40 bg-ink-900 p-4 shadow-2xl"
      >
        {children}
      </div>
    </div>
  )
}
