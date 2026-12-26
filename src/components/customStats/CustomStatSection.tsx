import { useAsync } from '../../hooks/useAsync'
import { ENTRY_TYPES, entriesToRows, PREVIEW_COUNT, type CustomStat } from '../../lib/customStats'
import { getArtistImageUrls } from '../../lib/external/spotifyArtistImages'
import type { ReviewLinker } from '../../lib/statRows'
import { StatList, StatsSection } from '../StatsModules'
import { Button, ButtonLink } from '../ui/Button'
import { ArrowRightIcon, PlusIcon } from '../ui/icons'

type CustomStatSectionProps = {
  stat: CustomStat
  numeral: string
  /** The stat's own page. */
  href: string
  link: ReviewLinker
  linkArtists: boolean
  /** Only for your own stats. */
  onAdd?: () => void
}

/** A custom stat on the stats page: the top of the list, with a link to the rest. */
export function CustomStatSection({ stat, numeral, href, link, linkArtists, onAdd }: CustomStatSectionProps) {
  const artistNames = stat.entryType === 'artist' ? stat.ranked.slice(0, PREVIEW_COUNT).map((entry) => entry.artistName) : []
  const images = useAsync(artistNames.length ? `artist-images:${artistNames.join('|')}` : null, () => getArtistImageUrls(artistNames), { keepPrevious: true })

  return (
    <StatsSection numeral={numeral} title={stat.name} subLabel={ENTRY_TYPES[stat.entryType].plural}>
      <div className="na-card mt-4" style={{ padding: '16px 20px' }}>
        <StatList rows={entriesToRows(stat, images.data, link, linkArtists)} emptyText="Nothing ranked yet." />
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {onAdd && <Button size="sm" variant="ghost" onClick={onAdd}><PlusIcon size={14} /> Add entry</Button>}
          <ButtonLink size="sm" to={href} aria-label={`Open ${stat.name}`}>
            {stat.ranked.length > PREVIEW_COUNT ? `Show all ${stat.ranked.length}` : 'Open'} <ArrowRightIcon size={14} />
          </ButtonLink>
        </div>
      </div>
    </StatsSection>
  )
}
