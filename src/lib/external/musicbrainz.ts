// MusicBrainz: the fallback for releases Deezer doesn't have (bootlegs, obscure or
// removed albums). Its search is often overloaded, so requests are spaced and retried.
import type {
  AlbumDetails,
  AlbumSearchInput,
  AlbumSearchResult,
  SongSearchInput,
  SongSearchResult,
} from './metadataTypes'
import { getAlbumCoverUrls } from './spotifyAlbumCovers'
import { rankMatches } from './textMatch'

type ArtistCredit = { name?: string; joinphrase?: string; artist?: { name?: string } }

type Release = {
  id: string
  title?: string
  status?: string
  date?: string
  'release-group'?: { id?: string; 'primary-type'?: string }
  'artist-credit'?: ArtistCredit[]
  media?: Array<{ 'track-count'?: number }>
}

type Recording = {
  id: string
  title?: string
  'artist-credit'?: ArtistCredit[]
  releases?: Array<{ title?: string; status?: string }>
}

type ReleaseLookup = {
  media?: Array<{ position?: number; tracks?: Array<{ title?: string; length?: number }> }>
}

const MUSICBRAINZ_BASE = 'https://musicbrainz.org/ws/2'
const MAX_ALBUMS = 25
const MAX_SONGS = 40

// MusicBrainz allows one request per second, and answers 503 when it is overloaded.
const MIN_REQUEST_SPACING_MS = 1100
const BUSY_RETRY_DELAYS_MS = [1500, 3000, 5000]

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

let nextRequestSlot = 0

const waitForRequestSlot = async () => {
  const now = Date.now()
  const slot = Math.max(now, nextRequestSlot)
  nextRequestSlot = slot + MIN_REQUEST_SPACING_MS
  if (slot > now) await sleep(slot - now)
}

const fetchJson = async <T>(path: string): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    await waitForRequestSlot()
    let response: Response
    try {
      response = await fetch(`${MUSICBRAINZ_BASE}${path}`, { headers: { Accept: 'application/json' } })
    } catch {
      throw new Error("Couldn't reach MusicBrainz. Check your connection and try again.")
    }

    if (response.ok) return (await response.json()) as T

    const isBusy = response.status === 503 || response.status === 429
    if (isBusy && attempt < BUSY_RETRY_DELAYS_MS.length) {
      await sleep(BUSY_RETRY_DELAYS_MS[attempt])
      continue
    }
    console.warn(`[musicbrainz] ${response.status} for ${path}`)
    throw new Error(
      isBusy
        ? 'MusicBrainz is busy right now. Wait a few seconds and try again.'
        : `MusicBrainz returned an error (${response.status}). Try again in a moment.`,
    )
  }
}

const toSqlDate = (partialDate: string | undefined): string | null => {
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(partialDate?.trim() ?? '')
  return match ? `${match[1]}-${match[2] ?? '01'}-${match[3] ?? '01'}` : null
}

const quote = (value: string): string => `"${value.replace(/["\\]/g, '\\$&')}"`

const toSearchQuery = (field: 'release' | 'recording', title: string, artistName: string): string => {
  const parts: string[] = []
  if (title) parts.push(`${field}:${quote(title)}`)
  if (artistName) parts.push(`artist:${quote(artistName)}`)
  return encodeURIComponent(parts.join(' AND '))
}

const joinCredit = (credit: ArtistCredit[] = []): string =>
  credit.map((entry) => (entry.name ?? entry.artist?.name ?? '') + (entry.joinphrase ?? '')).join('').trim() ||
  'Unknown Artist'

const listCredit = (credit: ArtistCredit[] = []): string[] =>
  credit.map((entry) => (entry.name ?? entry.artist?.name ?? '').trim()).filter(Boolean)

const countTracks = (release: Release): number =>
  (release.media ?? []).reduce((total, medium) => total + (medium['track-count'] ?? 0), 0)

/**
 * One release group holds every pressing of an album, including box sets that repeat the
 * tracklist on vinyl and CD. The most common track count is the standard edition; the
 * earliest release with that count represents the album.
 */
