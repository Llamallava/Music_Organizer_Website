import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Reorder } from 'framer-motion'
import AlbumCover from '../components/AlbumCover'
import { CustomStatDialog } from '../components/customStats/CustomStatDialog'
import { EntryDialog } from '../components/customStats/EntryDialog'
import { FriendHeader } from '../components/FriendHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { PencilIcon, PlusIcon, TrashIcon } from '../components/ui/icons'
import { PageHeader } from '../components/ui/Layout'
import { Menu } from '../components/ui/Menu'
import { SortableItem } from '../components/ui/SortableItem'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAsync } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useFriend } from '../hooks/useFriend'
import {
  applyOrder,
  ENTRY_TYPES,
  entryDetail,
  entryHeading,
  entryHref,
  entryTime,
  fitToSize,
  orderOf,
  stepEntry,
  type CustomStat,
  type CustomStatEntry,
  type EntryType,
  type StatOrder,
} from '../lib/customStats'
import { deleteCustomStat, getCustomStatForCurrentUser, getCustomStatForUser, removeCustomStatEntry, saveCustomStatOrder } from '../lib/db/customStatsData'
import { getArtistImageUrls } from '../lib/external/spotifyArtistImages'
import { pluralize } from '../lib/format'
import { friendReviewLink, ownReviewLink, type ReviewLinker } from '../lib/statRows'

function CustomStatPage() {
  const { friendUserId, customStatId = '' } = useParams()
  return friendUserId ? <FriendCustomStat friendUserId={friendUserId} statId={customStatId} /> : <OwnCustomStat statId={customStatId} />
}

const statSubtitle = (stat: CustomStat) => `${ENTRY_TYPES[stat.entryType].plural} · ${stat.ranked.length} of ${stat.size} ranked`

const useArtistImages = (stat: CustomStat | null | undefined) => {
  const names = stat?.entryType === 'artist' ? [...new Set([...stat.ranked, ...stat.bench].map((entry) => entry.artistName))].sort() : []
  return useAsync(names.length ? `artist-images:${names.join('|')}` : null, () => getArtistImageUrls(names), { keepPrevious: true }).data
}

// ---------------------------------------------------------------------------
// Your own stat
// ---------------------------------------------------------------------------

function OwnCustomStat({ statId }: { statId: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const stat = useAsync(`custom-stat:${statId}`, () => getCustomStatForCurrentUser(statId))
  const [dialog, setDialog] = useState<'add' | 'edit' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const data = stat.data
  useDocumentTitle(data?.name)

  const changeOrder = (order: StatOrder) => {
    stat.setData((current) => current && applyOrder(current, order))
    saveCustomStatOrder(statId, order).catch((error: unknown) => {
      toast({ message: error instanceof Error ? error.message : "Couldn't save the new order.", tone: 'error' })
      stat.reload()
    })
  }

  return (
    <div className="na-page">
      <main className="na-content">
        {stat.error && !data && <ErrorState title="Couldn't load this stat" message={stat.error} onRetry={stat.reload} />}
        {stat.isLoading && <LoadingState />}
        {data === null && (
          <EmptyState title="Stat not found" action={<ButtonLink to="/stats" variant="primary">Back to your stats</ButtonLink>}>
            It may have been deleted.
          </EmptyState>
        )}
        {data && (
          <>
            <PageHeader
              eyebrow="Custom stat"
              title={data.name}
              subtitle={statSubtitle(data)}
              actions={
                <>
                  <Button variant="primary" onClick={() => setDialog('add')}><PlusIcon size={16} /> Add entry</Button>
                  <Menu
                    label={`Options for ${data.name}`}
                    triggerVariant="secondary"
                    triggerSize="md"
                    items={[
                      { label: 'Edit stat…', icon: <PencilIcon size={15} />, onSelect: () => setDialog('edit') },
                      { type: 'separator' },
                      { label: 'Delete stat…', icon: <TrashIcon size={15} />, danger: true, onSelect: () => setConfirmDelete(true) },
                    ]}
                  />
                </>
              }
            />

            {data.ranked.length + data.bench.length === 0 ? (
              <EmptyState title="Nothing ranked yet">Add your first entry, then drag entries into order.</EmptyState>
            ) : (
              <EditableList stat={data} onOrderChange={changeOrder} onEntriesChanged={stat.reload} />
            )}

            {dialog === 'add' && (
              <EntryDialog stat={data} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); stat.reload() }} />
            )}
            {dialog === 'edit' && (
              <CustomStatDialog stat={data} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); stat.reload() }} />
            )}
            <ConfirmDialog
              open={confirmDelete}
              onClose={() => setConfirmDelete(false)}
              title="Delete this stat?"
              description={
                <>
                  Deletes <strong className="text-ink">{data.name}</strong> and its {pluralize(data.ranked.length + data.bench.length, 'entry', 'entries')},
                  including the bench. This can't be undone.
                </>
              }
              confirmLabel="Delete stat"
              onConfirm={async () => {
                await deleteCustomStat(data.id)
                toast({ message: `Deleted "${data.name}".` })
                navigate('/stats', { replace: true })
              }}
            />
          </>
        )}
      </main>
    </div>
  )
}

