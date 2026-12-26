import type { SaveAlbumInput } from '../db/reviewsData'
import { fetchDeezerAlbum, searchDeezerAlbums, searchDeezerSongs } from './deezer'
import { fetchLyricsAsync, toLyricsStatusRecord } from './lyrics'
import type {
  AlbumSearchInput,
  AlbumSearchResult,
  MetadataProvider,
  SongSearchInput,
  SongSearchResult,
} from './metadataTypes'
import { fetchMusicBrainzAlbum, searchMusicBrainzAlbums, searchMusicBrainzSongs } from './musicbrainz'

export type { AlbumSearchResult, MetadataProvider, SongSearchResult } from './metadataTypes'

/** Searches Deezer, then MusicBrainz if Deezer fails or finds nothing. */
const searchWithFallback = async <T>(
  searchDeezer: () => Promise<T[]>,
  searchMusicBrainz: () => Promise<T[]>,
): Promise<T[]> => {
  let deezerError: unknown = null
  try {
    const results = await searchDeezer()
    if (results.length > 0) return results
  } catch (error) {
    console.warn('[metadata] Deezer search failed, trying MusicBrainz.', error)
    deezerError = error
  }

  try {
    return await searchMusicBrainz()
  } catch (error) {
    // Report the main source's failure when both are down.
    throw deezerError ?? error
  }
}

/** Pass a provider to search only that one; otherwise Deezer with MusicBrainz as the fallback. */
export const searchAlbums = async (
  input: AlbumSearchInput,
  provider?: MetadataProvider,
): Promise<AlbumSearchResult[]> => {
  const query = { artistName: input.artistName.trim(), albumTitle: input.albumTitle.trim() }
  if (!query.artistName && !query.albumTitle) return []

  if (provider === 'deezer') return searchDeezerAlbums(query)
  if (provider === 'musicbrainz') return searchMusicBrainzAlbums(query)
  return searchWithFallback(
    () => searchDeezerAlbums(query),
    () => searchMusicBrainzAlbums(query),
  )
}

export const searchSongs = async (input: SongSearchInput): Promise<SongSearchResult[]> => {
  const query = { artistName: input.artistName.trim(), songTitle: input.songTitle.trim() }
  if (!query.artistName && !query.songTitle) return []

  return searchWithFallback(
    () => searchDeezerSongs(query),
    () => searchMusicBrainzSongs(query),
  )
}

const mapWithConcurrency = async <T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = new Array(items.length)
  let cursor = 0

  const worker = async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await mapper(items[index])
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return results
}

// "Song (feat. Someone)" → "Song": lyrics sites usually file songs without the credit.
const stripFeaturedCredit = (title: string): string =>
  title.replace(/\s*[([](?:feat|ft|featuring)\b\.?[^)\]]*[)\]]/gi, '').trim() || title

/** Deezer's search results have no dates, so the date of one album is looked up on demand. */
export const fetchReleaseDate = async (result: AlbumSearchResult): Promise<string | null> => {
  if (result.releaseDate || result.sourceProvider !== 'deezer') return result.releaseDate
  return (await fetchDeezerAlbum(result)).album.releaseDate
}

/** Looks up the full album and its lyrics, ready to pass to saveAlbumForCurrentUser. */
export const fetchAlbumForSaving = async (result: AlbumSearchResult): Promise<SaveAlbumInput> => {
  const { album, tracks } =
    result.sourceProvider === 'deezer' ? await fetchDeezerAlbum(result) : await fetchMusicBrainzAlbum(result)

  if (tracks.length === 0) {
    throw new Error('No tracks are listed for this release. Try another version of the album.')
  }

  const tracksWithLyrics = await mapWithConcurrency(tracks, 4, async (track) => {
    const lyrics = await fetchLyricsAsync({
      songName: stripFeaturedCredit(track.title),
      artistName: album.artistNames[0] ?? album.artistName,
      albumName: album.title,
      durationSeconds: track.durationSeconds,
    })
    return {
      ...track,
      lyrics: lyrics.ok ? lyrics.lyrics : '',
      metadata: { lyrics: toLyricsStatusRecord(lyrics) },
    }
  })

  return {
    sourceProvider: album.sourceProvider,
    sourceAlbumId: album.sourceAlbumId,
    title: album.title,
    artistName: album.artistName,
    coverUrl: album.coverUrl,
    releaseDate: album.releaseDate,
    metadata: { artists: album.artistNames },
    tracks: tracksWithLyrics,
  }
}
