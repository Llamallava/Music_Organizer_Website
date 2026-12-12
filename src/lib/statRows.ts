import type { RankedAlbumStat, RankedArtistStat, RankedSongStat } from './db/statsData'
import { formatScore, pluralize } from './format'

/** One line in a ranked stats list. */
export type StatRow = {
  id: string
  rank: number
  title: string
  secondary?: string
  value: string
  /** Thumbnail; `undefined` means the row has no picture at all. */
  coverUrl?: string | null
  round?: boolean
  href?: string
}

export const formatValue = (value: number, valueType: 'score' | 'words') =>
  valueType === 'words' ? Math.round(value).toLocaleString() : formatScore(value)

/** Where a stat row leads: your own workspace, or the friend's read-only review. */
export type ReviewLinker = (userSavedAlbumId: string, trackNumber?: number) => string

export const ownReviewLink: ReviewLinker = (id, track) => `/reviews/${id}${track ? `?track=${track}` : ''}`

export const friendReviewLink =
  (friendUserId: string): ReviewLinker =>
  (id, track) =>
    `/friends/${friendUserId}/reviews/${id}${track ? `?track=${track}` : ''}`

export const albumsToRows = (albums: RankedAlbumStat[], valueType: 'score' | 'words', link: ReviewLinker, startRank = 1): StatRow[] =>
  albums.map((album, index) => ({
    id: album.userSavedAlbumId,
    rank: startRank + index,
    title: album.title,
    secondary: album.artistName,
    value: formatValue(album.value, valueType),
    coverUrl: album.coverUrl,
    href: link(album.userSavedAlbumId),
  }))

export const songsToRows = (songs: RankedSongStat[], valueType: 'score' | 'words', link: ReviewLinker, showArtist = true): StatRow[] =>
  songs.map((song, index) => ({
    id: `${song.userSavedAlbumId}:${song.trackNumber}`,
    rank: index + 1,
    title: song.trackTitle,
    secondary: showArtist ? `${song.artistName} · ${song.albumTitle}` : song.albumTitle,
    value: formatValue(song.value, valueType),
    coverUrl: song.coverUrl,
    href: link(song.userSavedAlbumId, song.trackNumber),
  }))

export const artistsToRows = (artists: RankedArtistStat[], images: Map<string, string | null> | undefined, linkable: boolean): StatRow[] =>
  artists.map((artist, index) => ({
    id: artist.artistName,
    rank: index + 1,
    title: artist.artistName,
    secondary: `${pluralize(artist.albumCount, 'album')} rated`,
    value: formatScore(artist.value),
    coverUrl: images?.get(artist.artistName) ?? null,
    round: true,
    href: linkable ? `/artists/${encodeURIComponent(artist.artistName)}` : undefined,
  }))
