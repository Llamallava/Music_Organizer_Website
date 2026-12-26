import type { CustomStat, CustomStatEntry, EntryType, StatOrder } from '../customStats'
import { queueWrite } from '../pendingWrites'
import { supabase } from '../supabaseClient'
import { listSavedAlbumsForCurrentUser, listSavedAlbumsForUser } from './reviewsData'
import { fetchAllByIds, requireAuthenticatedUserId, throwIfError } from './shared'

/** Custom stats plus the order of the sections on someone's stats page. */
export type CustomStatsPage = {
  stats: CustomStat[]
  sectionOrder: string[]
}

type StatRecord = { id: string; name: string; entry_type: EntryType; size: number }

const STAT_COLUMNS = 'id, name, entry_type, size'

const listTracks = (albumIds: string[]) =>
  fetchAllByIds(
    albumIds,
    (chunk, from, to) =>
      supabase.from('album_tracks').select('id, album_id, track_number, title').in('album_id', chunk).order('id').range(from, to),
    'Failed to load songs',
  )

/** Loads entries for the given lists and fills in titles and covers. */
const withEntries = async (stats: StatRecord[], ownerId: string, includeBench: boolean): Promise<CustomStat[]> => {
  const rows = await fetchAllByIds(
    stats.map((stat) => stat.id),
    (chunk, from, to) => {
      const query = supabase
        .from('custom_stat_entries')
        .select('id, custom_stat_id, user_saved_album_id, track_number, artist_name, label, start_seconds, end_seconds, note, is_benched, sort_order')
        .in('custom_stat_id', chunk)
      return (includeBench ? query : query.eq('is_benched', false)).order('id').range(from, to)
    },
    'Failed to load custom stat entries',
  )

  const savedAlbums = rows.some((row) => row.user_saved_album_id) ? await listSavedAlbumsForUser(ownerId) : []
  const albumBySavedId = new Map(savedAlbums.map((album) => [album.userSavedAlbumId, album]))
  const albumIdsWithTracks = rows.flatMap((row) => (row.track_number !== null && albumBySavedId.get(row.user_saved_album_id ?? '')?.albumId) || [])
  const tracks = await listTracks(albumIdsWithTracks)
  const trackTitles = new Map(tracks.map((track) => [`${track.album_id}:${track.track_number}`, track.title]))

  const toEntry = (row: (typeof rows)[number]): CustomStatEntry => {
    const album = row.user_saved_album_id ? albumBySavedId.get(row.user_saved_album_id) : undefined
    const trackTitle = row.track_number === null ? null : (trackTitles.get(`${album?.albumId}:${row.track_number}`) ?? `Track ${row.track_number}`)
    return {
      id: row.id,
      title: trackTitle ?? album?.title ?? row.artist_name ?? 'Unknown album',
      artistName: album?.artistName ?? row.artist_name ?? 'Unknown artist',
      coverUrl: album?.coverUrl ?? null,
      userSavedAlbumId: row.user_saved_album_id,
      trackNumber: row.track_number,
      label: row.label,
      startSeconds: row.start_seconds,
      endSeconds: row.end_seconds,
      note: row.note,
    }
  }

  const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
  return stats.map((stat) => {
    const own = sorted.filter((row) => row.custom_stat_id === stat.id)
    return {
      id: stat.id,
      name: stat.name,
      entryType: stat.entry_type,
      size: stat.size,
      ranked: own.filter((row) => !row.is_benched).map(toEntry),
      bench: own.filter((row) => row.is_benched).map(toEntry),
    }
  })
}

/** Everything the stats page needs besides the calculated stats. Leaves out benched entries. */
export const getCustomStatsPageForUser = async (userId: string): Promise<CustomStatsPage> => {
  const [stats, layout] = await Promise.all([
    supabase.from('custom_stats').select(STAT_COLUMNS).eq('user_id', userId).order('created_at').order('id'),
    supabase.from('stats_layouts').select('section_order').eq('user_id', userId).maybeSingle(),
  ])
  throwIfError(stats.error, 'Failed to load custom stats')
  throwIfError(layout.error, 'Failed to load the stats page layout')
  return {
    stats: await withEntries(stats.data ?? [], userId, false),
    sectionOrder: layout.data?.section_order ?? [],
  }
}

export const getCustomStatsPageForCurrentUser = async (): Promise<CustomStatsPage> =>
  getCustomStatsPageForUser(await requireAuthenticatedUserId())

/** One list, or null when it doesn't exist or belongs to someone else. */
export const getCustomStatForUser = async (userId: string, statId: string, includeBench = false): Promise<CustomStat | null> => {
  const { data, error } = await supabase.from('custom_stats').select(STAT_COLUMNS).eq('id', statId).eq('user_id', userId).maybeSingle()
  throwIfError(error, 'Failed to load custom stat')
  if (!data) return null
  return (await withEntries([data], userId, includeBench))[0]
}

export const getCustomStatForCurrentUser = async (statId: string): Promise<CustomStat | null> =>
  getCustomStatForUser(await requireAuthenticatedUserId(), statId, true)

// ---------------------------------------------------------------------------
// Writes. Changes to one list run in order, so a quick drag-then-add can't clash.
// ---------------------------------------------------------------------------

const queueStatWrite = <T>(statId: string, write: () => Promise<T>) => queueWrite(`custom-stat:${statId}`, write)

export type CustomStatInput = { name: string; entryType: EntryType; size: number }

export const createCustomStatForCurrentUser = async ({ name, entryType, size }: CustomStatInput): Promise<string> => {
  const userId = await requireAuthenticatedUserId()
  const { data, error } = await supabase
    .from('custom_stats')
    .insert({ user_id: userId, name, entry_type: entryType, size })
    .select('id')
    .single()
  if (error) throw new Error(`Failed to create the stat: ${error.message}`)
  return data.id
}

