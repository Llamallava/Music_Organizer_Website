import { useEffect, useRef, useState, type FormEvent } from 'react'
import AlbumCover from '../components/AlbumCover'
import { RecommendDialog, type RecommendItem } from '../components/RecommendDialog'
import { Button, ButtonLink } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { CheckIcon, HeadphonesIcon, PlusIcon, SearchIcon, SendIcon } from '../components/ui/icons'
import { PageHeader, Segmented } from '../components/ui/Layout'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAsync } from '../hooks/useAsync'
import {
  addToListenSongForCurrentUser,
  listReceivedRecommendationsForCurrentUser,
  listToListenSongsForCurrentUser,
  removeReceivedRecommendationForCurrentUser,
  removeToListenSongForCurrentUser,
  type RecommendationType,
} from '../lib/db/toListenData'
import { formatRelativeTime, getDisplayName } from '../lib/format'

type Entry = {
  kind: 'mine' | 'from-friend'
  id: string
  title: string
  artistName: string
  type: RecommendationType
  createdAt: string
  from?: string
}

const UNDO_MS = 6000

const loadEntries = async (): Promise<Entry[]> => {
  const [songs, recommendations] = await Promise.all([listToListenSongsForCurrentUser(), listReceivedRecommendationsForCurrentUser()])
  return [
    ...recommendations.map((rec): Entry => ({
      kind: 'from-friend',
      id: rec.id,
      title: rec.songName,
      artistName: rec.artistName,
      type: rec.recommendationType,
      createdAt: rec.createdAt,
      from: getDisplayName(rec.senderUsername, rec.senderFriendCode ?? 'a friend'),
    })),
    ...songs.map((song): Entry => ({ kind: 'mine', id: song.id, title: song.songName, artistName: song.artistName, type: 'song', createdAt: song.createdAt })),
  ]
}

const findHref = (entry: Pick<Entry, 'title' | 'artistName'>) =>
  `/reviews/add?${new URLSearchParams({ artist: entry.artistName, album: entry.title }).toString()}`

