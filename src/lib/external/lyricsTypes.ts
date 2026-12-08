export type LyricsFailureReason =
  | 'not_configured' // Genius Edge Function is missing the GENIUS_ACCESS_TOKEN secret
  | 'function_unreachable' // network error, or the Genius function is not deployed
  | 'search_failed' // provider search request failed
  | 'no_match' // provider had no matching song
  | 'instrumental' // provider marks the track as instrumental
  | 'page_blocked' // Genius refused the song page request
  | 'no_lyrics_in_page' // Genius page loaded but had no lyrics containers
  | 'unknown'

export type LyricsSource = 'lrclib' | 'genius'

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