/** Marks where the ranking ends and the bench begins within the one draggable list. */
const BENCH_DIVIDER = 'bench-divider'

const flatten = ({ ranked, bench }: StatOrder) => [...ranked, BENCH_DIVIDER, ...bench]
const unflatten = (values: string[]): StatOrder => {
  const divider = values.indexOf(BENCH_DIVIDER)
  return { ranked: values.slice(0, divider), bench: values.slice(divider + 1) }
}

function EditableList({ stat, onOrderChange, onEntriesChanged }: { stat: CustomStat; onOrderChange: (order: StatOrder) => void; onEntriesChanged: () => void }) {
  const images = useArtistImages(stat)
  const [editing, setEditing] = useState<CustomStatEntry | null>(null)
  const [removing, setRemoving] = useState<CustomStatEntry | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // The order while a drag is under way; it's only saved on release.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null)
  const latest = useRef<string[] | null>(null)

  const byId = new Map([...stat.ranked, ...stat.bench].map((entry) => [entry.id, entry]))
  const values = dragOrder ?? flatten(orderOf(stat))
  const dividerIndex = values.indexOf(BENCH_DIVIDER)

  const drop = () => {
    if (latest.current) onOrderChange(fitToSize(unflatten(latest.current), stat.size))
    latest.current = null
    setDragOrder(null)
  }

  const step = (entry: CustomStatEntry, direction: -1 | 1) => {
    const before = orderOf(stat)
    const after = stepEntry(before, entry.id, direction, stat.size)
    if (after === before) return
    onOrderChange(after)
    const rank = after.ranked.indexOf(entry.id)
    setAnnouncement(rank === -1 ? `${entryHeading(entry)} is on the bench` : `${entryHeading(entry)} is number ${rank + 1}`)
  }

  return (
    <>
      <Reorder.Group
        axis="y"
        values={values}
        onReorder={(next) => {
          latest.current = next
          setDragOrder(next)
        }}
        className="na-card list-none p-3"
      >
        {values.map((value, index) => {
          if (value === BENCH_DIVIDER) {
            return (
              <Reorder.Item key={value} value={value} dragListener={false} className="bench-divider">
                <span className="na-col-label">Bench</span>
                <span>
                  {dividerIndex === values.length - 1
                    ? 'Drag an entry below this line to take it out of the ranking.'
                    : 'Not ranked. Only you can see these.'}
                </span>
              </Reorder.Item>
            )
          }
          const entry = byId.get(value)
          if (!entry) return null
          const rank = index < dividerIndex && index < stat.size ? index + 1 : null
          return (
            <SortableItem key={value} value={value} label={entryHeading(entry)} onDrop={drop} onStep={(direction) => step(entry, direction)} className={`entry-row${rank === null ? ' is-benched' : ''}`}>
              <EntryContent entry={entry} entryType={stat.entryType} rank={rank} images={images} link={ownReviewLink} linkArtists />
              <Menu
                label={`Options for ${entryHeading(entry)}`}
                items={[
                  { label: 'Edit…', icon: <PencilIcon size={15} />, onSelect: () => setEditing(entry) },
                  { label: 'Remove…', icon: <TrashIcon size={15} />, danger: true, onSelect: () => setRemoving(entry) },
                ]}
              />
            </SortableItem>
          )
        })}
      </Reorder.Group>
      <p className="sr-only" aria-live="polite">{announcement}</p>

      {editing && <EntryDialog stat={stat} entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onEntriesChanged() }} />}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove this entry?"
        description={<>Takes <strong className="text-ink">{removing && entryHeading(removing)}</strong> off {stat.name}, along with its note.</>}
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removing) return
          await removeCustomStatEntry(stat.id, removing.id)
          onEntriesChanged()
        }}
      />
    </>
  )
}

