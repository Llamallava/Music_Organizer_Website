import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlbumCard, AlbumGrid, AlbumGridSkeleton } from '../components/album/AlbumCard'
import { LibraryToolbar } from '../components/album/LibraryToolbar'
import { sortAndFilterLibrary, useLibraryParams } from '../components/album/libraryView'
import AlbumCover from '../components/AlbumCover'
import { LibraryTabs } from '../components/LibraryTabs'
import { RecommendDialog, type RecommendItem } from '../components/RecommendDialog'
import { ButtonLink } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ArrowRightIcon, DiscIcon, ImageIcon, PlusIcon, RefreshIcon, SendIcon, TrashIcon } from '../components/ui/icons'
import { EmptyState, ErrorState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAuth } from '../contexts/auth'
import { useBackground } from '../contexts/background'
import { useAsync } from '../hooks/useAsync'
import { listEntriesLostWithAlbum } from '../lib/db/customStatsData'
import { setHomeBackgroundForCurrentUser } from '../lib/db/profileData'
import {
  listLibraryForCurrentUser,
  removeAlbumForCurrentUser,
  resetAlbumDataForCurrentUser,
  type LibraryAlbum,
} from '../lib/db/reviewsData'
import { pluralize } from '../lib/format'

const reviewHref =(album: Pick<LibraryAlbum, 'userSavedAlbumId'>, track?: number | 'conclusion' | null) =>
  `/reviews/${album.userSavedAlbumId}${track ? `?track=${track}` : ''}`

/** The album to suggest picking back up: the most recently touched unfinished review. */
const pickContinueAlbum = (albums: LibraryAlbum[]) => {
  const byActivity = [...albums].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
  return (
    byActivity.find((album) => album.status === 'in-progress') ??
    byActivity.find((album) => album.status === 'not-started') ??
    byActivity[0] ??
    null
  )
}

