// Custom stats: ranked lists the user orders by hand. Pure rules and display
// helpers; queries live in lib/db/customStatsData.

import { formatTimestamp } from './format'
import type { ReviewLinker, StatRow } from './statRows'

export type EntryType = 'moment' | 'song' | 'album' | 'artist'

export const MAX_STAT_SIZE = 100
export const MAX_STAT_NAME = 80
export const MAX_LABEL = 120
export const MAX_NOTE = 2000
/** How many entries the stats page shows before linking to the full list. */
export const PREVIEW_COUNT = 10

export const ENTRY_TYPES: Record<EntryType, { label: string; plural: string; pick: string; hint: string }> = {
  moment: { label: 'Moment in a song', plural: 'Moments', pick: 'song', hint: 'Riffs, solos, breakdowns: a named part of a song, with a start and end time.' },
  song: { label: 'Song', plural: 'Songs', pick: 'song', hint: 'Whole songs from albums in your library.' },
  album: { label: 'Album', plural: 'Albums', pick: 'album', hint: 'Albums in your library.' },
  artist: { label: 'Artist', plural: 'Artists', pick: 'artist', hint: 'Artists with an album in your library.' },
}

export const SUGGESTIONS: { name: string; entryType: EntryType }[] = [
  { name: 'Top riffs', entryType: 'moment' },
  { name: 'Best solos', entryType: 'moment' },
  { name: 'Best openers', entryType: 'song' },
  { name: 'Best album art', entryType: 'album' },
  { name: 'Best vocalists', entryType: 'artist' },
]

export type CustomStatEntry = {
  id: string
  /** The song, album or artist this entry is about. */
  title: string
  artistName: string
  coverUrl: string | null
  /** Null for artists, which aren't tied to one album. */
  userSavedAlbumId: string | null
  trackNumber: number | null
  /** Moments only. */
  label: string | null
  startSeconds: number | null
  endSeconds: number | null
  note: string
}

export type CustomStat = {
  id: string
  name: string
  entryType: EntryType
  size: number
  ranked: CustomStatEntry[]
  /** Entries that didn't make the list. Always empty for a friend's stat. */
  bench: CustomStatEntry[]
}

export const entryHeading = (entry: CustomStatEntry) => entry.label ?? entry.title

export const entryDetail = (entry: CustomStatEntry, entryType: EntryType) => {
  if (entryType === 'moment') return `${entry.title} · ${entry.artistName}`
  return entryType === 'artist' ? undefined : entry.artistName
}

export const entryTime = (entry: CustomStatEntry) =>
  entry.startSeconds === null || entry.endSeconds === null ? '' : `${formatTimestamp(entry.startSeconds)}–${formatTimestamp(entry.endSeconds)}`

/** Artists link to their page, which only exists for your own library. */
export const entryHref = (entry: CustomStatEntry, link: ReviewLinker, linkArtists: boolean) => {
  if (entry.userSavedAlbumId) return link(entry.userSavedAlbumId, entry.trackNumber ?? undefined)
  return linkArtists ? `/artists/${encodeURIComponent(entry.artistName)}` : undefined
}

export const entriesToRows = (
  stat: CustomStat,
  images: Map<string, string | null> | undefined,
  link: ReviewLinker,
  linkArtists: boolean,
): StatRow[] =>
  stat.ranked.slice(0, PREVIEW_COUNT).map((entry, index) => ({
    id: entry.id,
    rank: index + 1,
    title: entryHeading(entry),
    secondary: entryDetail(entry, stat.entryType),
    value: entryTime(entry),
    coverUrl: stat.entryType === 'artist' ? (images?.get(entry.artistName) ?? null) : entry.coverUrl,
    round: stat.entryType === 'artist',
    href: entryHref(entry, link, linkArtists),
  }))

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

/** Ranked and benched entry ids, in order. */
export type StatOrder = { ranked: string[]; bench: string[] }

/** When more entries are ranked than there are places, the last ones go to the front of the bench. */
export const fitToSize = ({ ranked, bench }: StatOrder, size: number): StatOrder =>
  ranked.length <= size ? { ranked, bench } : { ranked: ranked.slice(0, size), bench: [...ranked.slice(size), ...bench] }

/**
 * Moves an entry one place up or down, crossing between the ranking and the bench.
 * Moving up into a full ranking swaps with the last ranked entry.
 */
export const stepEntry = (order: StatOrder, id: string, direction: -1 | 1, size: number): StatOrder => {
  const ranked = [...order.ranked]
  const bench = [...order.bench]
  const list = ranked.includes(id) ? ranked : bench
  const from = list.indexOf(id)
  const to = from + direction
  if (from === -1) return order

  if (to >= 0 && to < list.length) {
    ;[list[from], list[to]] = [list[to], list[from]]
  } else if (list === ranked && direction === 1) {
    ranked.pop()
    bench.unshift(id)
  } else if (list === bench && direction === -1) {
    bench.shift()
    if (ranked.length >= size) bench.unshift(...ranked.splice(size - 1))
    ranked.push(id)
  } else {
    return order
  }
  return { ranked, bench }
}

export const orderOf = (stat: CustomStat): StatOrder => ({
  ranked: stat.ranked.map((entry) => entry.id),
  bench: stat.bench.map((entry) => entry.id),
})

export const applyOrder = (stat: CustomStat, order: StatOrder): CustomStat => {
  const byId = new Map([...stat.ranked, ...stat.bench].map((entry) => [entry.id, entry]))
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  return { ...stat, ranked: pick(order.ranked), bench: pick(order.bench) }
}

// ---------------------------------------------------------------------------
// Stats page sections
// ---------------------------------------------------------------------------

export const BUILT_IN_SECTIONS = ['albums', 'songs', 'averages', 'words', 'ledger'] as const
export type BuiltInSection = (typeof BUILT_IN_SECTIONS)[number]

export const BUILT_IN_TITLES: Record<BuiltInSection, string> = {
  albums: 'Albums',
  songs: 'Songs',
  averages: 'Albums & artists',
  words: 'Words written',
  ledger: 'The ledger',
}

const CUSTOM_PREFIX = 'custom:'
export const customSectionKey = (statId: string) => `${CUSTOM_PREFIX}${statId}`

export type StatsPageSection = { key: string } & ({ kind: 'built-in'; id: BuiltInSection } | { kind: 'custom'; stat: CustomStat })

/** The saved order, minus sections that no longer exist, plus any it doesn't mention at the end. */
export const resolveSections = (savedOrder: string[], stats: CustomStat[]): StatsPageSection[] => {
  const available = new Map<string, StatsPageSection>()
  for (const id of BUILT_IN_SECTIONS) available.set(id, { key: id, kind: 'built-in', id })
  for (const stat of stats) {
    const key = customSectionKey(stat.id)
    available.set(key, { key, kind: 'custom', stat })
  }
  const keys = new Set([...savedOrder.filter((key) => available.has(key)), ...available.keys()])
  return [...keys].flatMap((key) => available.get(key) ?? [])
}

export const sectionTitle = (section: StatsPageSection) => (section.kind === 'custom' ? section.stat.name : BUILT_IN_TITLES[section.id])

export const toRoman = (value: number): string => {
  const numerals: [number, string][] = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let rest = value
  let result = ''
  for (const [amount, numeral] of numerals) {
    while (rest >= amount) {
      result += numeral
      rest -= amount
    }
  }
  return result
}
