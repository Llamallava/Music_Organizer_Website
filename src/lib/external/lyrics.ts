// Lyrics lookup entry point: LRCLIB, plus the status saved with each track.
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
  search_failed: 'error',
}

export const toLyricsStatusRecord = (result: LyricsResult): LyricsStatusRecord => {
  const checkedAt = new Date().toISOString()
  if (result.ok) return { status: 'found', source: result.source, checkedAt }
  return { status: REASON_TO_STATUS[result.reason], reason: result.reason, message: result.message, checkedAt }
}

const LYRICS_STATUSES = new Set<string>(['found', 'not_found', 'instrumental', 'error'])
const LYRICS_SOURCES = new Set<string>(['lrclib'])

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

// Never throws; failures come back as a reason and message.
export const fetchLyricsAsync = async (lookup: LyricsLookup): Promise<LyricsResult> => {
  const result = await fetchLrclibLyricsAsync(lookup)
  if (!result.ok && result.reason !== 'instrumental') {
    console.warn(`[lyrics] "${lookup.artistName ?? ''} - ${lookup.songName}": ${result.reason} (${result.message})`)
  }
  return result
}
