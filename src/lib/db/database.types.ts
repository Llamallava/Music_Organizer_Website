export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          user_id: string
          username: string | null
          friend_code: string
          home_background_cover_url: string | null
          auto_background_enabled: boolean
          background_all_covers_enabled: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          user_id: string
          username?: string | null
          friend_code?: string
          home_background_cover_url?: string | null
          auto_background_enabled?: boolean
          background_all_covers_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          user_id?: string
          username?: string | null
          friend_code?: string
          home_background_cover_url?: string | null
          auto_background_enabled?: boolean
          background_all_covers_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      albums: {
        Row: {
          id: string
          source_provider: string
          source_album_id: string
          title: string
          artist_name: string
          cover_url: string | null
          release_date: string | null
          total_tracks: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          source_provider: string
          source_album_id: string
          title: string
          artist_name: string
          cover_url?: string | null
          release_date?: string | null
          total_tracks?: number
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          source_provider?: string
          source_album_id?: string
          title?: string
          artist_name?: string
          cover_url?: string | null
          release_date?: string | null
          total_tracks?: number
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      album_tracks: {
        Row: {
          id: string
          album_id: string
          track_number: number
          title: string
          duration_seconds: number | null
          lyrics: string
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          album_id: string
          track_number: number
          title: string
          duration_seconds?: number | null
          lyrics?: string
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          album_id?: string
          track_number?: number
          title?: string
          duration_seconds?: number | null
          lyrics?: string
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'album_tracks_album_id_fkey'
            columns: ['album_id']
            isOneToOne: false
            referencedRelation: 'albums'
            referencedColumns: ['id']
          },
        ]
      }
      user_saved_albums: {
        Row: {
          id: string
          user_id: string
          album_id: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          album_id: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          album_id?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'user_saved_albums_album_id_fkey'
            columns: ['album_id']
            isOneToOne: false
            referencedRelation: 'albums'
            referencedColumns: ['id']
          },
        ]
      }
      playlists: {
        Row: {
          id: string
          user_id: string
          name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      playlist_songs: {
        Row: {
          id: string
          playlist_id: string
          user_saved_album_id: string | null
          track_number: number | null
          source_provider: string | null
          source_song_id: string | null
          song_name: string | null
          artist_name: string | null
          album_title: string | null
          cover_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          playlist_id: string
          user_saved_album_id?: string | null
          track_number?: number | null
          source_provider?: string | null
          source_song_id?: string | null
          song_name?: string | null
          artist_name?: string | null
          album_title?: string | null
          cover_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          playlist_id?: string
          user_saved_album_id?: string | null
          track_number?: number | null
          source_provider?: string | null
          source_song_id?: string | null
          song_name?: string | null
          artist_name?: string | null
          album_title?: string | null
          cover_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'playlist_songs_playlist_id_fkey'
            columns: ['playlist_id']
            isOneToOne: false
            referencedRelation: 'playlists'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'playlist_songs_user_saved_album_id_fkey'
            columns: ['user_saved_album_id']
            isOneToOne: false
            referencedRelation: 'user_saved_albums'
            referencedColumns: ['id']
          },
        ]
      }
      playlist_shares: {
        Row: {
          playlist_id: string
          owner_user_id: string
          shared_with_user_id: string
          created_at: string
        }
        Insert: {
          playlist_id: string
          owner_user_id: string
          shared_with_user_id: string
          created_at?: string
        }
        Update: {
          playlist_id?: string
          owner_user_id?: string
          shared_with_user_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'playlist_shares_playlist_id_fkey'
            columns: ['playlist_id']
            isOneToOne: false
            referencedRelation: 'playlists'
            referencedColumns: ['id']
          },
        ]
      }
      to_listen_songs: {
        Row: {
          id: string
          user_id: string
          song_name: string
          artist_name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          song_name: string
          artist_name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          song_name?: string
          artist_name?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      song_recommendations: {
        Row: {
          id: string
          sender_user_id: string
          receiver_user_id: string
          recommendation_type: 'song' | 'album'
          song_name: string
          artist_name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          sender_user_id: string
          receiver_user_id: string
          recommendation_type?: 'song' | 'album'
          song_name: string
          artist_name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          sender_user_id?: string
          receiver_user_id?: string
          recommendation_type?: 'song' | 'album'
          song_name?: string
          artist_name?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_events: {
        Row: {
          id: string
          user_id: string
          event_type: 'recommendation_received' | 'recommendation_listened'
          payload: Json
          created_at: string
          read_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          event_type: 'recommendation_received' | 'recommendation_listened'
          payload?: Json
          created_at?: string
          read_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          event_type?: 'recommendation_received' | 'recommendation_listened'
          payload?: Json
          created_at?: string
          read_at?: string | null
        }
        Relationships: []
      }
      friendships: {
        Row: {
          user_id: string
          friend_user_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          friend_user_id: string
          created_at?: string
        }
        Update: {
          user_id?: string
          friend_user_id?: string
          created_at?: string
        }
        Relationships: []
      }
      review_section_score_history: {
        Row: {
          id: string
          review_section_id: string
          old_score: number | null
          new_score: number | null
          changed_at: string
        }
        Insert: {
          id?: string
          review_section_id: string
          old_score?: number | null
          new_score?: number | null
          changed_at?: string
        }
        Update: {
          id?: string
          review_section_id?: string
          old_score?: number | null
          new_score?: number | null
          changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'review_section_score_history_review_section_id_fkey'
            columns: ['review_section_id']
            isOneToOne: false
            referencedRelation: 'review_sections'
            referencedColumns: ['id']
          },
        ]
      }
      review_sections: {
        Row: {
          id: string
          user_saved_album_id: string
          section_type: 'track' | 'conclusion'
          track_number: number | null
          is_interlude: boolean
          notes_lyrically: string
          notes_sonically: string
          score: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_saved_album_id: string
          section_type: 'track' | 'conclusion'
          track_number?: number | null
          is_interlude?: boolean
          notes_lyrically?: string
          notes_sonically?: string
          score?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_saved_album_id?: string
          section_type?: 'track' | 'conclusion'
          track_number?: number | null
          is_interlude?: boolean
          notes_lyrically?: string
          notes_sonically?: string
          score?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'review_sections_user_saved_album_id_fkey'
            columns: ['user_saved_album_id']
            isOneToOne: false
            referencedRelation: 'user_saved_albums'
            referencedColumns: ['id']
          },
        ]
      }
      custom_stats: {
        Row: {
          id: string
          user_id: string
          name: string
          entry_type: 'moment' | 'song' | 'album' | 'artist'
          size: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          entry_type: 'moment' | 'song' | 'album' | 'artist'
          size?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          entry_type?: 'moment' | 'song' | 'album' | 'artist'
          size?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      custom_stat_entries: {
        Row: {
          id: string
          custom_stat_id: string
          entry_type: 'moment' | 'song' | 'album' | 'artist'
          user_saved_album_id: string | null
          track_number: number | null
          artist_name: string | null
          label: string | null
          start_seconds: number | null
          end_seconds: number | null
          note: string
          is_benched: boolean
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          custom_stat_id: string
          entry_type: 'moment' | 'song' | 'album' | 'artist'
          user_saved_album_id?: string | null
          track_number?: number | null
          artist_name?: string | null
          label?: string | null
          start_seconds?: number | null
          end_seconds?: number | null
          note?: string
          is_benched?: boolean
          sort_order: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          custom_stat_id?: string
          entry_type?: 'moment' | 'song' | 'album' | 'artist'
          user_saved_album_id?: string | null
          track_number?: number | null
          artist_name?: string | null
          label?: string | null
          start_seconds?: number | null
          end_seconds?: number | null
          note?: string
          is_benched?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'custom_stat_entries_stat_fkey'
            columns: ['custom_stat_id', 'entry_type']
            isOneToOne: false
            referencedRelation: 'custom_stats'
            referencedColumns: ['id', 'entry_type']
          },
          {
            foreignKeyName: 'custom_stat_entries_user_saved_album_id_fkey'
            columns: ['user_saved_album_id']
            isOneToOne: false
            referencedRelation: 'user_saved_albums'
            referencedColumns: ['id']
          },
        ]
      }
      stats_layouts: {
        Row: {
          user_id: string
          section_order: string[]
          updated_at: string
        }
        Insert: {
          user_id: string
          section_order?: string[]
          updated_at?: string
        }
        Update: {
          user_id?: string
          section_order?: string[]
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      update_my_username: {
        Args: {
          next_username: string
        }
        Returns: {
          user_id: string
          username: string | null
          friend_code: string
          created_at: string
          updated_at: string
        }
      }
      set_home_background: {
        Args: {
          next_cover_url: string | null
        }
        Returns: void
      }
      set_auto_background_enabled: {
        Args: {
          enabled: boolean
        }
        Returns: void
      }
      set_background_all_covers_enabled: {
        Args: {
          enabled: boolean
        }
        Returns: void
      }
      add_custom_stat_entry: {
        Args: {
          p_custom_stat_id: string
          p_user_saved_album_id?: string | null
          p_track_number?: number | null
          p_artist_name?: string | null
          p_label?: string | null
          p_start_seconds?: number | null
          p_end_seconds?: number | null
          p_note?: string
        }
        Returns: { entry_id: string; benched: boolean }[]
      }
      set_custom_stat_order: {
        Args: {
          p_custom_stat_id: string
          p_ranked: string[]
          p_bench: string[]
        }
        Returns: undefined
      }
      update_custom_stat: {
        Args: {
          p_custom_stat_id: string
          p_name: string
          p_entry_type: string
          p_size: number
        }
        Returns: undefined
      }
      custom_stat_entries_lost_with_album: {
        Args: {
          p_user_saved_album_id: string
        }
        Returns: { stat_name: string; entry_count: number }[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
