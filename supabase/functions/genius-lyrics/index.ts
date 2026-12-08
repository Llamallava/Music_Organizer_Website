import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import {
  HttpError,
  errorResponse,
  handleCorsPreflight,
  jsonResponse,
  readJsonBody,
  requireMethod,
} from '../_shared/http.ts'

// Looks up a song on Genius and returns the song page HTML. Lyrics are parsed
// client-side (DOMParser) so the extraction logic lives in one place.
//
// Error codes (HTTP status in parentheses):
//   missing_env (500)      GENIUS_ACCESS_TOKEN secret is not set
//   invalid_request (400)  songName missing
//   search_failed (502)    Genius API search returned non-2xx (e.g. bad token)
//   no_match (404)         search returned no usable hit
//   page_blocked (502)     song page fetch returned non-2xx (e.g. Cloudflare 403)

type RequestBody = {
  songName?: string
  artistName?: string
}

type GeniusSearchHit = {
  type?: string
  result?: {
    url?: string
    title?: string
    primary_artist?: { name?: string }
  }
}

type GeniusSearchResponse = {
  response?: { hits?: GeniusSearchHit[] }
}

type ResponseBody = {
  url: string
  html: string
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

const normalize = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const scoreMatch = (candidate: string, target: string): number => {
  if (!candidate || !target) return 0
  if (candidate === target) return 6
  if (candidate.includes(target) || target.includes(candidate)) return 3
  return 0
}

const findBestHitUrl = (hits: GeniusSearchHit[], songName: string, artistName: string): string | null => {
  const normalizedSong = normalize(songName)
  const normalizedArtist = normalize(artistName)

  let bestUrl: string | null = null
  let bestScore = Number.NEGATIVE_INFINITY

  for (const hit of hits) {
    const url = hit.result?.url
    if (!url) continue

    const score =
      scoreMatch(normalize(hit.result?.primary_artist?.name ?? ''), normalizedArtist) +
      scoreMatch(normalize(hit.result?.title ?? ''), normalizedSong)

    // Strictly greater keeps Genius's own ordering as the tiebreaker.
    if (score > bestScore) {
      bestScore = score
      bestUrl = url
    }
  }

  return bestUrl
}

serve(async (request) => {
  const preflight = handleCorsPreflight(request)
  if (preflight) {
    return preflight
  }

  try {
    requireMethod(request, ['POST'])

    const body = await readJsonBody<RequestBody>(request)
    const songName = body?.songName?.trim() ?? ''
    const artistName = body?.artistName?.trim() ?? ''

    if (!songName) {
      throw new HttpError(400, 'songName is required.', 'invalid_request')
    }

    const token = Deno.env.get('GENIUS_ACCESS_TOKEN')?.trim()
    if (!token) {
      throw new HttpError(500, 'GENIUS_ACCESS_TOKEN secret is not set.', 'missing_env')
    }

    const query = encodeURIComponent(artistName ? `${artistName} ${songName}` : songName)
    const searchResponse = await fetch(`https://api.genius.com/search?q=${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    if (!searchResponse.ok) {
      throw new HttpError(
        502,
        `Genius search returned HTTP ${searchResponse.status}.`,
        'search_failed',
        { status: searchResponse.status },
      )
    }

    const searchJson = (await searchResponse.json()) as GeniusSearchResponse
    const hits = (searchJson.response?.hits ?? []).filter((hit) => !hit.type || hit.type === 'song')
    const url = findBestHitUrl(hits, songName, artistName)

    if (!url) {
      throw new HttpError(404, `No Genius match for "${songName}".`, 'no_match')
    }

    const pageResponse = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })

    if (!pageResponse.ok) {
      throw new HttpError(
        502,
        `Genius song page returned HTTP ${pageResponse.status}.`,
        'page_blocked',
        { status: pageResponse.status, url },
      )
    }

    const html = await pageResponse.text()
    return jsonResponse({ url, html } satisfies ResponseBody)
  } catch (error) {
    return errorResponse(error)
  }
})
