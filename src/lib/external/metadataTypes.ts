export type MetadataProvider = 'deezer' | 'musicbrainz'

export type AlbumSearchInput = {
  artistName: string
  albumTitle: string
}

export type AlbumSearchResult = {
  sourceProvider: MetadataProvider
  sourceAlbumId: string
  title: string
  artistName: string
  artistNames: string[]
  coverUrl: string | null
  releaseDate: string | null
  totalTracks: number
}

export type SongSearchInput = {
  artistName: string
  songTitle: string
}

export type SongSearchResult = {
  sourceProvider: MetadataProvider
  sourceSongId: string
  songName: string
  artistName: string
  albumTitle: string | null
  coverUrl: string | null
}

export type AlbumTrack = {
  trackNumber: number
  title: string
  durationSeconds: number | null
}

/** The album as it should be saved: the search result plus anything only the full lookup knows. */
export type AlbumDetails = {
  album: AlbumSearchResult
  tracks: AlbumTrack[]
}
