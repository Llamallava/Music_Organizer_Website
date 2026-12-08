// Genius lyrics, fetched through the `genius-lyrics` Supabase Edge Function, which
// holds the Genius token server-side and fetches the song page (genius.com does
// not allow cross-origin browser requests). The page HTML is parsed here.
// Used as a fallback behind LRCLIB; see lyrics.ts.

import type { LyricsFailureReason, LyricsLookup, LyricsResult } from './lyricsTypes'

type LyricsFunctionResponse = {
  url?: string
  html?: string
  error?: string
  message?: string
}

const ERROR_CODE_TO_REASON: Record<string, LyricsFailureReason> = {
  missing_env: 'not_configured',
  search_failed: 'search_failed',
  no_match: 'no_match',
  page_blocked: 'page_blocked',
}

const FAILURE_MESSAGES: Record<LyricsFailureReason, string> = {
  not_configured: 'Genius lookup is not configured (missing token on the server).',
  function_unreachable: 'Could not reach the Genius lyrics function.',
  search_failed: 'Genius search failed.',
  no_match: 'No lyrics found on Genius for this track.',
  instrumental: 'Genius lists this track as instrumental.',
  page_blocked: 'Genius blocked the lyrics page request.',
  no_lyrics_in_page: 'Found the Genius page, but it had no lyrics.',
  unknown: 'Genius lookup failed.',
}

const failure = (reason: LyricsFailureReason, detail?: string): LyricsResult => ({
  ok: false,
  reason,
  message: detail ? `${FAILURE_MESSAGES[reason]} (${detail})` : FAILURE_MESSAGES[reason],
})

const getLyricsFunctionConfig = () => {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase environment variables.')
  }

  return {
    url: new URL('/functions/v1/genius-lyrics', supabaseUrl).toString(),
    anonKey: supabaseAnonKey,
  }
}

const extractLyricsFromHtml = (html: string): string => {
  if (!html.trim()) {
    return ''
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const nodes = Array.from(doc.querySelectorAll("div[data-lyrics-container='true']"))

  if (nodes.length === 0) {
    return ''
  }

  const extractTextWithSeparator = (node: Element): string => {
    const lines: string[] = []
    let currentLine = ''

    const flushLine = (): void => {
      lines.push(currentLine.trim())
      currentLine = ''
    }

    const BLOCK_TAGS = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'tr'])

    const walk = (current: Node): void => {
      if (current.nodeType === 3) {
        currentLine += (current.nodeValue ?? '').replace(/\u00a0/g, ' ')
        return
      }

      if (current.nodeType !== 1) return

      const tag = (current as Element).tagName.toLowerCase()
      if (tag === 'br') {
        flushLine()
        return
      }

      const isBlock = BLOCK_TAGS.has(tag)
      if (isBlock && currentLine.trim()) {
        flushLine()
      }

      for (const child of Array.from(current.childNodes)) {
        walk(child)
      }

      if (isBlock && currentLine.trim()) {
        flushLine()
      }
    }

    walk(node)
    if (currentLine.trim()) {
      flushLine()
    }

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }

  const extractContainerText = (node: Element): string => {
    return extractTextWithSeparator(node).replace(/\r\n?/g, '\n').trim()
  }

  return nodes
    .map((node) => extractContainerText(node))
    .filter((line) => line.length > 0)
    .join('\n')
}

const NOISE_LINE_PATTERNS: RegExp[] = [
  /^\s*you\s+might\s+also\s+like\s*$/i,
  /^\s*embed\s*$/i,
  /^\s*\d+\s*embed\s*$/i,
  /^\s*return\s+to\s+.*\s+lyrics\s*$/i,
  /^\s*\d+\s+contributors?.*$/i,
  /^\s*\d+(\.\d+)?[kmb]?\s+views?.*$/i,
]

const LEADING_NOISE_PATTERNS: RegExp[] = [
  /^\s*\d+\s+contributors?.*$/i,
  /^\s*.*\blyrics\b\s*$/i,
  /^\s*translations?\s*$/i,
  /^\s*romanizations?\s*$/i,
]

const isNoiseLine = (line: string): boolean => NOISE_LINE_PATTERNS.some((pattern) => pattern.test(line))
const isLeadingNoiseLine = (line: string): boolean =>
  LEADING_NOISE_PATTERNS.some((pattern) => pattern.test(line))

const cleanGeniusLyrics = (lyrics: string): string => {
  let normalized = lyrics
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()

  // Genius often prefixes the first line with site chrome; strip only the chrome text.
  normalized = normalized
    .replace(/^\s*\d+\s+contributors?.*?lyrics\b\s*/i, '')
    .replace(/^\s*lyrics\b\s*/i, '')
    .replace(/^\s*paroles?\s+de\s+la\s+chanson\b\s*/i, '')

  const rawLines = normalized.split('\n').map((line) => line.trim())

  while (rawLines.length > 0 && isLeadingNoiseLine(rawLines[0])) {
    rawLines.shift()
  }

  const cleanedLines: string[] = []

  for (const line of rawLines) {
    if (isNoiseLine(line)) {
      continue
    }

    if (!line) {
      const last = cleanedLines[cleanedLines.length - 1]
      if (!last) {
        continue
      }
      cleanedLines.push('')
      continue
    }

    cleanedLines.push(line)
  }

  while (cleanedLines[0] === '') {
    cleanedLines.shift()
  }
  while (cleanedLines[cleanedLines.length - 1] === '') {
    cleanedLines.pop()
  }

  return cleanedLines.join('\n').trim()
}

// Genius via the `genius-lyrics` Edge Function. Never throws.
export const fetchGeniusLyricsAsync = async ({ songName, artistName = '' }: LyricsLookup): Promise<LyricsResult> => {
  const trimmedSongName = songName.trim()
  if (!trimmedSongName) {
    return failure('no_match', 'empty track title')
  }

  let payload: LyricsFunctionResponse
  try {
    const { url, anonKey } = getLyricsFunctionConfig()
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${anonKey}`,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ songName: trimmedSongName, artistName: artistName.trim() }),
    })

    try {
      payload = (await response.json()) as LyricsFunctionResponse
    } catch {
      return failure('function_unreachable', `HTTP ${response.status}`)
    }

    if (!response.ok) {
      const reason = ERROR_CODE_TO_REASON[payload.error ?? ''] ?? (response.status === 404 ? 'function_unreachable' : 'unknown')
      return failure(reason, payload.message ?? `HTTP ${response.status}`)
    }
  } catch (error) {
    return failure('function_unreachable', error instanceof Error ? error.message : undefined)
  }

  const lyrics = cleanGeniusLyrics(extractLyricsFromHtml(payload.html ?? ''))
  if (!lyrics) {
    return failure('no_lyrics_in_page', payload.url)
  }

  return { ok: true, lyrics, source: 'genius', url: payload.url ?? '' }
}
