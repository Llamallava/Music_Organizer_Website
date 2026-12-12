import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AlbumCover from '../components/AlbumCover'
import { Button } from '../components/ui/Button'
import { SearchIcon } from '../components/ui/icons'
import { PageHeader } from '../components/ui/Layout'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAsync } from '../hooks/useAsync'
import { updateTrackScoreForCurrentUser } from '../lib/db/reviewsData'
import { listSearchSongsForCurrentUser, type SearchSongRecord } from '../lib/db/searchData'
import { formatScoreFixed, parseScore, pluralize } from '../lib/format'

type Scope = 'all' | 'titles' | 'lyrics' | 'notes'
type ScoreFilter = 'any' | 'scored' | 'unscored'
type InterludeFilter = 'any' | 'only' | 'exclude'
type Sort = 'artist' | 'score-desc' | 'score-asc' | 'recent'

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'titles', label: 'Titles' },
  { value: 'lyrics', label: 'Lyrics' },
  { value: 'notes', label: 'My notes' },
]

const PAGE_SIZE = 50

const songKey = (song: SearchSongRecord) => `${song.userSavedAlbumId}:${song.trackNumber}`

type Match = { label: string; text: string } | null

/** Which part of the song matched, for the snippet under the title. Titles need no snippet. */
const findMatch = (song: SearchSongRecord, q: string, scope: Scope): Match | false => {
  const has = (text: string) => text.toLocaleLowerCase().includes(q)
  if ((scope === 'all' || scope === 'titles') && (has(song.trackTitle) || has(song.albumTitle) || has(song.artistName))) return null
  if (scope === 'all' || scope === 'notes') {
    if (has(song.notesLyrically)) return { label: 'Notes · lyrically', text: song.notesLyrically }
    if (has(song.notesSonically)) return { label: 'Notes · sonically', text: song.notesSonically }
  }
  if ((scope === 'all' || scope === 'lyrics') && has(song.lyrics)) return { label: 'Lyrics', text: song.lyrics }
  return false
}

/** A short window of `text` around the first match, with the match highlighted. */
const Snippet = ({ text, q }: { text: string; q: string }) => {
  const flat = text.replace(/\s+/g, ' ')
  const index = flat.toLocaleLowerCase().indexOf(q)
  if (index < 0) return <>{flat.slice(0, 140)}</>
  const start = Math.max(0, index - 50)
  const end = Math.min(flat.length, index + q.length + 90)
  return (
    <>
      {start > 0 && '…'}
      {flat.slice(start, index)}
      <mark>{flat.slice(index, index + q.length)}</mark>
      {flat.slice(index + q.length, end)}
      {end < flat.length && '…'}
    </>
  )
}

const compareScores = (a: number | null, b: number | null, direction: 1 | -1) => {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return (a - b) * direction
}