function ToListenPage() {
  const toast = useToast()
  const entries = useAsync('to-listen', loadEntries)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [recommendItem, setRecommendItem] = useState<RecommendItem | null>(null)
  // Deletes wait a few seconds so "Undo" can cancel them; any still waiting run when you leave.
  const pendingDeletes = useRef(new Map<string, { timer: number; run: () => Promise<void> }>())

  useEffect(() => {
    const pending = pendingDeletes.current
    return () => {
      for (const { timer, run } of pending.values()) {
        window.clearTimeout(timer)
        void run()
      }
      pending.clear()
    }
  }, [])

  const markListened = (entry: Entry) => {
    entries.setData((list) => list.filter((item) => item.id !== entry.id))
    const run = async () => {
      pendingDeletes.current.delete(entry.id)
      try {
        if (entry.kind === 'mine') await removeToListenSongForCurrentUser(entry.id)
        else await removeReceivedRecommendationForCurrentUser(entry.id)
      } catch (error) {
        entries.setData((list) => [entry, ...list])
        toast({ message: error instanceof Error ? error.message : `Couldn't remove "${entry.title}".`, tone: 'error' })
      }
    }
    const timer = window.setTimeout(() => void run(), UNDO_MS)
    pendingDeletes.current.set(entry.id, { timer, run })
    toast({
      message: `Marked "${entry.title}" as listened.`,
      duration: UNDO_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          const pending = pendingDeletes.current.get(entry.id)
          if (!pending) return
          window.clearTimeout(pending.timer)
          pendingDeletes.current.delete(entry.id)
          entries.setData((list) => [entry, ...list])
        },
      },
    })
  }

  const all = [...(entries.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const fromFriends = all.filter((entry) => entry.kind === 'from-friend')
  const mine = all.filter((entry) => entry.kind === 'mine')

  return (
    <main className="page page-narrow">
      <PageHeader
        title="To-Listen"
        subtitle="Songs and albums waiting for you, including what friends sent."
        actions={
          <Button variant="primary" onClick={() => setIsAddOpen(true)}>
            <PlusIcon size={16} /> Add
          </Button>
        }
      />

      {entries.error && <ErrorState title="Couldn't load your list" message={entries.error} onRetry={entries.reload} />}
      {entries.isLoading && <LoadingState />}

      {entries.data && all.length === 0 && (
        <EmptyState
          icon={<HeadphonesIcon size={22} />}
          title="Nothing queued"
          action={<Button variant="primary" onClick={() => setIsAddOpen(true)}><PlusIcon size={16} /> Add something</Button>}
        >
          Save songs and albums you want to hear. Recommendations from friends show up here too.
        </EmptyState>
      )}

      {fromFriends.length > 0 && (
        <EntrySection title="From friends" entries={fromFriends} onListened={markListened} />
      )}
      {mine.length > 0 && (
        <EntrySection title="Your list" entries={mine} onListened={markListened} />
      )}

      <AddDialog
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onAdded={(entry) => {
          entries.setData((list) => [entry, ...list])
          toast({ message: `Added "${entry.title}".`, tone: 'success' })
        }}
        onSend={(item) => {
          setIsAddOpen(false)
          setRecommendItem(item)
        }}
      />
      <RecommendDialog item={recommendItem} onClose={() => setRecommendItem(null)} />
    </main>
  )
}

function EntrySection({ title, entries, onListened }: { title: string; entries: Entry[]; onListened: (entry: Entry) => void }) {
  return (
    <section className="mb-10">
      <h2 className="eyebrow mb-3">{title} · {entries.length}</h2>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id} className="list-row">
            <div className="w-12 shrink-0">
              <AlbumCover src={null} alt="" title={entry.title} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{entry.title}</p>
              <p className="truncate text-sm text-ink-3">
                {entry.artistName}
                {entry.type === 'album' && ' · Album'}
                {entry.from && <> · from <span className="text-ink-2">{entry.from}</span></>}
                {' · '}
                {formatRelativeTime(entry.createdAt)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <ButtonLink to={findHref(entry)} variant="ghost" size="sm" title="Find it and add it to your library">
                <SearchIcon size={15} /> <span className="hidden sm:inline">Find</span>
              </ButtonLink>
              <Button size="sm" onClick={() => onListened(entry)}>
                <CheckIcon size={15} /> Listened
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AddDialog({
  open,
  onClose,
  onAdded,
  onSend,
}: {
  open: boolean
  onClose: () => void
  onAdded: (entry: Entry) => void
  onSend: (item: RecommendItem) => void
}) {
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [type, setType] = useState<RecommendationType>('song')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = title.trim() !== '' && artist.trim() !== ''

  const reset = () => {
    setTitle('')
    setArtist('')
    setType('song')
    setError(null)
  }

  const close = () => {
    reset()
    onClose()
  }

  const add = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!ready) return
    setBusy(true)
    setError(null)
    try {
      const song = await addToListenSongForCurrentUser({ songName: title, artistName: artist })
      onAdded({ kind: 'mine', id: song.id, title: song.songName, artistName: song.artistName, type: 'song', createdAt: song.createdAt })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add this.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      busy={busy}
      title="Add to To-Listen"
      actions={
        <>
          <Button
            onClick={() => {
              onSend({ type, title: title.trim(), artistName: artist.trim() })
              reset()
            }}
            disabled={!ready || busy}
          >
            <SendIcon size={15} /> Send to a friend
          </Button>
          <Button variant="primary" onClick={() => void add()} disabled={!ready || busy}>
            {busy ? 'Adding…' : 'Add to my list'}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-3" onSubmit={(event) => void add(event)}>
        <Segmented
          label="What is it?"
          value={type}
          onChange={setType}
          options={[
            { value: 'song', label: 'Song' },
            { value: 'album', label: 'Album' },
          ]}
        />
        <label className="field">
          <span className="field-label">{type === 'album' ? 'Album' : 'Song'} title</span>
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Artist</span>
          <input className="input" value={artist} onChange={(event) => setArtist(event.target.value)} />
        </label>
        {/* Lets Enter submit from either field. */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      {error && <div className="notice notice-error">{error}</div>}
    </Dialog>
  )
}

export default ToListenPage
