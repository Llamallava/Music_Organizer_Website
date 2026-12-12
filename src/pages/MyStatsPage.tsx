import { useParams } from 'react-router-dom'
import { FriendHeader } from '../components/FriendHeader'
import { friendName, useFriend } from '../hooks/useFriend'
import { Ledger, StatCard, StatsSection, TopAlbumsHero } from '../components/StatsModules'
import { albumsToRows, artistsToRows, friendReviewLink, ownReviewLink, songsToRows, type ReviewLinker } from '../lib/statRows'
import { ButtonLink } from '../components/ui/Button'
import { UsersIcon } from '../components/ui/icons'
import { Horizon, PageHeader } from '../components/ui/Layout'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useAsync, type AsyncResult } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getMyStatsForCurrentUser, getStatsForUser, type MyStatsData } from '../lib/db/statsData'
import { getArtistImageUrls } from '../lib/external/spotifyArtistImages'
import { toPossessive } from '../lib/format'

function MyStatsPage() {
  const { friendUserId } = useParams()
  return friendUserId ? <FriendStats friendUserId={friendUserId} /> : <OwnStats />
}

function OwnStats() {
  const stats = useAsync('stats:me', getMyStatsForCurrentUser)
  return (
    <div className="na-page">
      <main className="na-content">
        <PageHeader
          title="Your stats"
          subtitle="Your highest-rated albums and songs, and everything you've written."
          actions={<ButtonLink to="/artists" variant="secondary"><UsersIcon size={16} /> Your artists</ButtonLink>}
        />
        <StatsBody stats={stats} link={ownReviewLink} linkArtists />
      </main>
    </div>
  )
}

function FriendStats({ friendUserId }: { friendUserId: string }) {
  const friend = useFriend(friendUserId)
  const stats = useAsync(friend.data ? `stats:${friendUserId}` : null, () => getStatsForUser(friendUserId))
  useDocumentTitle(friend.data ? `${toPossessive(friendName(friend.data))} stats` : null)

  return (
    <div className="na-page">
      <main className="na-content">
        {friend.error && <ErrorState message={friend.error} onRetry={friend.reload} />}
        {friend.isLoading && <LoadingState />}
        {friend.data === null && (
          <EmptyState title="Not in your friends list" action={<ButtonLink to="/friends" variant="primary">Go to friends</ButtonLink>}>
            You can only see stats for people you've added as friends.
          </EmptyState>
        )}
        {friend.data && (
          <>
            <FriendHeader friend={friend.data} />
            <StatsBody stats={stats} link={friendReviewLink(friendUserId)} linkArtists={false} />
          </>
        )}
      </main>
    </div>
  )
}

function StatsBody({ stats, link, linkArtists }: { stats: AsyncResult<MyStatsData>; link: ReviewLinker; linkArtists: boolean }) {
  const artistNames = stats.data?.topArtistsByScore.map((artist) => artist.artistName) ?? []
  const images = useAsync(artistNames.length ? `artist-images:${artistNames.join('|')}` : null, () => getArtistImageUrls(artistNames))

  if (stats.error) return <ErrorState title="Couldn't load stats" message={stats.error} onRetry={stats.reload} />
  if (!stats.data) return <LoadingState label="Crunching the numbers…" />
  const data = stats.data

  return (
    <>
      <Horizon label="I · Albums" />
      <TopAlbumsHero albums={data.topAlbumsByConclusionScore} link={link} label="Top albums · by album score" />

      <StatsSection numeral="II" title="Songs" subLabel="By score">
        <div className="na-2col">
          <StatCard label="Top songs" rows={songsToRows(data.topSongsByScore, 'score', link)} />
          <StatCard label="Top interludes" rows={songsToRows(data.topInterludeSongs, 'score', link)} emptyText="No interludes scored yet." />
        </div>
      </StatsSection>

      <StatsSection numeral="III" title="Albums & artists" subLabel="By average">
        <div className="na-2col">
          <StatCard label="Albums by track average" rows={albumsToRows(data.topAlbumsByTrackAverage, 'score', link)} />
          <StatCard label="Top artists" rows={artistsToRows(data.topArtistsByScore, images.data, linkArtists)} isLoading={images.isLoading} />
        </div>
      </StatsSection>

      <StatsSection numeral="IV" title="Words written" subLabel="By count">
        <div className="na-2col">
          <StatCard label="Albums by words" rows={albumsToRows(data.topAlbumsByWordsWritten, 'words', link)} />
          <StatCard label="Songs by words" rows={songsToRows(data.topSongsByWordsWritten, 'words', link)} />
        </div>
      </StatsSection>

      <Ledger totalWords={data.grandTotalWordsWritten} favoriteWords={data.favoriteWords} caption="Across every review" />
    </>
  )
}

export default MyStatsPage
