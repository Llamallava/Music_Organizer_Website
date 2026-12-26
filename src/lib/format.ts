// Small display helpers shared across pages. Keep them pure.

export const getDisplayName = (username: string | null | undefined, fallback = 'Unnamed user') =>
  username?.trim() || fallback

export const toPossessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`)

export const getInitial = (name: string | null | undefined) => (name?.trim()?.[0] ?? '?').toUpperCase()

export const formatDuration = (seconds: number | null | undefined): string => {
  if (!seconds || seconds <= 0) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

/** A point in a song. Unlike formatDuration, 0 is a real value: "0:00". */
export const formatTimestamp = (seconds: number): string => formatDuration(seconds) || '0:00'

/** Parses "2:14", "1:02:14" or plain seconds. Returns null for anything else. */
export const parseTimestamp = (input: string): number | null => {
  const trimmed = input.trim()
  if (/^\d{1,5}$/.test(trimmed)) return Number(trimmed)
  const match = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(trimmed)
  if (!match) return null
  const [, hours, minutes, seconds] = match
  if (hours !== undefined && Number(minutes) > 59) return null
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds)
}

/** 8 → "8", 7.5 → "7.5" */
export const formatScore = (score: number) => score.toFixed(1).replace(/\.0$/, '')

/** Always one decimal: 8 → "8.0" */
export const formatScoreFixed = (score: number) => score.toFixed(1)

export const releaseYear = (releaseDate: string | null | undefined) => releaseDate?.slice(0, 4) ?? ''

export type ParsedScore = { value: number | null; error: string | null }

/** Parses a 0–10 score typed by the user. Empty input means "no score". */
export const parseScore = (input: string): ParsedScore => {
  const trimmed = input.trim().replace(',', '.')
  if (!trimmed) return { value: null, error: null }
  const n = Number(trimmed)
  if (!Number.isFinite(n)) return { value: null, error: 'Enter a number from 0 to 10' }
  if (n < 0 || n > 10) return { value: null, error: 'Score must be between 0 and 10' }
  return { value: Number(n.toFixed(1)), error: null }
}

export const formatRelativeTime = (iso: string): string => {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diff = Date.now() - then
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return 'just now'
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`
  if (diff < day) return `${Math.floor(diff / hour)}h ago`
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${count.toLocaleString()} ${count === 1 ? singular : plural}`

export const countWords = (text: string) => {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

/** Deterministic gradient for albums without cover art, so they stay recognisable. */
export const fallbackGradient = (seed: string) => {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  const h1 = Math.abs(hash) % 360
  const h2 = (h1 + 40 + (Math.abs(hash >> 8) % 60)) % 360
  return `linear-gradient(135deg, hsl(${h1} 55% 32%) 0%, hsl(${h2} 60% 18%) 100%)`
}
