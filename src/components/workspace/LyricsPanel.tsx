import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { AlbumTrack } from '../../lib/db/reviewsData'
import type { LyricsStatusRecord } from '../../lib/external/lyrics'
import { Button } from '../ui/Button'
import { CloseIcon, PencilIcon, QuoteIcon, RefreshIcon, UndoIcon } from '../ui/icons'
import { Menu } from '../ui/Menu'

export type LyricsEditor = {
  onSave: (text: string) => Promise<void>
  onRevert: () => Promise<void>
  /** Looks the lyrics up again. Rejects with a readable message when nothing was found. */
  onRefetch: () => Promise<void>
}

type LyricsPanelProps = {
  track: AlbumTrack | null
  /** What to show: the user's edited copy if there is one, otherwise the fetched lyrics. */
  text: string
  isEdited: boolean
  isOpen: boolean
  onClose: () => void
  /** Makes lines clickable; receives a line, or the selected part of the lyrics. */
  onQuote?: (text: string) => void
  /** Owner-only tools. Omit for a read-only panel. */
  editor?: LyricsEditor
}

/** The selected text, if the selection starts inside `container`. */
const selectionWithin = (container: HTMLElement | null) => {
  const selection = window.getSelection()
  if (!container || !selection || selection.isCollapsed || !container.contains(selection.anchorNode)) return ''
  return selection.toString().trim()
}

/** Right column of the workspace. A drawer below 1180px wide. */
export function LyricsPanel({ isOpen, onClose, ...rest }: LyricsPanelProps) {
  return (
    <aside className={`ws-panel ws-lyrics-panel${isOpen ? ' is-open' : ''}`} aria-label="Lyrics">
      {/* Keyed by track so edit mode and errors never leak from one song to the next. */}
      <LyricsContent key={rest.track?.id ?? 'none'} onClose={onClose} {...rest} />
    </aside>
  )
}

