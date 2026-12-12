import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlbumGridSkeleton } from '../components/album/AlbumCard'
import AlbumCover from '../components/AlbumCover'
import { LibraryTabs } from '../components/LibraryTabs'
import { ButtonLink } from '../components/ui/Button'
import { PlusIcon, SearchIcon, UsersIcon } from '../components/ui/icons'
import { EmptyState, ErrorState } from '../components/ui/States'
import { useAsync } from '../hooks/useAsync'
import { listSavedAlbumsForCurrentUser } from '../lib/db/reviewsData'
import { getArtistImageUrls } from '../lib/external/spotifyArtistImages'
import { pluralize } from '../lib/format'

type ArtistEntry = { name: string; albumCount: number; fallbackCover: string | null }

function ArtistsPage() {
  const albums = useAsync('saved-albums', listSavedAlbumsForCurrentUser)
  const [query, setQuery] = useState('')

  const artists = useMemo<ArtistEntry[]>(() => {
    const byName = new Map<string, ArtistEntry>()
    for (const album of albums.data ?? []) {
      for (const name of album.artistNames) {
        const entry = byName.get(name) ?? { name, albumCount: 0, fallbackCover: album.coverUrl }
        entry.albumCount += 1
        entry.fallbackCover ??= album.coverUrl
        byName.set(name, entry)
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [albums.data])

  const names = artists.map((artist) => artist.name)
  const images = useAsync(names.length ? `artist-images:${names.join('|')}` : null, () => getArtistImageUrls(names))

  const q = query.trim().toLocaleLowerCase()
  const visible = q ? artists.filter((artist) => artist.name.toLocaleLowerCase().includes(q)) : artists

  return (
    <main className="page">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <LibraryTabs />
        {albums.data && <p className="text-sm text-ink-3">{pluralize(artists.length, 'artist')}</p>}
        <div className="toolbar flex-1 justify-end">
          <label className="search-input min-w-[200px] flex-1 sm:max-w-[320px]">
            <SearchIcon size={16} />
            <input type="search" className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter artists" aria-label="Filter artists" />
          </label>
        </div>
      </div>

      {albums.error && <ErrorState title="Couldn't load your artists" message={albums.error} onRetry={albums.reload} />}
      {albums.isLoading && <AlbumGridSkeleton />}

      {albums.data && artists.length === 0 && (
        <EmptyState
          icon={<UsersIcon size={22} />}
          title="No artists yet"
          action={<ButtonLink to="/reviews/add" variant="primary"><PlusIcon size={16} /> Add an album</ButtonLink>}
        >
          Artists appear here as you add their albums.
        </EmptyState>
      )}

      {albums.data && artists.length > 0 && visible.length === 0 && <EmptyState title="No artists match">Try a different spelling.</EmptyState>}

      {visible.length > 0 && (
        <section className="album-grid">
          {visible.map((artist) => {
            // Until (or unless) a photo arrives, show one of their covers rather than a blank square.
            const photo = images.data?.get(artist.name)
            return (
              <Link key={artist.name} to={`/artists/${encodeURIComponent(artist.name)}`} className="album-card-link text-center">
                <AlbumCover src={photo ?? artist.fallbackCover} alt="" title={artist.name} round className="cover-halo" />
                <p className="album-card-title">{artist.name}</p>
                <p className="album-card-sub">{pluralize(artist.albumCount, 'album')}</p>
              </Link>
            )
          })}
        </section>
      )}
    </main>
  )
}

export default ArtistsPage
