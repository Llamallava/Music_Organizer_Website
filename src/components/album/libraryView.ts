import { useSearchParams } from 'react-router-dom'
import type { LibraryAlbum, ReviewStatus } from '../../lib/db/reviewsData'

export type LibrarySort = 'activity' | 'added' | 'score' | 'title' | 'artist' | 'year'
export type LibraryStatusFilter = 'all' | ReviewStatus

export const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: 'activity', label: 'Recently reviewed' },
  { value: 'added', label: 'Recently added' },
  { value: 'score', label: 'Album score' },
  { value: 'title', label: 'Title (A–Z)' },
  { value: 'artist', label: 'Artist (A–Z)' },
  { value: 'year', label: 'Release year' },
]

export const STATUS_OPTIONS: { value: LibraryStatusFilter; label: string }[] = [
  { value: 'all', label: 'All albums' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'finished', label: 'Finished' },
  { value: 'not-started', label: 'Not started' },
]

const compareNullableDesc = (a: number | null, b: number | null) => {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return b - a
}

export const sortAndFilterLibrary = (
  albums: LibraryAlbum[],
  { query, sort, status }: { query: string; sort: LibrarySort; status: LibraryStatusFilter },
) => {
  const q = query.trim().toLocaleLowerCase()
  const filtered = albums.filter((album) => {
    if (status !== 'all' && album.status !== status) return false
    if (!q) return true
    return album.title.toLocaleLowerCase().includes(q) || album.artistNames.some((name) => name.toLocaleLowerCase().includes(q))
  })

  const byTitle = (a: LibraryAlbum, b: LibraryAlbum) => a.title.localeCompare(b.title)
  const sorted = [...filtered]
  switch (sort) {
    case 'activity':
      sorted.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
      break
    case 'added':
      sorted.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      break
    case 'score':
      sorted.sort((a, b) => compareNullableDesc(a.conclusionScore, b.conclusionScore) || compareNullableDesc(a.trackAverage, b.trackAverage) || byTitle(a, b))
      break
    case 'title':
      sorted.sort(byTitle)
      break
    case 'artist':
      sorted.sort((a, b) => a.artistName.localeCompare(b.artistName) || (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''))
      break
    case 'year':
      sorted.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || byTitle(a, b))
      break
  }
  return sorted
}

/** Library view state lives in the URL so Back and reloads keep your place. */
export function useLibraryParams(defaultSort: LibrarySort = 'activity') {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const sortParam = params.get('sort') as LibrarySort | null
  const sort = sortParam && SORT_OPTIONS.some((o) => o.value === sortParam) ? sortParam : defaultSort
  const statusParam = params.get('status') as LibraryStatusFilter | null
  const status = statusParam && STATUS_OPTIONS.some((o) => o.value === statusParam) ? statusParam : 'all'

  const update = (key: string, value: string, defaultValue: string) => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (!value || value === defaultValue) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }

  return {
    query,
    sort,
    status,
    setQuery: (value: string) => update('q', value, ''),
    setSort: (value: LibrarySort) => update('sort', value, defaultSort),
    setStatus: (value: LibraryStatusFilter) => update('status', value, 'all'),
  }
}

export type LibraryParams = ReturnType<typeof useLibraryParams>
