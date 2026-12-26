// Deezer catalogue: the main source for albums, tracklists and covers.
// Called through the `deezer` Edge Function because Deezer sends no CORS headers.
import type {
  AlbumDetails,
  AlbumSearchInput,
  AlbumSearchResult,
  SongSearchInput,
  SongSearchResult,
} from './metadataTypes'
import { normalize, rankMatches } from './textMatch'

type DeezerAlbum = {
  id: number
  title?: string
  cover_big?: string
  cover_xl?: string
  nb_tracks?: number
  record_type?: string
  explicit_lyrics?: boolean
  artist?: { name?: string }
}

type DeezerTrack = {
  id: number
  title?: string
  duration?: number
  disk_number?: number
  track_position?: number
  explicit_lyrics?: boolean
  artist?: { name?: string }
  album?: { title?: string; cover_medium?: string; cover_big?: string }
}

type DeezerAlbumDetails = DeezerAlbum & {
  release_date?: string
  contributors?: Array<{ name?: string; role?: string }>
  tracks?: { data?: DeezerTrack[] }
}

type DeezerRequest =
  | { action: 'searchAlbums' | 'searchTracks'; query: string }
  | { action: 'album'; id: string }

const MAX_ALBUMS = 25
const MAX_SONGS = 40

const callDeezer = async <T>(body: DeezerRequest): Promise<T> => {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!supabaseUrl || !anonKey) throw new Error('Missing Supabase environment variables.')

  let response: Response
  try {
    response = await fetch(new URL('/functions/v1/deezer', supabaseUrl), {
      method: 'POST',
      headers: { Authorization: `Bearer ${anonKey}`, apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error("Couldn't reach the music catalogue. Check your connection and try again.")
  }

  if (!response.ok) {
    console.warn(`[deezer] ${response.status} for ${body.action}`)
    if (response.status === 429) throw new Error('Deezer is busy right now. Wait a few seconds and try again.')
    if (response.status === 404 && body.action === 'album') {
      throw new Error("Deezer doesn't have this album any more. Try another version.")
    }
    throw new Error(`Deezer returned an error (${response.status}). Try again in a moment.`)
  }
  return (await response.json()) as T
}

const toQuery = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join(' ')

/** Clean and explicit versions are separate entries. Keep one per key, explicit if there is one. */
const preferExplicit = <T extends { explicit_lyrics?: boolean }>(items: T[], getKey: (item: T) => string): T[] => {
  const byKey = new Map<string, T>()
  for (const item of items) {
    const key = getKey(item)
    const kept = byKey.get(key)
    if (!kept || (item.explicit_lyrics && !kept.explicit_lyrics)) byKey.set(key, item)
  }
  return [...byKey.values()]
}

const isFullAlbum = (album: DeezerAlbum) => album.record_type !== 'single' && album.record_type !== 'ep'

const toAlbumResult = (album: DeezerAlbum): AlbumSearchResult => {
  const artistName = album.artist?.name?.trim() || 'Unknown Artist'
  return {
    sourceProvider: 'deezer',
    sourceAlbumId: String(album.id),
    title: album.title?.trim() || 'Unknown Album',
    artistName,
    artistNames: [artistName],
    coverUrl: album.cover_xl || album.cover_big || null,
    releaseDate: null, // Only the full album lookup has it.
    totalTracks: album.nb_tracks ?? 0,
  }
}

export const searchDeezerAlbums = async ({ artistName, albumTitle }: AlbumSearchInput): Promise<AlbumSearchResult[]> => {
  const { data = [] } = await callDeezer<{ data?: DeezerAlbum[] }>({
    action: 'searchAlbums',
    query: toQuery(artistName, albumTitle),
  })

  const unique = preferExplicit(data, (album) =>
    [normalize(album.artist?.name ?? ''), album.title?.trim().toLowerCase(), album.nb_tracks].join('|'),
  )
  // Albums before singles and EPs; rankMatches keeps this order between equal matches.
  const albumsFirst = [...unique.filter(isFullAlbum), ...unique.filter((album) => !isFullAlbum(album))]

  return rankMatches(albumsFirst.map(toAlbumResult), { artistName, title: albumTitle }, (album) => album).slice(0, MAX_ALBUMS)
}

export const searchDeezerSongs = async ({ artistName, songTitle }: SongSearchInput): Promise<SongSearchResult[]> => {
  const { data = [] } = await callDeezer<{ data?: DeezerTrack[] }>({
    action: 'searchTracks',
    query: toQuery(artistName, songTitle),
  })

  const songs = preferExplicit(data, (track) =>
    [track.artist?.name, track.title, track.album?.title].map((part) => normalize(part ?? '')).join('|'),
  ).map((track): SongSearchResult => ({
    sourceProvider: 'deezer',
    sourceSongId: String(track.id),
    songName: track.title?.trim() || 'Unknown Song',
    artistName: track.artist?.name?.trim() || 'Unknown Artist',
    albumTitle: track.album?.title?.trim() || null,
    coverUrl: track.album?.cover_big || track.album?.cover_medium || null,
  }))

  return rankMatches(songs, { artistName, title: songTitle }, (song) => ({
    artistNames: [song.artistName],
    title: song.songName,
  })).slice(0, MAX_SONGS)
}

export const fetchDeezerAlbum = async (album: AlbumSearchResult): Promise<AlbumDetails> => {
  const details = await callDeezer<DeezerAlbumDetails>({ action: 'album', id: album.sourceAlbumId })

  const mainArtists = (details.contributors ?? [])
    .filter((contributor) => contributor.role === 'Main')
    .flatMap((contributor) => contributor.name?.trim() || [])
  const artistNames = mainArtists.length > 0 ? [...new Set(mainArtists)] : album.artistNames

  const tracks = [...(details.tracks?.data ?? [])].sort(
    (a, b) => (a.disk_number ?? 1) - (b.disk_number ?? 1) || (a.track_position ?? 0) - (b.track_position ?? 0),
  )

  return {
    album: {
      ...album,
      artistNames,
      artistName: artistNames.join(' & '),
      // Deezer uses 0000-00-00 for unknown dates.
      releaseDate: /^[12]\d{3}-(?!00)\d\d-(?!00)\d\d$/.test(details.release_date ?? '') ? details.release_date! : null,
    },
    tracks: tracks.map((track, index) => ({
      trackNumber: index + 1,
      title: track.title?.trim() || 'Unknown Track',
      durationSeconds: track.duration || null,
    })),
  }
}