function LyricsContent({ track, text, isEdited, onClose, onQuote, editor }: Omit<LyricsPanelProps, 'isOpen'>) {
  const [editText, setEditText] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'revert' | 'refetch' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hasSelection, setHasSelection] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  const selectedLyrics = () => selectionWithin(bodyRef.current)

  useEffect(() => {
    if (!onQuote) return
    const onSelectionChange = () => setHasSelection(selectionWithin(bodyRef.current) !== '')
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [onQuote])

  const run = async (kind: 'save' | 'revert' | 'refetch', action: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    try {
      await action()
      setEditText(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const quote = (line: string) => {
    if (!onQuote) return
    // A selection inside the lyrics wins over the single line that was clicked.
    onQuote(selectedLyrics() || line)
    window.getSelection()?.removeAllRanges()
  }

  const onLineKey = (event: KeyboardEvent<HTMLDivElement>, line: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      quote(line)
    }
  }

  const isEditing = editText !== null
  const hasLyrics = text.trim().length > 0

  return (
    <>
      <header className="ws-lyrics-head">
        <h2>Lyrics</h2>
        <div className="ws-lyrics-actions">
          {track && editor && !isEditing && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setEditText(text)} disabled={busy !== null}>
                <PencilIcon size={14} /> Edit
              </Button>
              <Menu
                label="Lyrics options"
                items={[
                  { label: busy === 'refetch' ? 'Fetching…' : 'Look up lyrics again', icon: <RefreshIcon size={15} />, disabled: busy !== null, onSelect: () => void run('refetch', editor.onRefetch) },
                  ...(isEdited
                    ? [{ label: 'Revert to original', icon: <UndoIcon size={15} />, disabled: busy !== null, onSelect: () => void run('revert', editor.onRevert) }]
                    : []),
                ]}
              />
            </>
          )}
          <Button variant="ghost" size="sm" icon className="ws-drawer-toggle for-lyrics" onClick={onClose} aria-label="Close lyrics">
            <CloseIcon size={16} />
          </Button>
        </div>
      </header>

      {!track ? (
        <div className="ws-lyrics-body">
          <div className="ws-lyrics-status">
            <p className="ws-lyrics-status-title">No lyrics for the conclusion</p>
            <p className="ws-lyrics-status-detail">The conclusion is about the whole album. Pick a track to see its lyrics.</p>
          </div>
        </div>
      ) : isEditing ? (
        <div className="ws-lyrics-edit">
          <textarea
            className="textarea"
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            aria-label={`Lyrics for ${track.title}`}
            autoFocus
          />
          {error && <div className="notice notice-error">{error}</div>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => void run('save', () => editor!.onSave(editText))} disabled={busy !== null}>
              {busy === 'save' ? 'Saving…' : 'Save lyrics'}
            </Button>
            <Button size="sm" onClick={() => { setEditText(null); setError(null) }} disabled={busy !== null}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="ws-lyrics-body" ref={bodyRef}>
          {error && <div className="notice notice-error mx-2 my-2">{error}</div>}
          {!hasLyrics ? (
            <LyricsStatus
              status={track.lyricsStatus}
              onRetry={editor ? () => void run('refetch', editor.onRefetch) : undefined}
              isRetrying={busy === 'refetch'}
            />
          ) : (
            <>
              {onQuote && (
                <div className="flex min-h-9 items-center px-2 pb-2">
                  {hasSelection ? (
                    <Button
                      variant="primary"
                      size="sm"
                      // Keep the selection alive through the click.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => quote('')}
                    >
                      <QuoteIcon size={14} /> Quote selection
                    </Button>
                  ) : (
                    <p className="text-xs text-ink-3">Click a line to quote it, or select several.</p>
                  )}
                </div>
              )}
              {isEdited && <span className="chip ws-edited-tag">Edited</span>}
              {text.split('\n').map((line, index) =>
                !line.trim() ? (
                  <div key={index} className="ws-lyric-gap" />
                ) : onQuote ? (
                  <div
                    key={index}
                    role="button"
                    tabIndex={0}
                    className="ws-lyric"
                    onClick={() => quote(line.trim())}
                    onKeyDown={(event) => onLineKey(event, line.trim())}
                    title="Quote this line"
                  >
                    {line}
                    <QuoteIcon size={14} />
                  </div>
                ) : (
                  <p key={index} className="ws-lyric is-static">{line}</p>
                ),
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

const formatCheckedAt = (checkedAt: string) => {
  const date = new Date(checkedAt)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString()
}

/** Explains why a track has no lyrics: never checked, not found, instrumental, or a failed lookup. */
function LyricsStatus({ status, onRetry, isRetrying }: { status: LyricsStatusRecord | null; onRetry?: () => void; isRetrying: boolean }) {
  const checked = status ? formatCheckedAt(status.checkedAt) : null
  const checkedSuffix = checked ? ` Checked ${checked}.` : ''

  let title: string
  let detail: string
  switch (status?.status) {
    case 'not_found':
      title = 'No lyrics found'
      detail = `The lyrics databases don't have this song.${checkedSuffix}`
      break
    case 'instrumental':
      title = 'Instrumental'
      detail = `Listed as having no lyrics.${checkedSuffix}`
      break
    case 'error':
      title = "Couldn't fetch lyrics"
      detail = `${status.message ?? 'The lyrics lookup failed.'}${checkedSuffix}`
      break
    default:
      title = 'No lyrics stored'
      detail = "These lyrics haven't been looked up yet."
  }

  // Not-found and instrumental are answers, not failures, but a manual retry still helps
  // when a database has been updated since; it's tucked in the header menu for those.
  const canRetry = Boolean(onRetry) && (status?.status === 'error' || !status)

  return (
    <div className={`ws-lyrics-status${status?.status === 'error' ? ' is-error' : ''}`}>
      <p className="ws-lyrics-status-title">{title}</p>
      <p className="ws-lyrics-status-detail">{detail}</p>
      {canRetry && (
        <Button size="sm" onClick={onRetry} disabled={isRetrying}>
          <RefreshIcon size={14} /> {isRetrying ? 'Looking up…' : status ? 'Try again' : 'Look up lyrics'}
        </Button>
      )}
    </div>
  )
}