function LibraryHero({ album, recent }: { album: LibraryAlbum; recent: LibraryAlbum[] }) {
  const background = useBackground()
  const hasCustomBackground = background.activeLayer !== null

  const { eyebrow, cta, href } =
    album.status === 'finished'
      ? { eyebrow: 'Recently finished', cta: 'Open review', href: reviewHref(album) }
      : album.status === 'in-progress'
        ? {
            eyebrow: 'Continue reviewing',
            cta: album.nextTrackNumber ? `Continue at track ${album.nextTrackNumber}` : 'Write the conclusion',
            href: reviewHref(album, album.nextTrackNumber ?? 'conclusion'),
          }
        : { eyebrow: 'Up next', cta: 'Start reviewing', href: reviewHref(album) }

  const progressText =
    album.status === 'finished'
      ? `Album score ${album.conclusionScore?.toFixed(1)} · ${album.scoredTrackCount} of ${album.totalTracks} tracks scored`
      : `${album.scoredTrackCount} of ${album.totalTracks} tracks scored`

  return (
    <section className="hero">
      {hasCustomBackground ? (
        ([0, 1] as const).map((index) => (
          <div
            key={index}
            className="hero-bg"
            style={{
              backgroundImage: background.layers[index] ? `url("${background.layers[index]}")` : undefined,
              opacity: background.activeLayer === index ? 0.75 : 0,
            }}
          />
        ))
      ) : (
        <div className="hero-bg" style={{ backgroundImage: album.coverUrl ? `url("${album.coverUrl}")` : undefined, opacity: 0.7 }} />
      )}

      <div className="hero-inner">
        <Link to={href} className="hero-cover" aria-label={`${cta}: ${album.title}`}>
          <AlbumCover src={album.coverUrl} alt="" title={album.title} loading="eager" />
        </Link>
        <div className="min-w-0">
          <p className="eyebrow" style={{ color: 'var(--color-ink-2)' }}>{eyebrow}</p>
          <h2 className="hero-title">{album.title}</h2>
          <p className="hero-artist">{album.artistName}</p>
          {album.totalTracks > 0 && (
            <div className="hero-progress">
              <div className={`progress${album.status === 'finished' ? ' is-complete' : ''}`}>
                <span style={{ width: `${album.status === 'finished' ? 100 : (album.scoredTrackCount / album.totalTracks) * 100}%` }} />
              </div>
              <p className="mt-2 text-sm text-ink-2">{progressText}</p>
            </div>
          )}
          <div className="hero-actions">
            <ButtonLink to={href} variant="primary" size="lg">
              {cta}
              <ArrowRightIcon size={16} />
            </ButtonLink>
          </div>
          {recent.length > 0 && (
            <div className="hero-recent" aria-label="Recently active">
              <span className="eyebrow mr-1">Recent</span>
              {recent.map((item) => (
                <Link key={item.userSavedAlbumId} to={reviewHref(item)} title={`${item.title} — ${item.artistName}`}>
                  <AlbumCover src={item.coverUrl} alt={item.title} title={item.title} loading="eager" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function LibraryPage() {
  const { user } = useAuth()
  const toast = useToast()
  const background = useBackground()
  const library = useAsync(user ? `library:${user.id}` : null, listLibraryForCurrentUser)
  const params = useLibraryParams()

  const [recommendItem, setRecommendItem] = useState<RecommendItem | null>(null)
  const [pendingRemove, setPendingRemove] = useState<LibraryAlbum | null>(null)
  const [pendingReset, setPendingReset] = useState<LibraryAlbum | null>(null)

  // Custom stats that would lose entries along with the album being removed.
  const lostEntries = useAsync(pendingRemove ? `lost-entries:${pendingRemove.userSavedAlbumId}` : null, () => listEntriesLostWithAlbum(pendingRemove?.userSavedAlbumId ?? ''))
  const lostCount = lostEntries.data?.reduce((sum, stat) => sum + stat.entryCount, 0) ?? 0

  const albums = useMemo(() => library.data ?? [], [library.data])
  const visible = useMemo(
    () => sortAndFilterLibrary(albums, { query: params.query, sort: params.sort, status: params.status }),
    [albums, params.query, params.sort, params.status],
  )
  const continueAlbum = useMemo(() => pickContinueAlbum(albums), [albums])
  const recent = useMemo(
    () =>
      [...albums]
        .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
        .filter((album) => album.userSavedAlbumId !== continueAlbum?.userSavedAlbumId)
        .slice(0, 6),
    [albums, continueAlbum],
  )

  const togglePinned = async (album: LibraryAlbum) => {
    const isPinned = background.pinnedUrl !== null && background.pinnedUrl === album.coverUrl
    try {
      await setHomeBackgroundForCurrentUser(isPinned ? null : album.coverUrl)
      background.refresh()
      toast({ message: isPinned ? 'Background unpinned.' : `"${album.title}" is now your library background.`, tone: 'success' })
    } catch (error) {
      toast({ message: error instanceof Error ? error.message : 'Could not update background.', tone: 'error' })
    }
  }

  const filtersActive = params.query !== '' || params.status !== 'all'

  return (
    <main className="page">
      {library.error && !library.data && (
        <ErrorState title="Couldn't load your library" message={library.error} onRetry={library.reload} />
      )}

      {library.isLoading && (
        <>
          <div className="skeleton" style={{ height: 300, borderRadius: 24 }} />
          <div className="mt-10"><AlbumGridSkeleton /></div>
        </>
      )}

      {library.data && albums.length === 0 && (
        <div className="hero grid place-items-center">
          <EmptyState
            icon={<DiscIcon size={22} />}
            title="Your library is empty"
            action={
              <ButtonLink to="/reviews/add" variant="primary" size="lg">
                <PlusIcon size={16} /> Add your first album
              </ButtonLink>
            }
          >
            Search for an album, add it to your library, then write about it one track at a time.
          </EmptyState>
        </div>
      )}

      {library.data && continueAlbum && <LibraryHero album={continueAlbum} recent={recent} />}

      {library.data && albums.length > 0 && (
        <>
          <div className="mt-10 mb-6 flex flex-wrap items-center gap-3">
            <LibraryTabs />
            <p className="text-sm text-ink-3">
              {filtersActive ? `${visible.length} of ${pluralize(albums.length, 'album')}` : pluralize(albums.length, 'album')}
            </p>
            <LibraryToolbar {...params} />
          </div>

          {visible.length === 0 ? (
            <EmptyState title="No albums match">Try a different filter or search term.</EmptyState>
          ) : (
            <AlbumGrid>
              {visible.map((album, index) => (
                <AlbumCard
                  key={album.userSavedAlbumId}
                  album={{ ...album, id: album.userSavedAlbumId }}
                  to={reviewHref(album)}
                  eager={index < 12}
                  highlighted={background.pinnedUrl !== null && background.pinnedUrl === album.coverUrl}
                  menuItems={[
                    {
                      label: 'Recommend to a friend',
                      icon: <SendIcon size={15} />,
                      onSelect: () => setRecommendItem({ type: 'album', title: album.title, artistName: album.artistName, coverUrl: album.coverUrl }),
                    },
                    {
                      label: background.pinnedUrl !== null && background.pinnedUrl === album.coverUrl ? 'Unpin library background' : 'Pin as library background',
                      icon: <ImageIcon size={15} />,
                      disabled: !album.coverUrl,
                      onSelect: () => void togglePinned(album),
                    },
                    { type: 'separator' },
                    { label: 'Reset review…', icon: <RefreshIcon size={15} />, danger: true, onSelect: () => setPendingReset(album) },
                    { label: 'Remove from library…', icon: <TrashIcon size={15} />, danger: true, onSelect: () => setPendingRemove(album) },
                  ]}
                />
              ))}
            </AlbumGrid>
          )}
        </>
      )}

      <RecommendDialog item={recommendItem} onClose={() => setRecommendItem(null)} />

      <ConfirmDialog
        open={pendingReset !== null}
        onClose={() => setPendingReset(null)}
        title="Reset this review?"
        description={
          <>
            Deletes every note, score and lyrics edit for <strong className="text-ink">{pendingReset?.title}</strong>. The album stays in your
            library. This can't be undone.
          </>
        }
        confirmLabel="Reset review"
        requireText={pendingReset?.title}
        onConfirm={async () => {
          if (!pendingReset) return
          await resetAlbumDataForCurrentUser(pendingReset.userSavedAlbumId)
          library.reload()
          toast({ message: `Reset your review of "${pendingReset.title}".` })
        }}
      />

      <ConfirmDialog
        open={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        title="Remove from library?"
        description={
          <>
            Removes <strong className="text-ink">{pendingRemove?.title}</strong> and everything you've written about it. This can't be undone.
            {lostEntries.error && ' Any custom stat entries that depend on it are removed too.'}
            {lostCount > 0 && (
              <span className="mt-2 block">
                It also takes {pluralize(lostCount, 'entry', 'entries')} off your custom stats:{' '}
                <strong className="text-ink">{lostEntries.data?.map((stat) => stat.statName).join(', ')}</strong>.
              </span>
            )}
          </>
        }
        confirmLabel="Remove album"
        requireText={pendingRemove?.title}
        onConfirm={async () => {
          if (!pendingRemove) return
          const removed = pendingRemove
          await removeAlbumForCurrentUser(removed.userSavedAlbumId)
          library.setData((current) => current.filter((album) => album.userSavedAlbumId !== removed.userSavedAlbumId))
          toast({ message: `Removed "${removed.title}".` })
        }}
      />
    </main>
  )
}

export default LibraryPage
