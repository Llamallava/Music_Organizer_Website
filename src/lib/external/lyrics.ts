// Lyrics lookup entry point: LRCLIB first (no token needed), Genius Edge Function as fallback.
import { fetchGeniusLyricsAsync } from './geniusLyrics'
import { fetchLrclibLyricsAsync } from './lrclibLyrics'
import type {
  LyricsFailureReason,
  LyricsLookup,
  LyricsResult,
  LyricsSource,
  LyricsStatus,
  LyricsStatusRecord,
} from './lyricsTypes'

export type {
  LyricsFailureReason,
  LyricsLookup,
  LyricsResult,
  LyricsSource,
  LyricsStatus,
  LyricsStatusRecord,
} from './lyricsTypes'

// "The source doesn't have it" vs. "something went wrong and a retry may help".
const REASON_TO_STATUS: Record<LyricsFailureReason, LyricsStatus> = {
  no_match: 'not_found',
  instrumental: 'instrumental',
  not_configured: 'error',
  function_unreachable: 'error',
  search_failed: 'error',
  page_blocked: 'error',
  no_lyrics_in_page: 'error',
  unknown: 'error',
}

export const toLyricsStatusRecord = (result: LyricsResult): LyricsStatusRecord => {
  const checkedAt = new Date().toISOString()
  if (result.ok) return { status: 'found', source: result.source, checkedAt }
  return { status: REASON_TO_STATUS[result.reason], reason: result.reason, message: result.message, checkedAt }
}

const LYRICS_STATUSES = new Set<string>(['found', 'not_found', 'instrumental', 'error'])
const LYRICS_SOURCES = new Set<string>(['lrclib', 'genius'])

// Reads metadata.lyrics from an album_tracks row. Returns null for tracks saved
// before statuses were recorded, or if the value is malformed.
export const readLyricsStatus = (metadata: unknown): LyricsStatusRecord | null => {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
  const raw = (metadata as Record<string, unknown>).lyrics
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null

  const record = raw as Record<string, unknown>
  if (typeof record.status !== 'string' || !LYRICS_STATUSES.has(record.status)) return null

  return {
    status: record.status as LyricsStatus,
    reason: typeof record.reason === 'string' && record.reason in REASON_TO_STATUS
      ? (record.reason as LyricsFailureReason)
      : undefined,
    source: typeof record.source === 'string' && LYRICS_SOURCES.has(record.source)
      ? (record.source as LyricsSource)
      : undefined,
    message: typeof record.message === 'string' ? record.message : undefined,
    checkedAt: typeof record.checkedAt === 'string' ? record.checkedAt : '',
  }
}

// Never throws. On failure, the message is the primary (LRCLIB) reason, since
// that is the more meaningful one while the Genius function may not be deployed.
export const fetchLyricsAsync = async (lookup: LyricsLookup): Promise<LyricsResult> => {
  const lrclib = await fetchLrclibLyricsAsync(lookup)
  if (lrclib.ok) return lrclib

  // LRCLIB knowing the track is instrumental is a confident answer; don't second-guess it.
  if (lrclib.reason === 'instrumental') return lrclib

  const genius = await fetchGeniusLyricsAsync(lookup)
  if (genius.ok) return genius

  console.warn(
    `[lyrics] "${lookup.artistName ?? ''} - ${lookup.songName}": ` +
      `lrclib=${lrclib.reason} (${lrclib.message}); genius=${genius.reason} (${genius.message})`,
  )
  return lrclib
}
