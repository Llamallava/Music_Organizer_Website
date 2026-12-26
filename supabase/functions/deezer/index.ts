import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import {
  HttpError,
  errorResponse,
  handleCorsPreflight,
  jsonResponse,
  readJsonBody,
  requireMethod,
} from '../_shared/http.ts'

// Relays the Deezer catalogue calls the app needs. Deezer needs no API key, but it
// sends no CORS headers, so the browser can't call it directly.
// Ranking and mapping happen client-side in src/lib/external/deezer.ts.
//
// Error codes (HTTP status in parentheses):
//   invalid_request (400)  unknown action, or a missing/invalid field
//   not_found (404)        Deezer has no album with that id (or not in this region)
//   rate_limited (429)     Deezer's request quota is used up
//   deezer_error (502)     anything else Deezer returned

type RequestBody = {
  action?: 'searchAlbums' | 'searchTracks' | 'album'
  query?: string
  id?: string
}

type DeezerList = { data?: unknown[]; next?: string }
type DeezerErrorBody = { error?: { code?: number; message?: string } }

const DEEZER_BASE = 'https://api.deezer.com'
const QUOTA_ERROR = 4
const NO_DATA_ERROR = 800
const QUOTA_RETRY_DELAYS_MS = [1000, 2500]
const MAX_TRACK_PAGES = 5

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const fetchDeezer = async <T>(path: string): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`${DEEZER_BASE}${path}`, { headers: { Accept: 'application/json' } })
    if (!response.ok) {
      throw new HttpError(502, `Deezer returned HTTP ${response.status}.`, 'deezer_error')
    }

    // Deezer reports errors in the body of a 200 response.
    const body = (await response.json()) as T & DeezerErrorBody
    if (!body.error) return body

    if (body.error.code === QUOTA_ERROR) {
      if (attempt < QUOTA_RETRY_DELAYS_MS.length) {
        await sleep(QUOTA_RETRY_DELAYS_MS[attempt])
        continue
      }
      throw new HttpError(429, 'Deezer is busy right now.', 'rate_limited')
    }
    if (body.error.code === NO_DATA_ERROR) {
      throw new HttpError(404, 'Deezer has no album with that id.', 'not_found')
    }
    throw new HttpError(502, body.error.message || 'Deezer returned an error.', 'deezer_error')
  }
}

const search = (kind: 'album' | 'track', query: string | undefined) => {
  const trimmed = query?.trim().slice(0, 300)
  if (!trimmed) throw new HttpError(400, 'query is required.', 'invalid_request')
  return fetchDeezer<DeezerList>(`/search/${kind}?limit=50&q=${encodeURIComponent(trimmed)}`)
}

const getAlbum = async (id: string | undefined) => {
  if (!id || !/^\d+$/.test(id)) throw new HttpError(400, 'id must be a Deezer album id.', 'invalid_request')

  const album = await fetchDeezer<Record<string, unknown>>(`/album/${id}`)
  // The track list is fetched separately because only it includes disc numbers.
  const tracks: unknown[] = []
  for (let page = 0; page < MAX_TRACK_PAGES; page += 1) {
    const result = await fetchDeezer<DeezerList>(`/album/${id}/tracks?limit=100&index=${page * 100}`)
    tracks.push(...(result.data ?? []))
    if (!result.next) break
  }
  return { ...album, tracks: { data: tracks } }
}

serve(async (request) => {
  const preflight = handleCorsPreflight(request)
  if (preflight) {
    return preflight
  }

  try {
    requireMethod(request, ['POST'])
    const body = await readJsonBody<RequestBody>(request)

    switch (body?.action) {
      case 'searchAlbums':
        return jsonResponse(await search('album', body.query))
      case 'searchTracks':
        return jsonResponse(await search('track', body.query))
      case 'album':
        return jsonResponse(await getAlbum(body.id))
      default:
        throw new HttpError(400, 'Unknown action.', 'invalid_request')
    }
  } catch (error) {
    return errorResponse(error)
  }
})
