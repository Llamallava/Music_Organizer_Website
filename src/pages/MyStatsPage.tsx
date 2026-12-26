import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrangeSections } from '../components/customStats/ArrangeSections'
import { CustomStatDialog } from '../components/customStats/CustomStatDialog'
import { CustomStatSection } from '../components/customStats/CustomStatSection'
import { EntryDialog } from '../components/customStats/EntryDialog'
import { FriendHeader } from '../components/FriendHeader'
import { friendName, useFriend } from '../hooks/useFriend'
import { Ledger, StatCard, StatsSection, TopAlbumsHero } from '../components/StatsModules'
import { albumsToRows, artistsToRows, friendReviewLink, ownReviewLink, songsToRows, type ReviewLinker } from '../lib/statRows'
import { Button, ButtonLink } from '../components/ui/Button'
import { ListIcon, PlusIcon, UsersIcon } from '../components/ui/icons'
import { Horizon, PageHeader } from '../components/ui/Layout'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAsync, type AsyncResult } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BUILT_IN_TITLES, resolveSections, toRoman, type BuiltInSection, type CustomStat } from '../lib/customStats'
import { getCustomStatsPageForCurrentUser, getCustomStatsPageForUser, saveSectionOrderForCurrentUser, type CustomStatsPage } from '../lib/db/customStatsData'
import { getMyStatsForCurrentUser, getStatsForUser, type MyStatsData } from '../lib/db/statsData'
import { getArtistImageUrls } from '../lib/external/spotifyArtistImages'
import { toPossessive } from '../lib/format'

function MyStatsPage() {
  const { friendUserId } = useParams()
  return friendUserId ? <FriendStats friendUserId={friendUserId} /> : <OwnStats />
}

function OwnStats() {
  const navigate = useNavigate()
  const toast = useToast()
  const stats = useAsync('stats:me', getMyStatsForCurrentUser)
  const custom = useAsync('custom-stats:me', getCustomStatsPageForCurrentUser)
  const [isArranging, setIsArranging] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [addingTo, setAddingTo] = useState<CustomStat | null>(null)

  const changeSectionOrder = (sectionOrder: string[]) => {
    custom.setData((current) => ({ ...current, sectionOrder }))
    saveSectionOrderForCurrentUser(sectionOrder).catch((error: unknown) => {
      toast({ message: error instanceof Error ? error.message : "Couldn't save the new layout.", tone: 'error' })
      custom.reload()
    })
  }

  return (
    <div className="na-page">
      <main className="na-content">
        <PageHeader
          title="Your stats"
          subtitle="Your highest-rated albums and songs, everything you've written, and the lists you rank yourself."
          actions={
            isArranging ? (
              <Button variant="primary" onClick={() => setIsArranging(false)}>Done</Button>
            ) : (
              <>
                <Button variant="primary" onClick={() => setIsCreating(true)} disabled={!custom.data}><PlusIcon size={16} /> New custom stat</Button>
                <Button onClick={() => setIsArranging(true)} disabled={!custom.data}><ListIcon size={16} /> Arrange</Button>
                <ButtonLink to="/artists" variant="secondary"><UsersIcon size={16} /> Your artists</ButtonLink>
              </>
            )
          }
        />
        {isArranging && custom.data ? (
          <ArrangeSections sections={resolveSections(custom.data.sectionOrder, custom.data.stats)} onChange={changeSectionOrder} />
        ) : (
          <StatsBody stats={stats} custom={custom} link={ownReviewLink} linkArtists customStatHref={(id) => `/stats/custom/${id}`} onAddEntry={setAddingTo} />
        )}

        {isCreating && <CustomStatDialog onClose={() => setIsCreating(false)} onSaved={(id) => navigate(`/stats/custom/${id}`)} />}
        {addingTo && <EntryDialog stat={addingTo} onClose={() => setAddingTo(null)} onSaved={() => { setAddingTo(null); custom.reload() }} />}
      </main>
    </div>
  )
}

