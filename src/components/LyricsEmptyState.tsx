import type { LyricsStatusRecord } from '../lib/external/lyrics'

type Props = {
  status: LyricsStatusRecord | null
  // Shown only for fetch errors, and only where the viewer may re-fetch.
  onRetry?: () => void
  isRetrying?: boolean
}

const formatCheckedAt = (checkedAt: string): string | null => {
  const date = new Date(checkedAt)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString()
}

// Explains why a track has no lyrics: never checked, not in the database,
// instrumental, or a fetch error worth retrying.
const LyricsEmptyState = ({ status, onRetry, isRetrying = false }: Props) => {
  const checked = status ? formatCheckedAt(status.checkedAt) : null
  const checkedSuffix = checked ? ` Checked ${checked}.` : ''

  let title: string
  let detail: string

  switch (status?.status) {
    case 'not_found':
      title = 'No lyrics found.'
      detail = `The lyrics databases don't have this song.${checkedSuffix}`
      break
    case 'instrumental':
      title = 'Instrumental track.'
      detail = `Listed as having no lyrics.${checkedSuffix}`
      break
    case 'error':
      title = "Couldn't fetch lyrics."
      detail = `${status.message ?? 'The lyrics lookup failed.'}${checkedSuffix}`
      break
    default:
      // No status: saved before statuses were recorded (or lyrics were cleared).
      title = 'No lyrics stored for this track.'
      detail = 'Not checked since lyrics status tracking was added.'
  }

  const canRetry = Boolean(onRetry) && (status?.status === 'error' || !status)

  return (
    <div className={`vco-lyr-status vco-lyr-status-${status?.status ?? 'unknown'}`}>
      <p className="vco-lyr-empty">{title}</p>
      <p className="vco-lyr-status-detail">{detail}</p>
      {canRetry && (
        <button type="button" className="vco-tbtn" onClick={onRetry} disabled={isRetrying}>
          {isRetrying ? 'FETCHING...' : status ? 'RETRY' : 'FETCH LYRICS'}
        </button>
      )}
    </div>
  )
}

export default LyricsEmptyState
