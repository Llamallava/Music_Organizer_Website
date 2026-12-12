import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlbumGrid, AlbumGridSkeleton } from '../components/album/AlbumCard'
import AlbumCover from '../components/AlbumCover'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { ArrowRightIcon, CheckIcon, PlusIcon, SearchIcon } from '../components/ui/icons'
import { PageHeader } from '../components/ui/Layout'
import { EmptyState, ErrorState, Spinner } from '../components/ui/States'
import { useAsync } from '../hooks/useAsync'
import { listSavedAlbumsForCurrentUser, saveAlbumForCurrentUser } from '../lib/db/reviewsData'
import { fetchAlbumTracksWithLyrics, searchAlbums, type AlbumSearchResult } from '../lib/external/musicMetadata'
import { pluralize, releaseYear } from '../lib/format'

const RESULTS_STEP = 12

function AddAlbumPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // The submitted search lives in the URL, so Back and reload return to the same results.
  const submittedArtist = params.get('artist') ?? ''
  const submittedAlbum = params.get('album') ?? ''
  const hasQuery = Boolean(submittedArtist.trim() || submittedAlbum.trim())

  const [artist, setArtist] = useState(submittedArtist)
  const [albumTitle, setAlbumTitle] = useState(submittedAlbum)
  const [formError, setFormError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(RESULTS_STEP)
  const [saving, setSaving] = useState<AlbumSearchResult | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const search = useAsync(hasQuery ? `album-search:${submittedArtist}\u0000${submittedAlbum}` : null, () =>
    searchAlbums({ artistName: submittedArtist, albumTitle: submittedAlbum }),
  )
  const library = useAsync('saved-albums', listSavedAlbumsForCurrentUser)
  const savedIdBySource = useMemo(
    () => new Map((library.data ?? []).map((album) => [album.sourceAlbumId, album.userSavedAlbumId])),
    [library.data],
  )

  const results = search.data ?? []
  const selected = results.find((album) => album.sourceAlbumId === selectedId) ?? null
  const selectedSavedId = selected ? savedIdBySource.get(selected.sourceAlbumId) : undefined

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!artist.trim() && !albumTitle.trim()) {
      setFormError('Enter an artist, an album title, or both.')
      return
    }
    setFormError(null)
    setSelectedId(null)
    setVisibleCount(RESULTS_STEP)
    const next = new URLSearchParams()
    if (artist.trim()) next.set('artist', artist.trim())
    if (albumTitle.trim()) next.set('album', albumTitle.trim())
    setParams(next, { replace: true })
    // Same query again: fetch fresh results rather than doing nothing.
    if (next.get('artist') === (submittedArtist || null) && next.get('album') === (submittedAlbum || null)) search.reload()
  }

  const addToLibrary = async (album: AlbumSearchResult) => {
    setSaving(album)
    setSaveError(null)
    try {
      const tracks = await fetchAlbumTracksWithLyrics(album.sourceAlbumId, album.artistName, album.artistNames)
      if (tracks.length === 0) throw new Error("MusicBrainz doesn't list any tracks for this release. Try another version of the album.")
      const userSavedAlbumId = await saveAlbumForCurrentUser({
        sourceProvider: album.sourceProvider,
        sourceAlbumId: album.sourceAlbumId,
        title: album.title,
        artistName: album.artistName,
        coverUrl: album.coverUrl,
        releaseDate: album.releaseDate,
        metadata: { artists: album.artistNames },
        tracks,
      })
      navigate(`/reviews/${userSavedAlbumId}`, { replace: true })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not add this album.')
    }
  }

  return (
    <main className="page">
      <PageHeader title="Add an album" subtitle="Search MusicBrainz, pick the right release, and start reviewing." />

      <form onSubmit={onSubmit} className="card card-pad" noValidate>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="field">
            <span className="field-label">Artist</span>
            <input className="input" value={artist} onChange={(event) => setArtist(event.target.value)} placeholder="e.g. Radiohead" autoFocus={!hasQuery} />
          </label>
          <label className="field">
            <span className="field-label">Album</span>
            <input className="input" value={albumTitle} onChange={(event) => setAlbumTitle(event.target.value)} placeholder="e.g. In Rainbows" />
          </label>
          <Button type="submit" variant="primary" disabled={search.isLoading}>
            <SearchIcon size={16} /> {search.isLoading ? 'Searching…' : 'Search'}
          </Button>
        </div>
        {formError && <p className="field-error mt-2">{formError}</p>}
      </form>

      <div className="mt-8">
        {search.isLoading && <AlbumGridSkeleton count={8} />}

        {search.error && <ErrorState title="Search failed" message={search.error} onRetry={search.reload} />}

        {search.data && results.length === 0 && (
          <EmptyState title="No albums found">Check the spelling, or search with just the artist or just the album title.</EmptyState>
        )}

        {results.length > 0 && (
          <>
            <p className="mb-4 text-sm text-ink-3">
              {pluralize(results.length, 'result')}. Pick the release you listened to.
            </p>
            <AlbumGrid>
              {results.slice(0, visibleCount).map((album, index) => {
                const isSelected = album.sourceAlbumId === selectedId
                const inLibrary = savedIdBySource.has(album.sourceAlbumId)
                const year = releaseYear(album.releaseDate)
                return (
                  <button
                    key={album.sourceAlbumId}
                    type="button"
                    className={`pick-card${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(isSelected ? null : album.sourceAlbumId)}
                  >
                    <div className="relative">
                      <AlbumCover src={album.coverUrl} alt="" title={album.title} className="cover-halo" loading={index < 8 ? 'eager' : 'lazy'} />
                      {isSelected && (
                        <span className="pick-card-check"><CheckIcon size={15} /></span>
                      )}
                      {inLibrary && <span className="pick-card-badge">In library</span>}
                    </div>
                    <p className="album-card-title">{album.title}</p>
                    <p className="album-card-sub">
                      {album.artistName}
                      {year && ` · ${year}`}
                    </p>
                    <p className="album-card-sub">{album.totalTracks > 0 ? pluralize(album.totalTracks, 'track') : 'Track count unknown'}</p>
                  </button>
                )
              })}
            </AlbumGrid>
            {visibleCount < results.length && (
              <div className="mt-8 flex justify-center">
                <Button onClick={() => setVisibleCount((count) => count + RESULTS_STEP)}>Show more results</Button>
              </div>
            )}
          </>
        )}

        {!hasQuery && (
          <EmptyState icon={<SearchIcon size={22} />} title="Find an album to review">
            Albums come from MusicBrainz. Tracklists and lyrics are fetched when you add one.
          </EmptyState>
        )}
      </div>

      {selected && (
        <div className="action-bar" role="region" aria-label="Selected album">
          <AlbumCover src={selected.coverUrl} alt="" title={selected.title} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{selected.title}</p>
            <p className="truncate text-sm text-ink-3">{selected.artistName}</p>
          </div>
          {selectedSavedId ? (
            <Button variant="primary" onClick={() => navigate(`/reviews/${selectedSavedId}`)}>
              Open review <ArrowRightIcon size={16} />
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void addToLibrary(selected)}>
              <PlusIcon size={16} /> Add to library
            </Button>
          )}
        </div>
      )}

      <Dialog
        open={saving !== null}
        onClose={() => setSaving(null)}
        busy={saveError === null}
        title={saveError ? "Couldn't add this album" : 'Adding to your library'}
        maxWidth={380}
        actions={saveError ? <Button onClick={() => setSaving(null)}>Close</Button> : undefined}
      >
        {saving && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-40">
              <AlbumCover src={saving.coverUrl} alt="" title={saving.title} className="cover-halo" />
            </div>
            <div>
              <p className="font-semibold text-ink">{saving.title}</p>
              <p className="text-sm text-ink-3">{saving.artistName}</p>
            </div>
            {saveError ? (
              <div className="notice notice-error w-full text-left">{saveError}</div>
            ) : (
              <div className="flex items-center gap-3 text-sm text-ink-3">
                <Spinner /> Fetching the tracklist and lyrics. This can take a little while.
              </div>
            )}
          </div>
        )}
      </Dialog>
    </main>
  )
}

export default AddAlbumPage
