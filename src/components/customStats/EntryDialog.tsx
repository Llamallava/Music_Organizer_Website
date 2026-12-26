import { useMemo, useState, type FormEvent } from 'react'
import { useAsync } from '../../hooks/useAsync'
import { ENTRY_TYPES, MAX_LABEL, MAX_NOTE, type CustomStat, type CustomStatEntry } from '../../lib/customStats'
import { addCustomStatEntry, listLibraryItemsForCurrentUser, updateCustomStatEntry, type EntryDetails, type LibraryItem } from '../../lib/db/customStatsData'
import { formatTimestamp, parseTimestamp } from '../../lib/format'
import AlbumCover from '../AlbumCover'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { SearchIcon } from '../ui/icons'
import { Spinner } from '../ui/States'
import { useToast } from '../ui/toast'

const MAX_RESULTS = 50

type EntryDialogProps = {
  stat: Pick<CustomStat, 'id' | 'name' | 'entryType'>
  /** The entry to edit; leave out to add one. */
  entry?: CustomStatEntry
  onClose: () => void
  onSaved: () => void
}

/** Adds or edits an entry. Render it only while it's open, so each opening starts fresh. */
export function EntryDialog({ stat, entry, onClose, onSaved }: EntryDialogProps) {
  const toast = useToast()
  const isMoment = stat.entryType === 'moment'
  const [item, setItem] = useState<LibraryItem | null>(null)
  const [label, setLabel] = useState(entry?.label ?? '')
  const [start, setStart] = useState(entry?.startSeconds == null ? '' : formatTimestamp(entry.startSeconds))
  const [end, setEnd] = useState(entry?.endSeconds == null ? '' : formatTimestamp(entry.endSeconds))
  const [note, setNote] = useState(entry?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const picking = !entry && !item
  const subject = item ?? (entry && { title: entry.title, subtitle: entry.userSavedAlbumId ? entry.artistName : '', coverUrl: entry.coverUrl })

  const readDetails = (): EntryDetails | string => {
    if (!isMoment) return { label: null, startSeconds: null, endSeconds: null, note: note.trim() }
    const startSeconds = parseTimestamp(start)
    const endSeconds = parseTimestamp(end)
    if (!label.trim()) return 'Give this moment a name.'
    if (startSeconds === null) return 'Enter a start time like 2:14.'
    if (endSeconds === null) return 'Enter an end time like 2:41.'
    if (endSeconds <= startSeconds) return 'The end time has to be after the start time.'
    return { label: label.trim(), startSeconds, endSeconds, note: note.trim() }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const details = readDetails()
    if (typeof details === 'string') return setError(details)

    setBusy(true)
    setError(null)
    try {
      if (entry) {
        await updateCustomStatEntry(stat.id, entry.id, details)
      } else if (item) {
        const { benched } = await addCustomStatEntry(stat.id, item, details)
        const added = details.label ?? item.title
        toast({ message: benched ? `${stat.name} is full, so "${added}" is on the bench.` : `Added "${added}" to ${stat.name}.`, tone: 'success' })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={busy}
      maxWidth={500}
      title={entry ? 'Edit entry' : `Add to ${stat.name}`}
      description={picking ? `Pick ${/^[aeiou]/.test(ENTRY_TYPES[stat.entryType].pick) ? 'an' : 'a'} ${ENTRY_TYPES[stat.entryType].pick} from your library.` : undefined}
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          {!picking && (
            <Button variant="primary" type="submit" form="custom-stat-entry-form" disabled={busy}>
              {busy ? 'Saving…' : entry ? 'Save' : 'Add'}
            </Button>
          )}
        </>
      }
    >
      {picking && <LibraryPicker entryType={stat.entryType} onPick={setItem} />}

      {!picking && subject && (
        <form id="custom-stat-entry-form" className="flex flex-col gap-3.5" onSubmit={(event) => void save(event)} noValidate>
          <div className="flex items-center gap-3 rounded-xl border border-edge bg-surface-2/70 p-3">
            {stat.entryType !== 'artist' && (
              <div className="w-12 shrink-0"><AlbumCover src={subject.coverUrl} alt="" title={subject.title} /></div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{subject.title}</p>
              {subject.subtitle && <p className="truncate text-sm text-ink-3">{subject.subtitle}</p>}
            </div>
            {!entry && <Button size="sm" variant="ghost" onClick={() => setItem(null)} disabled={busy}>Change</Button>}
          </div>

          {isMoment && (
            <>
              <label className="field">
                <span className="field-label">Name</span>
                <input className="input" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={MAX_LABEL} placeholder="Main riff" autoComplete="off" autoFocus />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="field">
                  <span className="field-label">Starts at</span>
                  <input className="input font-mono" value={start} onChange={(event) => setStart(event.target.value)} placeholder="2:14" autoComplete="off" />
                </label>
                <label className="field">
                  <span className="field-label">Ends at</span>
                  <input className="input font-mono" value={end} onChange={(event) => setEnd(event.target.value)} placeholder="2:41" autoComplete="off" />
                </label>
              </div>
            </>
          )}

          <label className="field">
            <span className="field-label">Note (optional)</span>
            <textarea className="textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value)} maxLength={MAX_NOTE} placeholder="Why it's on the list" autoFocus={!isMoment} />
            <span className="field-hint">Friends can read this while the entry is ranked.</span>
          </label>
        </form>
      )}
      {error && <div className="notice notice-error" role="alert">{error}</div>}
    </Dialog>
  )
}

function LibraryPicker({ entryType, onPick }: { entryType: CustomStat['entryType']; onPick: (item: LibraryItem) => void }) {
  const items = useAsync(`custom-stat-items:${entryType}`, () => listLibraryItemsForCurrentUser(entryType))
  const [query, setQuery] = useState('')

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return (items.data ?? []).filter((item) => {
      const text = `${item.title} ${item.subtitle}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })
  }, [items.data, query])

  const { pick, plural } = ENTRY_TYPES[entryType]

  return (
    <>
      <div className="search-input">
        <SearchIcon />
        <input className="input w-full" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search your library`} aria-label={`Search for ${/^[aeiou]/.test(pick) ? 'an' : 'a'} ${pick}`} />
      </div>

      {items.isLoading && <div className="flex justify-center py-6"><Spinner /></div>}
      {items.error && <div className="notice notice-error">{items.error}</div>}
      {items.data && matches.length === 0 && (
        <p className="py-4 text-center text-sm text-ink-3">
          {items.data.length === 0 ? 'Your library is empty. Add an album first.' : 'Nothing in your library matches.'}
        </p>
      )}
      {matches.length > 0 && (
        <ul className="pick-list" aria-label={plural}>
          {matches.slice(0, MAX_RESULTS).map((item) => (
            <li key={item.id}>
              <button type="button" className="pick-list-item" onClick={() => onPick(item)}>
                {entryType !== 'artist' && (
                  <span className="na-list-thumb"><AlbumCover src={item.coverUrl} alt="" title={item.title} /></span>
                )}
                <span className="min-w-0">
                  <span className="na-list-title block">{item.title}</span>
                  {item.subtitle && <span className="na-list-sub block">{item.subtitle}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {matches.length > MAX_RESULTS && (
        <p className="text-xs text-ink-3">Showing {MAX_RESULTS} of {matches.length.toLocaleString()}. Search to narrow it down.</p>
      )}
    </>
  )
}
