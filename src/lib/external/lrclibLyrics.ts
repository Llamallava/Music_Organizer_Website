// LRCLIB (https://lrclib.net): free, open lyrics database. No API key, and it
// sends `Access-Control-Allow-Origin: *`, so it is called straight from the browser.
import type { LyricsLookup, LyricsResult } from './lyricsTypes'

const LRCLIB_BASE = 'https://lrclib.net/api'

// Allowed gap between our track length and LRCLIB's when picking a search result.
const DURATION_TOLERANCE_SECONDS = 5

type LrclibRecord = {
  id: number
  trackName?: string
  artistName?: string
  albumName?: string
  duration?: number
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}

const normalize = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const scoreText = (candidate: string | undefined, target: string): number => {
  const a = normalize(candidate ?? '')
  const b = normalize(target)
  if (!a || !b) return 0
  if (a === b) return 6
  if (a.includes(b) || b.includes(a)) return 3
  return 0
}

// Synced lyrics look like "[00:12.34] line". Used only when plainLyrics is missing.
const stripSyncedTimestamps = (synced: string): string =>
  synced
    .split('\n')
    .map((line) => line.replace(/^\s*(\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+\s*/, ''))
    .join('\n')

const getLyricsText = (record: LrclibRecord): string => {
  const plain = record.plainLyrics?.trim()
  if (plain) return plain.replace(/\r\n?/g, '\n')
  const synced = record.syncedLyrics?.trim()
  if (synced) return stripSyncedTimestamps(synced.replace(/\r\n?/g, '\n')).trim()
  return ''
}

const recordUrl = (record: LrclibRecord) => `${LRCLIB_BASE}/get/${record.id}`

// LRCLIB rate-limits bursts with HTTP 429 (no Retry-After header). All requests
// from this tab share one queue that spaces request starts, and 429s are retried
// with exponential backoff, so bulk album imports finish instead of failing.
const MIN_REQUEST_SPACING_MS = 300
const RATE_LIMIT_BACKOFF_MS = [1000, 2000, 4000, 8000, 16000]

let nextRequestSlot = 0

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const waitForRequestSlot = async () => {
  const now = Date.now()
  const slot = Math.max(now, nextRequestSlot)
  nextRequestSlot = slot + MIN_REQUEST_SPACING_MS
  if (slot > now) await sleep(slot - now)
}

const fetchLrclib = async (path: string, params: Record<string, string>): Promise<Response> => {
  const url = `${LRCLIB_BASE}/${path}?${new URLSearchParams(params).toString()}`

  for (let attempt = 0; ; attempt += 1) {
    await waitForRequestSlot()
    const response = await fetch(url)
    if (response.status !== 429 || attempt >= RATE_LIMIT_BACKOFF_MS.length) {
      return response
    }
    await sleep(RATE_LIMIT_BACKOFF_MS[attempt])
  }
}

// Exact lookup on artist + title (+ album/duration when known). 404 means no match.
const getExact = async (lookup: Required<Pick<LyricsLookup, 'songName' | 'artistName'>> & LyricsLookup) => {
  const params: Record<string, string> = {
    track_name: lookup.songName,
    artist_name: lookup.artistName,
  }
  if (lookup.albumName) params.album_name = lookup.albumName
  if (lookup.durationSeconds && lookup.durationSeconds > 0) {
    params.duration = String(Math.round(lookup.durationSeconds))
  }

  const response = await fetchLrclib('get', params)
  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(
      response.status === 429 ? 'rate limited, try again in a minute' : `LRCLIB get returned HTTP ${response.status}`,
    )
  }
  return (await response.json()) as LrclibRecord
}

const pickBestSearchResult = (records: LrclibRecord[], lookup: LyricsLookup): LrclibRecord | null => {
  let best: LrclibRecord | null = null
  let bestScore = Number.NEGATIVE_INFINITY

  for (const record of records) {
    const titleScore = scoreText(record.trackName, lookup.songName)
    if (titleScore === 0) continue

    let score = titleScore
    if (lookup.artistName) {
      const artistScore = scoreText(record.artistName, lookup.artistName)
      if (artistScore === 0) continue
      score += artistScore
    }
    if (lookup.albumName) score += scoreText(record.albumName, lookup.albumName) / 2

    if (lookup.durationSeconds && record.duration) {
      const gap = Math.abs(record.duration - lookup.durationSeconds)
      if (gap > DURATION_TOLERANCE_SECONDS * 4) continue // almost certainly a different version
      if (gap <= DURATION_TOLERANCE_SECONDS) score += 2
    }

    if (getLyricsText(record)) score += 4
    else if (!record.instrumental) score -= 10 // empty, non-instrumental records are useless

    if (score > bestScore) {
      bestScore = score
      best = record
    }
  }

  return best
}

const toResult = (record: LrclibRecord): LyricsResult => {
  const lyrics = getLyricsText(record)
  if (lyrics) return { ok: true, lyrics, source: 'lrclib', url: recordUrl(record) }
  if (record.instrumental) {
    return { ok: false, reason: 'instrumental', message: 'LRCLIB lists this track as instrumental.' }
  }
  return { ok: false, reason: 'no_match', message: 'LRCLIB has this track but no lyrics for it.' }
}

export const fetchLrclibLyricsAsync = async (lookup: LyricsLookup): Promise<LyricsResult> => {
  const songName = lookup.songName.trim()
  const artistName = lookup.artistName?.trim() ?? ''
  if (!songName) {
    return { ok: false, reason: 'no_match', message: 'Empty track title.' }
  }

  try {
    if (artistName) {
      const exact = await getExact({ ...lookup, songName, artistName })
      if (exact && getLyricsText(exact)) return toResult(exact)
    }

    const params: Record<string, string> = { track_name: songName }
    if (artistName) params.artist_name = artistName
    const response = await fetchLrclib('search', params)
    if (!response.ok) {
      const detail = response.status === 429 ? 'rate limited, try again in a minute' : `HTTP ${response.status}`
      return { ok: false, reason: 'search_failed', message: `LRCLIB search failed (${detail}).` }
    }

    const records = (await response.json()) as LrclibRecord[]
    const best = pickBestSearchResult(Array.isArray(records) ? records : [], { ...lookup, songName, artistName })
    if (!best) {
      return { ok: false, reason: 'no_match', message: 'No lyrics found on LRCLIB for this track.' }
    }
    return toResult(best)
  } catch (error) {
    return {
      ok: false,
      reason: 'search_failed',
      message: `Could not reach LRCLIB${error instanceof Error ? ` (${error.message})` : ''}.`,
    }
  }
}
