import { Link } from 'react-router-dom'
import type { AlbumTrack, AlbumWorkspace } from '../../lib/db/reviewsData'
import { formatDuration, formatScoreFixed, pluralize, releaseYear } from '../../lib/format'
import AlbumCover from '../AlbumCover'
import { CONCLUSION_KEY, albumRuntimeSeconds, toTrackKey, type SectionKey } from './sections'

export type SectionSummary = {
  score: number | null
  /** Has edits that aren't saved yet. */
  dirty?: boolean
  interlude?: boolean
}

type AlbumSidebarProps = {
  album: AlbumWorkspace['album']
  tracks: AlbumTrack[]
  summaryFor: (key: SectionKey) => SectionSummary
  activeKey: SectionKey
  onSelect: (key: SectionKey) => void
  /** Where the artist name links to; plain text when omitted. */
  artistHref?: string
  isOpen: boolean
}

/** Left column of the workspace: the cover, album facts, progress and the tracklist. */
export function AlbumSidebar({ album, tracks, summaryFor, activeKey, onSelect, artistHref, isOpen }: AlbumSidebarProps) {
  const runtime = formatDuration(albumRuntimeSeconds(tracks))
  const year = releaseYear(album.releaseDate)
  const scored = tracks.filter((track) => summaryFor(toTrackKey(track.trackNumber)).score !== null).length
  const conclusion = summaryFor(CONCLUSION_KEY)
  const total = tracks.length

  return (
    <aside className={`ws-panel ws-side${isOpen ? ' is-open' : ''}`} aria-label="Album and tracklist">
      <div className="ws-album">
        <AlbumCover src={album.coverUrl} alt={`${album.title} cover`} title={album.title} loading="eager" />
        <h1 className="ws-album-title">{album.title}</h1>
        {artistHref ? (
          <Link to={artistHref} className="ws-album-artist block">{album.artistName}</Link>
        ) : (
          <p className="ws-album-artist">{album.artistName}</p>
        )}
        <p className="ws-album-meta">{[year, pluralize(total, 'track'), runtime].filter(Boolean).join(' · ')}</p>
        {total > 0 && (
          <div className="ws-album-progress">
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={scored} aria-label="Tracks scored">
              <span style={{ width: `${(scored / total) * 100}%` }} />
            </div>
            <span className="font-mono">{scored}/{total}</span>
          </div>
        )}
      </div>

      <nav className="ws-tracks" aria-label="Tracklist">
        <p className="eyebrow ws-tracks-label">Tracklist</p>
        {tracks.map((track) => {
          const key = toTrackKey(track.trackNumber)
          const summary = summaryFor(key)
          const isActive = key === activeKey
          return (
            <button
              key={track.id}
              type="button"
              className={`ws-track${isActive ? ' is-active' : ''}`}
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSelect(key)}
            >
              <span className="ws-track-num">{track.trackNumber}</span>
              <span className="ws-track-title" title={track.title}>
                {track.title}
                {summary.interlude && <em>interlude</em>}
              </span>
              <span className="ws-track-end">
                {summary.dirty && <span className="ws-track-dirty" title="Unsaved changes" />}
                {summary.score !== null ? (
                  <span className="ws-track-score">{formatScoreFixed(summary.score)}</span>
                ) : (
                  <span className="ws-track-dur">{formatDuration(track.durationSeconds)}</span>
                )}
              </span>
            </button>
          )
        })}
        <button
          type="button"
          className={`ws-track is-conclusion${activeKey === CONCLUSION_KEY ? ' is-active' : ''}`}
          aria-current={activeKey === CONCLUSION_KEY ? 'true' : undefined}
          onClick={() => onSelect(CONCLUSION_KEY)}
        >
          <span className="ws-track-num">★</span>
          <span className="ws-track-title">Conclusion</span>
          <span className="ws-track-end">
            {conclusion.dirty && <span className="ws-track-dirty" title="Unsaved changes" />}
            {conclusion.score !== null && <span className="ws-track-score">{formatScoreFixed(conclusion.score)}</span>}
          </span>
        </button>
      </nav>
    </aside>
  )
}
