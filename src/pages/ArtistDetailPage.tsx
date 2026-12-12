import { Link, useParams } from 'react-router-dom'
import { AlbumCard, AlbumGrid, AlbumGridSkeleton } from '../components/album/AlbumCard'
import AlbumCover from '../components/AlbumCover'
import { Ledger, StatCard, StatList, StatsSection, TopAlbumsHero } from '../components/StatsModules'
import { albumsToRows, ownReviewLink, songsToRows } from '../lib/statRows'
import { ButtonLink } from '../components/ui/Button'
import { Horizon } from '../components/ui/Layout'
import { EmptyState, ErrorState } from '../components/ui/States'
import { useAsync } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { listLibraryForCurrentUser } from '../lib/db/reviewsData'
import { getArtistStatsForCurrentUser, type AlbumSongRanking } from '../lib/db/statsData'
import { getArtistImageUrls } from '../lib/external/spotifyArtistImages'
import { formatScore, pluralize, releaseYear } from '../lib/format'

function AlbumRankingCard({ ranking }: { ranking: AlbumSongRanking }) {
  const href = ownReviewLink(ranking.userSavedAlbumId)
  return (
    <div className="na-card" style={{ padding: '16px 20px' }}>
      <Link to={href} className="mb-3.5 flex items-center gap-3 hover:[&_p:first-child]:underline">
        <div className="w-10 shrink-0">
          <AlbumCover src={ranking.coverUrl} alt="" title={ranking.albumTitle} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold text-ink">{ranking.albumTitle}</p>
          <p className="na-col-label">{releaseYear(ranking.releaseDate) || 'Songs by score'}</p>
        </div>
      </Link>
      <StatList
        emptyText="No scored tracks yet."
        rows={ranking.songs.map((song, index) => ({
          id: `${song.userSavedAlbumId}:${song.trackNumber}`,
          rank: index + 1,
          title: song.trackTitle,
          value: formatScore(song.value),
          href: ownReviewLink(song.userSavedAlbumId, song.trackNumber),
        }))}
      />
    </div>
  )
}

function ArtistDetailPage() {
  const { artistName = '' } = useParams()
  useDocumentTitle(artistName)
  const stats = useAsync(`artist-stats:${artistName}`, () => getArtistStatsForCurrentUser(artistName))
  const library = useAsync('library:artist-page', listLibraryForCurrentUser)
  const image = useAsync(`artist-image:${artistName}`, async () => (await getArtistImageUrls([artistName])).get(artistName) ?? null)

  // Library summaries carry review progress; fall back to the plain album list while they load.
  const albums = stats.data?.albums ?? []
  const summaryById = new Map((library.data ?? []).map((album) => [album.userSavedAlbumId, album]))
  const data = stats.data

  return (
    <div className="na-page">
      <main className="na-content">
        <header className="page-header">
          <div className="flex min-w-0 items-center gap-5">
            <div className="w-24 shrink-0 sm:w-28">
              <AlbumCover src={image.data ?? albums[0]?.coverUrl ?? null} alt="" title={artistName} round className="cover-halo" loading="eager" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow mb-1">Artist</p>
              <h1 className="page-title">{artistName}</h1>
              {data && <p className="page-subtitle">{pluralize(albums.length, 'album')} in your library</p>}
            </div>
          </div>
        </header>

        {stats.error && <ErrorState title="Couldn't load this artist" message={stats.error} onRetry={stats.reload} />}
        {stats.isLoading && <AlbumGridSkeleton count={6} />}

        {data && albums.length === 0 && (
          <EmptyState title="No albums by this artist" action={<ButtonLink to={`/reviews/add?artist=${encodeURIComponent(artistName)}`} variant="primary">Find their albums</ButtonLink>}>
            Albums you add by {artistName} will be collected here.
          </EmptyState>
        )}

        {data && albums.length > 0 && (
          <>
            <AlbumGrid>
              {[...albums]
                .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
                .map((album) => {
                  const summary = summaryById.get(album.userSavedAlbumId)
                  return (
                    <AlbumCard
                      key={album.userSavedAlbumId}
                      album={{ ...album, ...summary, id: album.userSavedAlbumId }}
                      to={ownReviewLink(album.userSavedAlbumId)}
                      meta={releaseYear(album.releaseDate) || null}
                    />
                  )
                })}
            </AlbumGrid>

            <Horizon label="I · Albums" />
            <TopAlbumsHero albums={data.topAlbumsByConclusionScore} link={ownReviewLink} label="Their albums · by album score" />

            <StatsSection numeral="II" title="Songs" subLabel="By score">
              <div className="na-2col">
                <StatCard label="Top songs" rows={songsToRows(data.topSongsByScore, 'score', ownReviewLink, false)} />
                <StatCard label="Top interludes" rows={songsToRows(data.topInterludeSongs, 'score', ownReviewLink, false)} emptyText="No interludes scored yet." />
              </div>
            </StatsSection>

            <StatsSection numeral="III" title="Albums" subLabel="By average & words">
              <div className="na-2col">
                <StatCard label="Albums by track average" rows={albumsToRows(data.topAlbumsByTrackAverage, 'score', ownReviewLink)} />
                <StatCard label="Albums by words" rows={albumsToRows(data.topAlbumsByWordsWritten, 'words', ownReviewLink)} />
              </div>
            </StatsSection>

            <StatsSection numeral="IV" title="Words written" subLabel="By count">
              <div className="na-2col">
                <StatCard label="Songs by words" rows={songsToRows(data.topSongsByWordsWritten, 'words', ownReviewLink, false)} />
              </div>
            </StatsSection>

            {data.albumSongRankings.length > 0 && (
              <StatsSection numeral="V" title="Song rankings" subLabel="Per album">
                <div className="na-2col">
                  {data.albumSongRankings.map((ranking) => (
                    <AlbumRankingCard key={ranking.userSavedAlbumId} ranking={ranking} />
                  ))}
                </div>
              </StatsSection>
            )}

            <Ledger totalWords={data.grandTotalWordsWritten} favoriteWords={data.favoriteWords} caption={`Across your ${artistName} reviews`} />
          </>
        )}
      </main>
    </div>
  )
}

export default ArtistDetailPage
