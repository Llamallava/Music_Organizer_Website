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
import { fetchAlbumForSaving, fetchReleaseDate, searchAlbums, type AlbumSearchResult } from '../lib/external/musicMetadata'
import { normalize } from '../lib/external/textMatch'
import { pluralize, releaseYear } from '../lib/format'

const RESULTS_STEP = 12

const nameKey = (artistName: string, title: string) => `${normalize(artistName)}|${normalize(title)}`

function AddAlbumPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // The submitted search lives in the URL, so Back and reload return to the same results.
  const submittedArtist = params.get('artist') ?? ''
  const submittedAlbum = params.get('album') ?? ''
  const onlyMusicBrainz = params.get('source') === 'musicbrainz'
  const hasQuery = Boolean(submittedArtist.trim() || submittedAlbum.trim())

  const [artist, setArtist] = useState(submittedArtist)
  const [albumTitle, setAlbumTitle] = useState(submittedAlbum)
  const [formError, setFormError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(RESULTS_STEP)
  const [saving, setSaving] = useState<AlbumSearchResult | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  // Set once the album in `saving` has been added; the dialog then offers where to go next.
  const [addedId, setAddedId] = useState<string | null>(null)

  const search = useAsync(hasQuery ? `album-search:${onlyMusicBrainz}:${submittedArtist}\u0000${submittedAlbum}` : null, () =>
    searchAlbums({ artistName: submittedArtist, albumTitle: submittedAlbum }, onlyMusicBrainz ? 'musicbrainz' : undefined),
  )
  const library = useAsync('saved-albums', listSavedAlbumsForCurrentUser)
  // Albums saved from another provider or edition have a different source id, so names are checked too.
  const saved = useMemo(() => {
    const bySourceId = new Map<string, string>()
    const byName = new Map<string, string>()
    for (const album of library.data ?? []) {
      bySourceId.set(album.sourceAlbumId, album.userSavedAlbumId)
      for (const artist of [album.artistName, ...album.artistNames]) {
        byName.set(nameKey(artist, album.title), album.userSavedAlbumId)
      }
    }
    return { bySourceId, byName }
  }, [library.data])
  const findSavedId = (album: AlbumSearchResult) =>
    saved.bySourceId.get(album.sourceAlbumId) ?? saved.byName.get(nameKey(album.artistName, album.title))

  const results = search.data ?? []
  const selected = results.find((album) => album.sourceAlbumId === selectedId) ?? null
  const selectedSavedId = selected ? findSavedId(selected) : undefined
  const isSameNameOnly = selected !== null && selectedSavedId !== undefined && !saved.bySourceId.has(selected.sourceAlbumId)
  const selectedDate = useAsync(selected ? `release-date:${selected.sourceProvider}:${selected.sourceAlbumId}` : null, () =>
    selected ? fetchReleaseDate(selected) : Promise.resolve(null),
  )
  const selectedYear = releaseYear(selectedDate.data)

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
    if (!onlyMusicBrainz && next.get('artist') === (submittedArtist || null) && next.get('album') === (submittedAlbum || null)) search.reload()
  }

  const searchMusicBrainz = () => {
    setSelectedId(null)
    setVisibleCount(RESULTS_STEP)
    const next = new URLSearchParams(params)
    next.set('source', 'musicbrainz')
    setParams(next, { replace: true })
  }

  const addToLibrary = async (album: AlbumSearchResult) => {
    setSaving(album)
    setSaveError(null)
    setAddedId(null)
    try {
      setAddedId(await saveAlbumForCurrentUser(await fetchAlbumForSaving(album)))
      // Refresh the "In library" badges behind the dialog.
      library.reload()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not add this album.')
    }
  }

  const closeSaveDialog = () => {
    setSaving(null)
    if (addedId) setSelectedId(null)
  }

  return (
    <main className="page">
      <PageHeader title="Add an album" subtitle="Search for an album, pick the right release, and start reviewing." />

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
                const inLibrary = findSavedId(album) !== undefined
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

        {search.data && results.some((album) => album.sourceProvider === 'deezer') && (
          <p className="mt-8 text-center text-sm text-ink-3">
            Not seeing it? MusicBrainz lists more rare and older releases, but can be slow.{' '}
            <button type="button" className="font-semibold text-ink underline" onClick={searchMusicBrainz}>
              Search MusicBrainz
            </button>
          </p>
        )}

        {!hasQuery && (
          <EmptyState icon={<SearchIcon size={22} />} title="Find an album to review" />
        )}
      </div>

      {selected && (
        <div className="action-bar flex-wrap sm:flex-nowrap" role="region" aria-label="Selected album">
          <AlbumCover src={selected.coverUrl} alt="" title={selected.title} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{selected.title}</p>
            <p className="truncate text-sm text-ink-3">
              {selected.artistName}
              {selectedYear && ` · ${selectedYear}`}
            </p>
          </div>
          {selectedSavedId ? (
            <div className={isSameNameOnly ? 'flex w-full flex-wrap justify-end gap-2 sm:w-auto' : undefined}>
              {isSameNameOnly && <Button onClick={() => void addToLibrary(selected)}>Add as a separate album</Button>}
              <Button variant="primary" onClick={() => navigate(`/reviews/${selectedSavedId}`)}>
                Open review <ArrowRightIcon size={16} />
              </Button>
            </div>
          ) : (
            <Button variant="primary" onClick={() => void addToLibrary(selected)}>
              <PlusIcon size={16} /> Add to library
            </Button>
          )}
        </div>
      )}

      <Dialog
        open={saving !== null}
        onClose={closeSaveDialog}
        busy={saveError === null && addedId === null}
        title={saveError ? "Couldn't add this album" : addedId ? 'Added to your library' : 'Adding to your library'}
        maxWidth={380}
        actions={
          saveError ? (
            <Button onClick={closeSaveDialog}>Close</Button>
          ) : addedId ? (
            <>
              <Button onClick={closeSaveDialog}>Stay</Button>
              <Button variant="primary" onClick={() => navigate(`/reviews/${addedId}`, { replace: true })}>
                Go to album <ArrowRightIcon size={16} />
              </Button>
            </>
          ) : undefined
        }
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
            ) : !addedId ? (
              <div className="flex items-center gap-3 text-sm text-ink-3">
                <Spinner /> Fetching the tracklist and lyrics. This can take a little while.
              </div>
            ) : null}
          </div>
        )}
      </Dialog>
    </main>
  )
}

export default AddAlbumPage
