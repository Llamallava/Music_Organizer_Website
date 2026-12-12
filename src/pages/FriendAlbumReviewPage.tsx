import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import AlbumCover from '../components/AlbumCover'
import { Button, ButtonLink } from '../components/ui/Button'
import { ChevronLeftIcon, ChevronRightIcon, ListIcon, MusicIcon } from '../components/ui/icons'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { AlbumSidebar } from '../components/workspace/AlbumSidebar'
import { useScrollLock, useWorkspaceDrawers } from '../components/workspace/hooks'
import { LyricsPanel } from '../components/workspace/LyricsPanel'
import {
  CONCLUSION_KEY,
  findSection,
  paramFromSection,
  sectionFromParam,
  sectionLabel,
  sectionOrder,
  trackNumberOf,
  type SectionKey,
} from '../components/workspace/sections'
import { accentStyle, useAlbumAccent } from '../hooks/useAlbumAccent'
import { useAsync } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getFriendsOverviewForCurrentUser } from '../lib/db/friendsData'
import { getAlbumWorkspaceForUser, type AlbumWorkspace } from '../lib/db/reviewsData'
import { formatDuration, formatScoreFixed, getDisplayName, toPossessive } from '../lib/format'

type LoadedFriendReview =
  | { kind: 'ok'; workspace: AlbumWorkspace; friendName: string }
  | { kind: 'not-friend' }
  | { kind: 'missing'; friendName: string }

function FriendAlbumReviewPage() {
  const { friendUserId = '', userSavedAlbumId = '' } = useParams()
  const review = useAsync(`friend-review:${friendUserId}:${userSavedAlbumId}`, async (): Promise<LoadedFriendReview> => {
    const [overview, workspace] = await Promise.all([
      getFriendsOverviewForCurrentUser(),
      getAlbumWorkspaceForUser(friendUserId, userSavedAlbumId),
    ])
    const friend = overview.friends.find((entry) => entry.userId === friendUserId)
    if (!friend) return { kind: 'not-friend' }
    const friendName = getDisplayName(friend.username, friend.friendCode)
    return workspace ? { kind: 'ok', workspace, friendName } : { kind: 'missing', friendName }
  })
  const data = review.data
  useDocumentTitle(data?.kind === 'ok' ? `${toPossessive(data.friendName)} ${data.workspace.album.title}` : null)

  if (review.error && !data) {
    return (
      <main className="ws-page grid place-items-center">
        <ErrorState title="Couldn't open this review" message={review.error} onRetry={review.reload} />
      </main>
    )
  }
  if (!data) {
    return (
      <main className="ws-page grid place-items-center">
        <LoadingState label="Opening review…" />
      </main>
    )
  }
  if (data.kind !== 'ok') {
    return (
      <main className="ws-page grid place-items-center">
        <EmptyState
          title={data.kind === 'not-friend' ? 'Not in your friends list' : 'Review not found'}
          action={<ButtonLink to={data.kind === 'not-friend' ? '/friends' : `/friends/${friendUserId}`} variant="primary">Go back</ButtonLink>}
        >
          {data.kind === 'not-friend'
            ? "You can only read reviews from people you've added as friends."
            : `${data.friendName} may have removed this album.`}
        </EmptyState>
      </main>
    )
  }

  return <FriendWorkspace workspace={data.workspace} friendName={data.friendName} friendUserId={friendUserId} />
}

