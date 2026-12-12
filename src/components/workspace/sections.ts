import type { AlbumTrack, AlbumWorkspace, ReviewSection } from '../../lib/db/reviewsData'

/** Identifies one writable part of a review: a track, or the album conclusion. */
export type SectionKey = 'conclusion' | `track:${number}`

export const CONCLUSION_KEY = 'conclusion' satisfies SectionKey

export const toTrackKey = (trackNumber: number): SectionKey => `track:${trackNumber}`

export const trackNumberOf = (key: SectionKey): number | null =>
  key === CONCLUSION_KEY ? null : Number(key.slice('track:'.length))

/** Every section in reading order: the tracks, then the conclusion. */
export const sectionOrder = (tracks: AlbumTrack[]): SectionKey[] => [...tracks.map((track) => toTrackKey(track.trackNumber)), CONCLUSION_KEY]

/** `?track=3` or `?track=conclusion` → a section that exists, defaulting to the first track. */
export const sectionFromParam = (param: string | null, tracks: AlbumTrack[]): SectionKey => {
  if (param === CONCLUSION_KEY) return CONCLUSION_KEY
  const number = Number(param)
  if (param && Number.isInteger(number) && tracks.some((track) => track.trackNumber === number)) return toTrackKey(number)
  return tracks[0] ? toTrackKey(tracks[0].trackNumber) : CONCLUSION_KEY
}

export const paramFromSection = (key: SectionKey) => (key === CONCLUSION_KEY ? CONCLUSION_KEY : String(trackNumberOf(key)))

export const findSection = (workspace: AlbumWorkspace, key: SectionKey): ReviewSection | null => {
  if (key === CONCLUSION_KEY) return workspace.sections.find((section) => section.sectionType === 'conclusion') ?? null
  const trackNumber = trackNumberOf(key)
  return workspace.sections.find((section) => section.sectionType === 'track' && section.trackNumber === trackNumber) ?? null
}

export const albumRuntimeSeconds = (tracks: AlbumTrack[]) => tracks.reduce((sum, track) => sum + (track.durationSeconds ?? 0), 0)

export const sectionLabel = (key: SectionKey, tracks: AlbumTrack[]) => {
  if (key === CONCLUSION_KEY) return 'Conclusion'
  const number = trackNumberOf(key)
  return tracks.find((track) => track.trackNumber === number)?.title ?? `Track ${number}`
}