function SearchPage() {
  const toast = useToast()
  const songsQuery = useAsync('search-songs', listSearchSongsForCurrentUser)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const scopeParam = params.get('scope') as Scope | null
  const scope: Scope = scopeParam && SCOPES.some((s) => s.value === scopeParam) ? scopeParam : 'all'

  const [artist, setArtist] = useState('')
  const [minInput, setMinInput] = useState('')
  const [maxInput, setMaxInput] = useState('')
  const [scoreFilter, setScoreFilter] = useState<ScoreFilter>('any')
  const [interludes, setInterludes] = useState<InterludeFilter>('any')
  const [sort, setSort] = useState<Sort>('artist')
  const [visible, setVisible] = useState(PAGE_SIZE)

  const setParam = (key: string, value: string, fallback: string) => {
    setVisible(PAGE_SIZE)
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (!value || value === fallback) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }
  const resetPaging = <T,>(setter: (value: T) => void) => (value: T) => {
    setVisible(PAGE_SIZE)
    setter(value)
  }

  const songs = useMemo(() => songsQuery.data ?? [], [songsQuery.data])
  const artists = useMemo(() => [...new Set(songs.map((song) => song.artistName))].sort((a, b) => a.localeCompare(b)), [songs])

  const min = parseScore(minInput)
  const max = parseScore(maxInput)
  const rangeError =
    min.error ?? max.error ?? (min.value !== null && max.value !== null && min.value > max.value ? 'The minimum is above the maximum.' : null)

  const q = query.trim().toLocaleLowerCase()
  const isFiltering = q !== '' || artist !== '' || min.value !== null || max.value !== null || scoreFilter !== 'any' || interludes !== 'any'

  const results = useMemo(() => {
    if (!isFiltering || rangeError) return []
    const matched: { song: SearchSongRecord; match: Match }[] = []
    for (const song of songs) {
      if (artist && song.artistName !== artist) continue
      if (scoreFilter === 'scored' && song.score === null) continue
      if (scoreFilter === 'unscored' && song.score !== null) continue
      if (interludes === 'only' && !song.isInterlude) continue
      if (interludes === 'exclude' && song.isInterlude) continue
      if (min.value !== null || max.value !== null) {
        if (song.score === null) continue
        if (min.value !== null && song.score < min.value) continue
        if (max.value !== null && song.score > max.value) continue
      }
      const match = q ? findMatch(song, q, scope) : null
      if (match === false) continue
      matched.push({ song, match })
    }
    const byPosition = (a: SearchSongRecord, b: SearchSongRecord) =>
      a.artistName.localeCompare(b.artistName) || a.albumTitle.localeCompare(b.albumTitle) || a.trackNumber - b.trackNumber
    matched.sort(({ song: a }, { song: b }) => {
      if (sort === 'score-desc') return compareScores(a.score, b.score, -1) || byPosition(a, b)
      if (sort === 'score-asc') return compareScores(a.score, b.score, 1) || byPosition(a, b)
      if (sort === 'recent') return b.savedAt.localeCompare(a.savedAt) || a.trackNumber - b.trackNumber
      return byPosition(a, b)
    })
    return matched
  }, [songs, isFiltering, rangeError, artist, scoreFilter, interludes, min.value, max.value, q, scope, sort])

  const clearAll = () => {
    setParams(new URLSearchParams(), { replace: true })
    setArtist('')
    setMinInput('')
    setMaxInput('')
    setScoreFilter('any')
    setInterludes('any')
    setSort('artist')
    setVisible(PAGE_SIZE)
  }

  const onScoreSaved = (song: SearchSongRecord, score: number | null) => {
    songsQuery.setData((previous) => previous.map((item) => (songKey(item) === songKey(song) ? { ...item, score } : item)))
    toast({ message: `Saved ${song.trackTitle}: ${score === null ? 'no score' : formatScoreFixed(score)}.`, tone: 'success' })
  }

  const albumCount = useMemo(() => new Set(songs.map((song) => song.userSavedAlbumId)).size, [songs])

  return (
    <main className="page">
      <PageHeader title="Search" subtitle="Find any song by its title, its lyrics, or what you wrote about it." />

      <div className="card card-pad">
        <label className="search-input">
          <SearchIcon size={17} />
          <input
            type="search"
            className="input"
            style={{ height: 46, fontSize: 15 }}
            value={query}
            onChange={(event) => setParam('q', event.target.value, '')}
            placeholder={songs.length ? `Search ${pluralize(songs.length, 'song')}…` : 'Search your songs…'}
            aria-label="Search songs"
            autoFocus
          />
        </label>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="eyebrow mr-1">Look in</span>
          {SCOPES.map((option) => (
            <button key={option.value} type="button" className="chip" aria-pressed={scope === option.value} onClick={() => setParam('scope', option.value, 'all')}>
              {option.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="field">
            <span className="field-label">Artist</span>
            <select className="select" value={artist} onChange={(event) => resetPaging(setArtist)(event.target.value)}>
              <option value="">All artists</option>
              {artists.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <div className="field">
            <span className="field-label" id="score-range-label">Score range</span>
            <div className="flex items-center gap-2" role="group" aria-labelledby="score-range-label">
              <input className="input" inputMode="decimal" value={minInput} onChange={(event) => resetPaging(setMinInput)(event.target.value)} placeholder="0" aria-label="Minimum score" />
              <span className="text-ink-4">–</span>
              <input className="input" inputMode="decimal" value={maxInput} onChange={(event) => resetPaging(setMaxInput)(event.target.value)} placeholder="10" aria-label="Maximum score" />
            </div>
          </div>
          <label className="field">
            <span className="field-label">Scored</span>
            <select className="select" value={scoreFilter} onChange={(event) => resetPaging(setScoreFilter)(event.target.value as ScoreFilter)}>
              <option value="any">Scored or not</option>
              <option value="scored">Scored only</option>
              <option value="unscored">Not scored yet</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Interludes</span>
            <select className="select" value={interludes} onChange={(event) => resetPaging(setInterludes)(event.target.value as InterludeFilter)}>
              <option value="any">Include interludes</option>
              <option value="exclude">Hide interludes</option>
              <option value="only">Only interludes</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Sort</span>
            <select className="select" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="artist">Artist, album, track</option>
              <option value="score-desc">Highest score</option>
              <option value="score-asc">Lowest score</option>
              <option value="recent">Recently added</option>
            </select>
          </label>
        </div>
        {rangeError && <p className="field-error mt-2">{rangeError}</p>}
      </div>

      <div className="mt-8">
        {songsQuery.isLoading && <LoadingState label="Loading your songs…" />}
        {songsQuery.error && <ErrorState title="Couldn't load your songs" message={songsQuery.error} onRetry={songsQuery.reload} />}

        {songsQuery.data && songs.length === 0 && (
          <EmptyState title="Nothing to search yet">Add an album to your library and its songs will show up here.</EmptyState>
        )}

        {songsQuery.data && songs.length > 0 && !isFiltering && (
          <EmptyState icon={<SearchIcon size={22} />} title={`${pluralize(songs.length, 'song')} across ${pluralize(albumCount, 'album')}`}>
            Type to search, or use the filters to browse — for example, every song you scored 9 or higher.
          </EmptyState>
        )}

        {isFiltering && !rangeError && songsQuery.data && songs.length > 0 && (
          <>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm text-ink-3">{pluralize(results.length, 'result')}</p>
              <Button variant="ghost" size="sm" onClick={clearAll}>Clear search</Button>
            </div>
            {results.length === 0 ? (
              <EmptyState title="No songs match">Try fewer filters or a different word.</EmptyState>
            ) : (
              <div className="flex flex-col gap-1">
                {results.slice(0, visible).map(({ song, match }) => (
                  <ResultRow key={songKey(song)} song={song} snippet={match && q ? <><span className="result-snippet-label">{match.label}</span><Snippet text={match.text} q={q} /></> : null} onScoreSaved={onScoreSaved} />
                ))}
              </div>
            )}
            {visible < results.length && (
              <div className="mt-6 flex justify-center">
                <Button onClick={() => setVisible((count) => count + PAGE_SIZE)}>
                  Show more ({pluralize(results.length - visible, 'song')} left)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}

function ResultRow({ song, snippet, onScoreSaved }: { song: SearchSongRecord; snippet: ReactNode; onScoreSaved: (song: SearchSongRecord, score: number | null) => void }) {
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = () => {
    setInput(song.score === null ? '' : String(song.score))
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    const parsed = parseScore(input)
    if (parsed.error) {
      setError(parsed.error)
      return
    }
    setSaving(true)
    try {
      await updateTrackScoreForCurrentUser({
        userSavedAlbumId: song.userSavedAlbumId,
        trackNumber: song.trackNumber,
        isInterlude: song.isInterlude,
        score: parsed.value,
      })
      setEditing(false)
      onScoreSaved(song, parsed.value)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save score.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="result-row">
      <AlbumCover src={song.coverUrl} alt="" title={song.albumTitle} />
      <div className="min-w-0">
        <Link to={`/reviews/${song.userSavedAlbumId}?track=${song.trackNumber}`} className="result-link result-title block">
          {song.trackTitle}
          {song.isInterlude && <span className="ml-2 text-xs font-normal text-ink-4">interlude</span>}
        </Link>
        <p className="result-sub">{song.artistName} · {song.albumTitle} · Track {song.trackNumber}</p>
        {snippet && <p className="result-snippet">{snippet}</p>}
      </div>
      <div className="result-controls">
        {editing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <input
              className="input"
              style={{ width: 70, height: 32, textAlign: 'center', fontFamily: 'var(--font-mono)' }}
              inputMode="decimal"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setEditing(false) }}
              aria-label={`Score for ${song.trackTitle}`}
              aria-invalid={error ? true : undefined}
              title={error ?? undefined}
              autoFocus
            />
            <Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
          </form>
        ) : (
          <button type="button" className="score-pill" style={{ cursor: 'pointer' }} onClick={start} title="Change score">
            {song.score === null ? '–' : formatScoreFixed(song.score)}
          </button>
        )}
      </div>
      {editing && error && <p className="field-error col-span-3 -mt-2 text-right">{error}</p>}
    </div>
  )
}

export default SearchPage