const pickStandardEdition = (editions: Release[]): Release => {
  const official = editions.filter((release) => release.status === 'Official' && countTracks(release) > 0)
  const candidates = official.length > 0 ? official : editions

  const frequency = new Map<number, number>()
  for (const release of candidates) frequency.set(countTracks(release), (frequency.get(countTracks(release)) ?? 0) + 1)

  return [...candidates].sort(
    (a, b) =>
      frequency.get(countTracks(b))! - frequency.get(countTracks(a))! ||
      countTracks(a) - countTracks(b) ||
      (a.date || '9999').localeCompare(b.date || '9999'),
  )[0]
}

export const searchMusicBrainzAlbums = async ({
  artistName,
  albumTitle,
}: AlbumSearchInput): Promise<AlbumSearchResult[]> => {
  const { releases = [] } = await fetchJson<{ releases?: Release[] }>(
    `/release?query=${toSearchQuery('release', albumTitle, artistName)}&fmt=json&limit=100`,
  )

  const groups = new Map<string, Release[]>()
  for (const release of releases) {
    const key = release['release-group']?.id ?? release.id
    groups.set(key, [...(groups.get(key) ?? []), release])
  }

  // Albums before singles and EPs, then the most reissued first, which keeps bootlegs and
  // obscure namesakes below the album people mean. rankMatches keeps this order for ties.
  const isAlbum = (editions: Release[]) => Number(editions[0]['release-group']?.['primary-type'] === 'Album')
  const ordered = [...groups.values()].sort((a, b) => isAlbum(b) - isAlbum(a) || b.length - a.length)

  const albums = ordered.map((editions): AlbumSearchResult => {
    const release = pickStandardEdition(editions)
    const credit = release['artist-credit']
    const names = listCredit(credit)
    const firstDate = editions.flatMap((edition) => edition.date || []).sort()[0]
    return {
      sourceProvider: 'musicbrainz',
      sourceAlbumId: release.id,
      title: release.title?.trim() || 'Unknown Album',
      artistName: joinCredit(credit),
      artistNames: names.length > 0 ? names : [joinCredit(credit)],
      coverUrl: null,
      releaseDate: toSqlDate(firstDate),
      totalTracks: countTracks(release),
    }
  })

  const ranked = rankMatches(albums, { artistName, title: albumTitle }, (album) => ({
    artistNames: [album.artistName, ...album.artistNames],
    title: album.title,
  })).slice(0, MAX_ALBUMS)

  const covers = await getAlbumCoverUrls(ranked.map((album) => ({ artistName: album.artistName, albumTitle: album.title })))
  return ranked.map((album, index) => ({ ...album, coverUrl: covers[index] ?? null }))
}

export const searchMusicBrainzSongs = async ({
  artistName,
  songTitle,
}: SongSearchInput): Promise<SongSearchResult[]> => {
  const { recordings = [] } = await fetchJson<{ recordings?: Recording[] }>(
    `/recording?query=${toSearchQuery('recording', songTitle, artistName)}&fmt=json&limit=60`,
  )

  const songs = recordings.map((recording): SongSearchResult => {
    const release = recording.releases?.find((entry) => entry.status === 'Official') ?? recording.releases?.[0]
    return {
      sourceProvider: 'musicbrainz',
      sourceSongId: recording.id,
      songName: recording.title?.trim() || 'Unknown Song',
      artistName: joinCredit(recording['artist-credit']),
      albumTitle: release?.title?.trim() || null,
      coverUrl: null,
    }
  })

  const ranked = rankMatches(songs, { artistName, title: songTitle }, (song) => ({
    artistNames: [song.artistName],
    title: song.songName,
  })).slice(0, MAX_SONGS)

  const covers = await getAlbumCoverUrls(
    ranked.map((song) => ({ artistName: song.artistName, albumTitle: song.albumTitle ?? '' })),
  )
  return ranked.map((song, index) => ({ ...song, coverUrl: covers[index] ?? null }))
}

export const fetchMusicBrainzAlbum = async (album: AlbumSearchResult): Promise<AlbumDetails> => {
  const { media = [] } = await fetchJson<ReleaseLookup>(
    `/release/${encodeURIComponent(album.sourceAlbumId)}?fmt=json&inc=recordings`,
  )

  const tracks = [...media]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .flatMap((medium) => medium.tracks ?? [])

  return {
    album,
    tracks: tracks.map((track, index) => ({
      trackNumber: index + 1,
      title: track.title?.trim() || 'Unknown Track',
      durationSeconds: track.length ? Math.round(track.length / 1000) : null,
    })),
  }
}
