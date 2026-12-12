import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { AlbumCard, AlbumGrid, AlbumGridSkeleton } from '../components/album/AlbumCard'
import { LibraryToolbar } from '../components/album/LibraryToolbar'
import { sortAndFilterLibrary, useLibraryParams } from '../components/album/libraryView'
import { FriendHeader } from '../components/FriendHeader'
import { ButtonLink } from '../components/ui/Button'
import { DiscIcon } from '../components/ui/icons'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useAsync } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { friendName, useFriend } from '../hooks/useFriend'
import { listLibraryForUser } from '../lib/db/reviewsData'
import { pluralize } from '../lib/format'

function FriendLibraryPage() {
  const { friendUserId = '' } = useParams()
  const friend = useFriend(friendUserId)
  const library = useAsync(friend.data ? `library:${friendUserId}` : null, () => listLibraryForUser(friendUserId))
  const params = useLibraryParams()
  useDocumentTitle(friend.data ? friendName(friend.data) : null)

  const albums = useMemo(() => library.data ?? [], [library.data])
  const visible = useMemo(
    () => sortAndFilterLibrary(albums, { query: params.query, sort: params.sort, status: params.status }),
    [albums, params.query, params.sort, params.status],
  )

  if (friend.error) return <main className="page"><ErrorState message={friend.error} onRetry={friend.reload} /></main>
  if (friend.isLoading) return <main className="page"><LoadingState /></main>
  if (!friend.data) {
    return (
      <main className="page">
        <EmptyState title="Not in your friends list" action={<ButtonLink to="/friends" variant="primary">Go to friends</ButtonLink>}>
          You can only see libraries of people you've added as friends.
        </EmptyState>
      </main>
    )
  }

  const name = friendName(friend.data)
  const filtersActive = params.query !== '' || params.status !== 'all'

  return (
    <main className="page">
      <FriendHeader friend={friend.data} />

      {library.error && <ErrorState title={`Couldn't load ${name}'s library`} message={library.error} onRetry={library.reload} />}
      {library.isLoading && <AlbumGridSkeleton />}

      {library.data && albums.length === 0 && (
        <EmptyState icon={<DiscIcon size={22} />} title="Nothing here yet">{name} hasn't added any albums.</EmptyState>
      )}

      {library.data && albums.length > 0 && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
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
                  to={`/friends/${friendUserId}/reviews/${album.userSavedAlbumId}`}
                  eager={index < 12}
                />
              ))}
            </AlbumGrid>
          )}
        </>
      )}
    </main>
  )
}

export default FriendLibraryPage