function FriendWorkspace({ workspace, friendName, friendUserId }: { workspace: AlbumWorkspace; friendName: string; friendUserId: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [tracksOpen, setTracksOpen] = useState(false)
  const [lyricsOpen, setLyricsOpen] = useState(false)
  useScrollLock()
  useWorkspaceDrawers({ tracksOpen, lyricsOpen, setTracksOpen, setLyricsOpen })
  const accent = useAlbumAccent(workspace.album.coverUrl)

  const { album, tracks } = workspace
  const order = sectionOrder(tracks)
  const activeKey = sectionFromParam(searchParams.get('track'), tracks)
  const activeIndex = order.indexOf(activeKey)
  const isConclusion = activeKey === CONCLUSION_KEY
  const activeTrackNumber = trackNumberOf(activeKey)
  const activeTrack = tracks.find((track) => track.trackNumber === activeTrackNumber) ?? null
  const section = findSection(workspace, activeKey)
  const previousKey = order[activeIndex - 1]
  const nextKey = order[activeIndex + 1]

  const select = (key: SectionKey) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('track', paramFromSection(key))
        return next
      },
      { replace: true },
    )
    setTracksOpen(false)
  }

  const summaryFor = (key: SectionKey) => {
    const found = findSection(workspace, key)
    return { score: found?.score ?? null, interlude: found?.isInterlude ?? false }
  }

  const notes: { label: string; text: string }[] = isConclusion
    ? [{ label: 'Notes', text: section?.notesLyrically ?? '' }]
    : [
        { label: 'Lyrically', text: section?.notesLyrically ?? '' },
        { label: 'Sonically', text: section?.notesSonically ?? '' },
      ]

  return (
    <main className="ws-page" style={accentStyle(accent)}>
      <div className="ws-shell">
        <AlbumSidebar album={album} tracks={tracks} summaryFor={summaryFor} activeKey={activeKey} onSelect={select} isOpen={tracksOpen} />

        <section className="ws-panel ws-main" aria-label={`${toPossessive(friendName)} review`}>
          <div className="ws-mobile-album">
            <Button variant="secondary" size="sm" className="ws-drawer-toggle for-tracks" onClick={() => setTracksOpen(true)} aria-label="Show tracklist">
              <ListIcon size={15} /> Tracks
            </Button>
            <AlbumCover src={album.coverUrl} alt="" title={album.title} loading="eager" />
            <div className="ws-mobile-album-text">
              <p className="text-sm font-semibold text-ink">{album.title}</p>
              <p className="text-xs text-ink-3">{album.artistName}</p>
            </div>
          </div>

          <header className="ws-head">
            <div className="ws-head-text">
              <p className="eyebrow">
                <Link to={`/friends/${friendUserId}`} className="hover:text-ink">{toPossessive(friendName)} review</Link>
                {' · '}
                {isConclusion ? 'Album conclusion' : `Track ${activeTrackNumber} of ${tracks.length}`}
              </p>
              <h2 className="ws-head-title">{isConclusion ? 'Conclusion' : (activeTrack?.title ?? `Track ${activeTrackNumber}`)}</h2>
              <div className="ws-head-meta">
                {activeTrack?.durationSeconds ? <span className="font-mono">{formatDuration(activeTrack.durationSeconds)}</span> : null}
                {section?.isInterlude && <span className="chip">Interlude</span>}
                {!isConclusion && (
                  <Button variant="secondary" size="sm" className="ws-drawer-toggle for-lyrics" onClick={() => setLyricsOpen(true)}>
                    <MusicIcon size={14} /> Lyrics
                  </Button>
                )}
              </div>
            </div>
            <div className="ws-score">
              <div className="ws-score-row">
                <span className="ws-score-input grid place-items-center" aria-label="Score">
                  {section?.score !== null && section?.score !== undefined ? formatScoreFixed(section.score) : '–'}
                </span>
                <span className="ws-score-of">/10</span>
              </div>
            </div>
          </header>

          <div className="ws-editor flex-col overflow-y-auto" style={{ borderTop: '1px solid rgba(42, 37, 72, 0.7)' }}>
            {notes.map((note) => (
              <div key={note.label} className="ws-readonly" style={{ flex: 'none' }}>
                {notes.length > 1 && <h3 className="eyebrow">{note.label}</h3>}
                {note.text.trim() ? note.text : <span className="ws-readonly-empty">Nothing written here.</span>}
              </div>
            ))}
          </div>

          <footer className="ws-foot">
            <div className="ws-foot-nav">
              <Button variant="ghost" size="sm" onClick={() => previousKey && select(previousKey)} disabled={!previousKey} aria-label="Previous section">
                <ChevronLeftIcon size={16} />
                {previousKey && <span>{sectionLabel(previousKey, tracks)}</span>}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => nextKey && select(nextKey)} disabled={!nextKey} aria-label="Next section">
                {nextKey && <span>{sectionLabel(nextKey, tracks)}</span>}
                <ChevronRightIcon size={16} />
              </Button>
            </div>
            <span className="ws-foot-status">Read-only</span>
          </footer>
        </section>

        <LyricsPanel
          track={activeTrack}
          text={activeTrack?.lyrics ?? ''}
          isEdited={false}
          isOpen={lyricsOpen}
          onClose={() => setLyricsOpen(false)}
        />
      </div>

      {tracksOpen && <div className="ws-scrim for-tracks" onClick={() => setTracksOpen(false)} />}
      {lyricsOpen && <div className="ws-scrim for-lyrics" onClick={() => setLyricsOpen(false)} />}
    </main>
  )
}

export default FriendAlbumReviewPage
