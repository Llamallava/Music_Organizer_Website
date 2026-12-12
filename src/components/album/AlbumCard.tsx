import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatScoreFixed, releaseYear } from '../../lib/format'
import AlbumCover from '../AlbumCover'
import { Menu, type MenuItem } from '../ui/Menu'

export type AlbumCardData = {
  id: string
  title: string
  artistName: string
  coverUrl: string | null
  releaseDate?: string | null
  totalTracks?: number
  conclusionScore?: number | null
  scoredTrackCount?: number
}

type AlbumCardProps = {
  album: AlbumCardData
  to: string
  menuItems?: MenuItem[]
  /** Extra line under the artist (e.g. "Added 3d ago"). Defaults to the release year. */
  meta?: ReactNode
  showProgress?: boolean
  highlighted?: boolean
  eager?: boolean
}

/** Large cover with title/artist below, the album score on the art, and review progress. */
export function AlbumCard({ album, to, menuItems, meta, showProgress = true, highlighted = false, eager = false }: AlbumCardProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const total = album.totalTracks ?? 0
  const scored = album.scoredTrackCount ?? 0
  const finished = album.conclusionScore !== null && album.conclusionScore !== undefined
  const progressPct = total > 0 ? Math.min(100, (scored / total) * 100) : 0
  const year = releaseYear(album.releaseDate)

  return (
    <div className={`album-card${highlighted ? ' is-pinned' : ''}`}>
      <Link to={to} className="album-card-link" aria-label={`${album.title} by ${album.artistName}`}>
        <div className="relative">
          <AlbumCover
            src={album.coverUrl}
            alt=""
            title={album.title}
            loading={eager ? 'eager' : 'lazy'}
            className="cover-halo"
          />
          {finished && (
            <div className="album-card-badges">
              <span />
              <span className="score-pill is-final" title="Album score">
                {formatScoreFixed(album.conclusionScore as number)}
              </span>
            </div>
          )}
        </div>
        <p className="album-card-title">{album.title}</p>
        <p className="album-card-sub">
          {album.artistName}
          {meta !== undefined ? meta && <> · {meta}</> : year && <> · {year}</>}
        </p>
        {showProgress && total > 0 && (
          <div
            className={`progress${finished ? ' is-complete' : ''}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={scored}
            aria-label={`${scored} of ${total} tracks scored`}
            title={finished ? 'Review finished' : `${scored} of ${total} tracks scored`}
          >
            <span style={{ width: `${finished ? 100 : progressPct}%` }} />
          </div>
        )}
      </Link>
      {menuItems && menuItems.length > 0 && (
        <Menu
          className={`album-card-menu${menuOpen ? ' is-open' : ''}`}
          label={`Options for ${album.title}`}
          items={menuItems}
          triggerVariant="secondary"
          onOpenChange={setMenuOpen}
        />
      )}
    </div>
  )
}

export function AlbumGrid({ children }: { children: ReactNode }) {
  return <section className="album-grid">{children}</section>
}

export function AlbumGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <section className="album-grid" aria-busy="true" aria-label="Loading albums">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="skeleton" style={{ aspectRatio: '1', borderRadius: 12 }} />
          <div className="skeleton mt-3" style={{ height: 12, width: '75%' }} />
          <div className="skeleton mt-2" style={{ height: 10, width: '50%' }} />
        </div>
      ))}
    </section>
  )
}