/** Shrinking a list moves the entries that no longer fit to the bench. */
export const updateCustomStat = (statId: string, { name, entryType, size }: CustomStatInput): Promise<void> =>
  queueStatWrite(statId, async () => {
    const { error } = await supabase.rpc('update_custom_stat', { p_custom_stat_id: statId, p_name: name, p_entry_type: entryType, p_size: size })
    throwIfError(error, 'Failed to update the stat')
  })

export const deleteCustomStat = (statId: string): Promise<void> =>
  queueStatWrite(statId, async () => {
    const { error } = await supabase.from('custom_stats').delete().eq('id', statId)
    throwIfError(error, 'Failed to delete the stat')
  })

export const saveCustomStatOrder = (statId: string, order: StatOrder): Promise<void> =>
  queueStatWrite(statId, async () => {
    const { error } = await supabase.rpc('set_custom_stat_order', { p_custom_stat_id: statId, p_ranked: order.ranked, p_bench: order.bench })
    throwIfError(error, "Couldn't save the new order")
  })

/** What the user can change about an entry after picking the song, album or artist. */
export type EntryDetails = Pick<CustomStatEntry, 'label' | 'startSeconds' | 'endSeconds' | 'note'>

/** Adds an entry at the last open rank, or on the bench when the list is full. */
export const addCustomStatEntry = (statId: string, item: LibraryItem, details: EntryDetails): Promise<{ benched: boolean }> =>
  queueStatWrite(statId, async () => {
    const { data, error } = await supabase.rpc('add_custom_stat_entry', {
      p_custom_stat_id: statId,
      p_user_saved_album_id: item.userSavedAlbumId,
      p_track_number: item.trackNumber,
      p_artist_name: item.userSavedAlbumId ? null : item.title,
      p_label: details.label,
      p_start_seconds: details.startSeconds,
      p_end_seconds: details.endSeconds,
      p_note: details.note,
    })
    throwIfError(error, 'Failed to add the entry')
    return { benched: data?.[0]?.benched ?? false }
  })

export const updateCustomStatEntry = (statId: string, entryId: string, details: EntryDetails): Promise<void> =>
  queueStatWrite(statId, async () => {
    const { error } = await supabase
      .from('custom_stat_entries')
      .update({ label: details.label, start_seconds: details.startSeconds, end_seconds: details.endSeconds, note: details.note })
      .eq('id', entryId)
    throwIfError(error, 'Failed to update the entry')
  })

export const removeCustomStatEntry = (statId: string, entryId: string): Promise<void> =>
  queueStatWrite(statId, async () => {
    const { error } = await supabase.from('custom_stat_entries').delete().eq('id', entryId)
    throwIfError(error, 'Failed to remove the entry')
  })

export const saveSectionOrderForCurrentUser = (sectionOrder: string[]): Promise<void> =>
  queueWrite('stats-layout', async () => {
    const userId = await requireAuthenticatedUserId()
    const { error } = await supabase.from('stats_layouts').upsert({ user_id: userId, section_order: sectionOrder })
    throwIfError(error, "Couldn't save the new layout")
  })

/** Lists that would lose entries if this album left the library. */
export const listEntriesLostWithAlbum = async (userSavedAlbumId: string): Promise<{ statName: string; entryCount: number }[]> => {
  const { data, error } = await supabase.rpc('custom_stat_entries_lost_with_album', { p_user_saved_album_id: userSavedAlbumId })
  throwIfError(error, 'Failed to check custom stats')
  return (data ?? []).map((row) => ({ statName: row.stat_name, entryCount: row.entry_count }))
}

// ---------------------------------------------------------------------------
// Picking from the library
// ---------------------------------------------------------------------------

/** Something in the library that can go on a list. */
export type LibraryItem = {
  id: string
  title: string
  subtitle: string
  coverUrl: string | null
  userSavedAlbumId: string | null
  trackNumber: number | null
}

export const listLibraryItemsForCurrentUser = async (entryType: EntryType): Promise<LibraryItem[]> => {
  const albums = (await listSavedAlbumsForCurrentUser()).sort(
    (a, b) => a.artistName.localeCompare(b.artistName) || a.title.localeCompare(b.title),
  )

  if (entryType === 'artist') {
    const names = Array.from(new Set(albums.flatMap((album) => album.artistNames))).sort((a, b) => a.localeCompare(b))
    return names.map((name) => ({ id: name, title: name, subtitle: '', coverUrl: null, userSavedAlbumId: null, trackNumber: null }))
  }

  if (entryType === 'album') {
    return albums.map((album) => ({
      id: album.userSavedAlbumId,
      title: album.title,
      subtitle: album.artistName,
      coverUrl: album.coverUrl,
      userSavedAlbumId: album.userSavedAlbumId,
      trackNumber: null,
    }))
  }

  const tracksByAlbum = new Map<string, { track_number: number; title: string }[]>()
  for (const track of await listTracks(albums.map((album) => album.albumId))) {
    tracksByAlbum.set(track.album_id, [...(tracksByAlbum.get(track.album_id) ?? []), track])
  }
  return albums.flatMap((album) =>
    (tracksByAlbum.get(album.albumId) ?? [])
      .sort((a, b) => a.track_number - b.track_number)
      .map((track) => ({
        id: `${album.userSavedAlbumId}:${track.track_number}`,
        title: track.title,
        subtitle: `${album.artistName} · ${album.title}`,
        coverUrl: album.coverUrl,
        userSavedAlbumId: album.userSavedAlbumId,
        trackNumber: track.track_number,
      })),
  )
}
