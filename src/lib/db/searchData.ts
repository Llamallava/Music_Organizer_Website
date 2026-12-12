import { supabase } from '../supabaseClient'
import { listSavedAlbumsForCurrentUser } from './reviewsData'
import { listAllTagsForCurrentUser } from './tagsData'
import { listAllLyricsOverridesForCurrentUser } from './lyricsData'
import { fetchAllByIds } from './shared'

export type SearchSongRecord = {
  userSavedAlbumId: string
  albumId: string
  albumTitle: string
  artistName: string
  coverUrl: string | null
  savedAt: string
  trackNumber: number
  trackTitle: string
  lyrics: string
  reviewNotes: string
  notesLyrically: string
  notesSonically: string
  score: number | null
  isInterlude: boolean
  tags: string[]
}

const toTrackKey = (savedAlbumId: string, trackNumber: number) => `${savedAlbumId}:${trackNumber}`

export const listSearchSongsForCurrentUser = async (): Promise<SearchSongRecord[]> => {
  const savedAlbums = await listSavedAlbumsForCurrentUser()

  if (savedAlbums.length === 0) {
    return []
  }

  const savedAlbumIds = savedAlbums.map((album) => album.userSavedAlbumId)
  const albumIds = savedAlbums.map((album) => album.albumId)
  const savedAlbumByAlbumId = new Map(savedAlbums.map((album) => [album.albumId, album]))

  // Paged so large libraries aren't silently cut off at Supabase's 1000-row limit.
  const [reviewRows, trackRows, allTags, allLyricsOverrides] = await Promise.all([
    fetchAllByIds(
      savedAlbumIds,
      (chunk, from, to) =>
        supabase
          .from('review_sections')
          .select('id, user_saved_album_id, track_number, is_interlude, notes_lyrically, notes_sonically, score')
          .in('user_saved_album_id', chunk)
          .eq('section_type', 'track')
          .order('id')
          .range(from, to),
      'Failed to load review sections for search',
    ),
    fetchAllByIds(
      albumIds,
      (chunk, from, to) =>
        supabase
          .from('album_tracks')
          .select('id, album_id, track_number, title, lyrics')
          .in('album_id', chunk)
          .order('id')
          .range(from, to),
      'Failed to load track metadata for search',
    ),
    listAllTagsForCurrentUser(),
    listAllLyricsOverridesForCurrentUser(),
  ])

  const toTagKey = (savedAlbumId: string, trackNumber: number) => `${savedAlbumId}:${trackNumber}`

  const reviewBySavedAlbumAndTrack = new Map<
    string,
    {
      isInterlude: boolean
      notesLyrically: string
      notesSonically: string
      score: number | null
    }
  >()

  for (const row of reviewRows ?? []) {
    if (row.track_number === null) {
      continue
    }

    reviewBySavedAlbumAndTrack.set(toTrackKey(row.user_saved_album_id, row.track_number), {
      isInterlude: row.is_interlude,
      notesLyrically: row.notes_lyrically,
      notesSonically: row.notes_sonically,
      score: row.score,
    })
  }

  const songs: SearchSongRecord[] = []

  for (const track of trackRows ?? []) {
    const album = savedAlbumByAlbumId.get(track.album_id)
    if (!album) {
      continue
    }

    const review = reviewBySavedAlbumAndTrack.get(toTrackKey(album.userSavedAlbumId, track.track_number))

    songs.push({
      userSavedAlbumId: album.userSavedAlbumId,
      albumId: album.albumId,
      albumTitle: album.title,
      artistName: album.artistName,
      coverUrl: album.coverUrl,
      savedAt: album.savedAt,
      trackNumber: track.track_number,
      trackTitle: track.title,
      lyrics: allLyricsOverrides[toTagKey(album.userSavedAlbumId, track.track_number)] ?? track.lyrics,
      reviewNotes: [review?.notesLyrically ?? '', review?.notesSonically ?? ''].join(' '),
      notesLyrically: review?.notesLyrically ?? '',
      notesSonically: review?.notesSonically ?? '',
      score: review?.score ?? null,
      isInterlude: review?.isInterlude ?? false,
      tags: allTags[toTagKey(album.userSavedAlbumId, track.track_number)] ?? [],
    })
  }

  songs.sort((left, right) => {
    if (left.artistName !== right.artistName) {
      return left.artistName.localeCompare(right.artistName)
    }

    if (left.albumTitle !== right.albumTitle) {
      return left.albumTitle.localeCompare(right.albumTitle)
    }

    return left.trackNumber - right.trackNumber
  })

  return songs
}
