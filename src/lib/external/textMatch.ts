/**
 * Lowercases, strips accents and collapses punctuation, so "Björk" matches "Bjork".
 * Letters from every script are kept; non-Latin names must not normalize to nothing.
 */
export const normalize = (value: string): string =>
  value
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** 2 for the same text, 1 when the candidate contains it, 0 otherwise. An empty query matches nothing. */
export const matchStrength = (candidate: string, query: string): 0 | 1 | 2 => {
  const a = normalize(candidate)
  const b = normalize(query)
  if (!a || !b) return 0
  if (a === b) return 2
  return a.includes(b) ? 1 : 0
}

/** Keeps the matching items, or all of them when none match (typos, translated names). */
const preferMatches = <T>(items: T[], matches: (item: T) => boolean): T[] => {
  const matching = items.filter(matches)
  return matching.length > 0 ? matching : items
}

/**
 * Narrows provider results to the artist, then the title, and puts exact matches first.
 * Ties keep the provider's own order.
 */
export const rankMatches = <T>(
  items: T[],
  query: { artistName: string; title: string },
  read: (item: T) => { artistNames: string[]; title: string },
): T[] => {
  const scored = items.map((item) => {
    const { artistNames, title } = read(item)
    return {
      item,
      artist: Math.max(0, ...artistNames.map((name) => matchStrength(name, query.artistName))),
      title: matchStrength(title, query.title),
    }
  })
  const byArtist = preferMatches(scored, (entry) => entry.artist > 0)
  const byTitle = preferMatches(byArtist, (entry) => entry.title > 0)
  return byTitle.sort((a, b) => b.artist + b.title - (a.artist + a.title)).map((entry) => entry.item)
}