function EntryContent({
  entry,
  entryType,
  rank,
  images,
  link,
  linkArtists,
}: {
  entry: CustomStatEntry
  entryType: EntryType
  rank: number | null
  images: Map<string, string | null> | undefined
  link: ReviewLinker
  linkArtists: boolean
}) {
  const isArtist = entryType === 'artist'
  const href = entryHref(entry, link, linkArtists)
  const detail = entryDetail(entry, entryType)
  const time = entryTime(entry)
  const heading: ReactNode = entryHeading(entry)

  return (
    <>
      <span className="na-list-rank entry-rank">{rank === null ? '–' : String(rank).padStart(2, '0')}</span>
      <span className={`na-list-thumb${isArtist ? ' is-round' : ''}`}>
        <AlbumCover src={isArtist ? (images?.get(entry.artistName) ?? null) : entry.coverUrl} alt="" title={entry.title} round={isArtist} />
      </span>
      <div className="min-w-0 flex-1">
        {href ? <Link to={href} className="na-list-title block hover:underline">{heading}</Link> : <p className="na-list-title">{heading}</p>}
        {detail && <p className="na-list-sub">{detail}</p>}
        {time && <p className="entry-time">{time}</p>}
        {entry.note && <p className="entry-note">{entry.note}</p>}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// A friend's stat (read-only)
// ---------------------------------------------------------------------------

function FriendCustomStat({ friendUserId, statId }: { friendUserId: string; statId: string }) {
  const friend = useFriend(friendUserId)
  const stat = useAsync(friend.data ? `custom-stat:${friendUserId}:${statId}` : null, () => getCustomStatForUser(friendUserId, statId))
  const data = stat.data
  const images = useArtistImages(data)
  useDocumentTitle(data?.name)

  return (
    <div className="na-page">
      <main className="na-content">
        {friend.error && <ErrorState message={friend.error} onRetry={friend.reload} />}
        {(friend.isLoading || stat.isLoading) && <LoadingState />}
        {friend.data === null && (
          <EmptyState title="Not in your friends list" action={<ButtonLink to="/friends" variant="primary">Go to friends</ButtonLink>}>
            You can only see stats for people you've added as friends.
          </EmptyState>
        )}
        {friend.data && (
          <>
            <FriendHeader friend={friend.data} />
            {stat.error && <ErrorState title="Couldn't load this stat" message={stat.error} onRetry={stat.reload} />}
            {data === null && (
              <EmptyState title="Stat not found" action={<ButtonLink to={`/friends/${friendUserId}/stats`} variant="primary">Back to their stats</ButtonLink>}>
                It may have been deleted.
              </EmptyState>
            )}
            {data && (
              <>
                <h2 className="na-section-title">{data.name}</h2>
                <p className="page-subtitle mb-4">{statSubtitle(data)}</p>
                {data.ranked.length === 0 ? (
                  <EmptyState title="Nothing ranked yet" />
                ) : (
                  <ol className="na-card list-none p-3">
                    {data.ranked.map((entry, index) => (
                      <li key={entry.id} className="entry-row">
                        <EntryContent entry={entry} entryType={data.entryType} rank={index + 1} images={images} link={friendReviewLink(friendUserId)} linkArtists={false} />
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default CustomStatPage
