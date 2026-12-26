export type LyricsFailureReason =
  | 'search_failed' // provider search request failed
  | 'no_match' // provider had no matching song
  | 'instrumental' // provider marks the track as instrumental

export type LyricsSource = 'lrclib'

export type LyricsResult =
  | { ok: true; lyrics: string; source: LyricsSource; url: string }
  | { ok: false; reason: LyricsFailureReason; message: string }

// Outcome of the most recent lyrics fetch, stored on the track as
// album_tracks.metadata.lyrics so an empty lyrics field can be explained later.
export type LyricsStatus = 'found' | 'not_found' | 'instrumental' | 'error'

export type LyricsStatusRecord = {
  status: LyricsStatus
  reason?: LyricsFailureReason
  source?: LyricsSource
  message?: string
  checkedAt: string
}

export type LyricsLookup = {
  songName: string
  artistName?: string
  albumName?: string
  durationSeconds?: number | null
}
