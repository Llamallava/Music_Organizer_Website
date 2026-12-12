import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import type { FavoriteWordStat, RankedAlbumStat } from '../lib/db/statsData'
import { formatScore } from '../lib/format'
import { albumsToRows, type ReviewLinker, type StatRow } from '../lib/statRows'
import AlbumCover from './AlbumCover'
import { Horizon } from './ui/Layout'

// Shared building blocks for the stats pages (yours, a friend's, an artist's).
// Row adapters and link helpers live in lib/statRows.

export function AnimatedCounter({ target }: { target: number }) {
  const count = useMotionValue(0)
  const display = useTransform(count, (v) => Math.round(v).toLocaleString())

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      count.set(target)
      return
    }
    const controls = animate(count, target, { duration: 1.8, ease: [0.16, 1, 0.3, 1] })
    return controls.stop
  }, [target, count])

  return <motion.span>{display}</motion.span>
}

// ── Ranked list ───────────────────────────────────────────────────────────────

export function StatList({ rows, emptyText = 'Nothing here yet.' }: { rows: StatRow[]; emptyText?: string }) {
  if (rows.length === 0) return <p className="mt-2 text-sm text-ink-3">{emptyText}</p>

  return (
    <ol className="na-list">
      {rows.map((row) => {
        const content = (
          <>
            <span className="na-list-rank">{String(row.rank).padStart(2, '0')}</span>
            <span className="na-list-main">
              {row.coverUrl !== undefined && (
                <span className={`na-list-thumb${row.round ? ' is-round' : ''}`}>
                  <AlbumCover src={row.coverUrl} alt="" title={row.title} round={row.round} />
                </span>
              )}
              <span className="min-w-0">
                <span className="na-list-title block">{row.title}</span>
                {row.secondary && <span className="na-list-sub block">{row.secondary}</span>}
              </span>
            </span>
            <span className="na-list-value">{row.value}</span>
          </>
        )
        return (
          <li key={row.id}>
            {row.href ? (
              <Link to={row.href} className="na-list-row">{content}</Link>
            ) : (
              <div className="na-list-row">{content}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

// ── Layout pieces ────────────────────────────────────────────────────────────

/** Soft coloured glow behind a hero cover. */
export function NebulaCover({ coverUrl, title, href }: { coverUrl: string | null; title: string; href?: string }) {
  const cover = (
    <div className="na-hero-cover-wrap relative z-[1]">
      <AlbumCover src={coverUrl} alt={`${title} cover`} title={title} loading="eager" />
    </div>
  )
  return (
    <div className="relative inline-block">
      <div aria-hidden className="pointer-events-none absolute" style={{ inset: -56 }}>
        <div className="absolute inset-0 rounded-full" style={{ background: 'radial-gradient(circle at 50% 50%, rgba(167,139,250,0.45) 0%, transparent 68%)', filter: 'blur(28px)' }} />
        <div className="absolute rounded-full" style={{ inset: 24, background: 'radial-gradient(circle at 60% 40%, rgba(56,189,248,0.28) 0%, transparent 70%)', filter: 'blur(22px)' }} />
        <div className="absolute rounded-full" style={{ inset: 40, background: 'radial-gradient(circle at 40% 60%, rgba(244,114,182,0.18) 0%, transparent 70%)', filter: 'blur(30px)' }} />
      </div>
      {href ? <Link to={href} aria-label={`Open ${title}`}>{cover}</Link> : cover}
    </div>
  )
}

export function StatsSection({ numeral, title, subLabel, children }: { numeral: string; title: string; subLabel: string; children: ReactNode }) {
  return (
    <section>
      <Horizon label={`${numeral} · ${title}`} />
      <div className="na-section-header">
        <span className="na-roman">{numeral}</span>
        <h2 className="na-section-title">{title}</h2>
        <span className="na-section-sub">{subLabel}</span>
      </div>
      {children}
    </section>
  )
}

export function StatCard({ label, rows, emptyText, isLoading = false }: { label: string; rows: StatRow[]; emptyText?: string; isLoading?: boolean }) {
  return (
    <div className="na-card" style={{ padding: '16px 20px' }} aria-busy={isLoading || undefined}>
      <p className="na-card-heading">{label}</p>
      <div style={{ opacity: isLoading ? 0.4 : 1, transition: 'opacity 0.3s' }}>
        <StatList rows={rows} emptyText={emptyText} />
      </div>
    </div>
  )
}

/** The best album, big, with the next nine beside it. */
export function TopAlbumsHero({ albums, link, label }: { albums: RankedAlbumStat[]; link: ReviewLinker; label: string }) {
  const hero = albums[0]
  if (!hero) {
    return <p className="my-10 text-sm text-ink-3">No album scores yet. Give an album a conclusion score and it will show up here.</p>
  }
  return (
    <div className="na-hero">
      <div className="na-hero-left">
        <NebulaCover coverUrl={hero.coverUrl} title={hero.title} href={link(hero.userSavedAlbumId)} />
        <div className="mt-5 max-w-[300px] text-center">
          <Link to={link(hero.userSavedAlbumId)} className="block truncate text-[15px] font-bold text-ink hover:underline">{hero.title}</Link>
          <p className="mt-1 text-sm text-ink-3">{hero.artistName}</p>
        </div>
      </div>
      <div className="na-hero-right">
        <p className="na-kicker">{label}</p>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="na-display-num" style={{ fontSize: 88 }}>{formatScore(hero.value)}</span>
          <span className="font-mono text-sm text-ink-3">/ 10</span>
        </div>
        <div className="mt-6">
          <StatList rows={albumsToRows(albums.slice(1), 'score', link, 2)} />
        </div>
      </div>
    </div>
  )
}

export function Ledger({ totalWords, favoriteWords, caption }: { totalWords: number; favoriteWords: FavoriteWordStat[]; caption: string }) {
  return (
    <section>
      <Horizon label="The ledger" />
      <div className="na-card na-ledger">
        <div>
          <p className="na-kicker mb-1.5">Words written</p>
          <p className="na-display-num block" style={{ fontSize: 68 }}>
            <AnimatedCounter target={totalWords} />
          </p>
          <p className="na-col-label mt-2">{caption}</p>
        </div>
        <div>
          <p className="mb-3.5 text-[13px] font-semibold text-ink">Most-used words</p>
          {favoriteWords.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {favoriteWords.map((item) => (
                <span key={item.word} className="na-word-pill">
                  {item.word}
                  <span>{item.count.toLocaleString()}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-3">No words yet.</p>
          )}
        </div>
      </div>
    </section>
  )
}