function FriendStats({ friendUserId }: { friendUserId: string }) {
  const friend = useFriend(friendUserId)
  const stats = useAsync(friend.data ? `stats:${friendUserId}` : null, () => getStatsForUser(friendUserId))
  const custom = useAsync(friend.data ? `custom-stats:${friendUserId}` : null, () => getCustomStatsPageForUser(friendUserId))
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
            <StatsBody
              stats={stats}
              custom={custom}
              link={friendReviewLink(friendUserId)}
              linkArtists={false}
              customStatHref={(id) => `/friends/${friendUserId}/stats/custom/${id}`}
            />
          </>
        )}
      </main>
    </div>
  )
}

type StatsBodyProps = {
  stats: AsyncResult<MyStatsData>
  custom: AsyncResult<CustomStatsPage>
  link: ReviewLinker
  linkArtists: boolean
  customStatHref: (statId: string) => string
  /** Only for your own stats. */
  onAddEntry?: (stat: CustomStat) => void
}

function StatsBody({ stats, custom, link, linkArtists, customStatHref, onAddEntry }: StatsBodyProps) {
  const artistNames = stats.data?.topArtistsByScore.map((artist) => artist.artistName) ?? []
  const images = useAsync(artistNames.length ? `artist-images:${artistNames.join('|')}` : null, () => getArtistImageUrls(artistNames))

  if (stats.error) return <ErrorState title="Couldn't load stats" message={stats.error} onRetry={stats.reload} />
  // Wait for the layout too, so sections don't jump. If only that fails, the default layout still works.
  if (!stats.data || (!custom.data && !custom.error)) return <LoadingState label="Crunching the numbers…" />
  const data = stats.data

  const renderBuiltIn = (id: BuiltInSection, numeral: string): ReactNode => {
    const title = BUILT_IN_TITLES[id]
    switch (id) {
      case 'albums':
        return (
          <section>
            <Horizon label={`${numeral} · ${title}`} />
            <TopAlbumsHero albums={data.topAlbumsByConclusionScore} link={link} label="Top albums · by album score" />
          </section>
        )
      case 'songs':
        return (
          <StatsSection numeral={numeral} title={title} subLabel="By score">
            <div className="na-2col">
              <StatCard label="Top songs" rows={songsToRows(data.topSongsByScore, 'score', link)} />
              <StatCard label="Top interludes" rows={songsToRows(data.topInterludeSongs, 'score', link)} emptyText="No interludes scored yet." />
            </div>
          </StatsSection>
        )
      case 'averages':
        return (
          <StatsSection numeral={numeral} title={title} subLabel="By average">
            <div className="na-2col">
              <StatCard label="Albums by track average" rows={albumsToRows(data.topAlbumsByTrackAverage, 'score', link)} />
              <StatCard label="Top artists" rows={artistsToRows(data.topArtistsByScore, images.data, linkArtists)} isLoading={images.isLoading} />
            </div>
          </StatsSection>
        )
      case 'words':
        return (
          <StatsSection numeral={numeral} title={title} subLabel="By count">
            <div className="na-2col">
              <StatCard label="Albums by words" rows={albumsToRows(data.topAlbumsByWordsWritten, 'words', link)} />
              <StatCard label="Songs by words" rows={songsToRows(data.topSongsByWordsWritten, 'words', link)} />
            </div>
          </StatsSection>
        )
      case 'ledger':
        return <Ledger totalWords={data.grandTotalWordsWritten} favoriteWords={data.favoriteWords} caption="Across every review" />
    }
  }

  const sections = resolveSections(custom.data?.sectionOrder ?? [], custom.data?.stats ?? [])
  // The ledger is a footnote, not a numbered section.
  const numbered = sections.filter((section) => section.key !== 'ledger')

  return (
    <>
      {custom.error && (
        <div className="notice notice-error flex items-center gap-3">
          <span className="flex-1">Couldn't load custom stats. {custom.error}</span>
          <Button size="sm" onClick={custom.reload}>Try again</Button>
        </div>
      )}
      {sections.map((section) => {
        const numeral = toRoman(numbered.indexOf(section) + 1)
        if (section.kind === 'built-in') return <div key={section.key}>{renderBuiltIn(section.id, numeral)}</div>
        return (
          <CustomStatSection
            key={section.key}
            stat={section.stat}
            numeral={numeral}
            href={customStatHref(section.stat.id)}
            link={link}
            linkArtists={linkArtists}
            onAdd={onAddEntry && (() => onAddEntry(section.stat))}
          />
        )
      })}
    </>
  )
}

export default MyStatsPage
