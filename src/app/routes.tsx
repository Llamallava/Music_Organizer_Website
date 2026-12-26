import type { ReactNode } from 'react'
import { matchRoutes, useLocation, type Params } from 'react-router-dom'
import AddAlbumPage from '../pages/AddAlbumPage'
import AlbumReviewPage from '../pages/AlbumReviewPage'
import ArtistDetailPage from '../pages/ArtistDetailPage'
import ArtistsPage from '../pages/ArtistsPage'
import AuthPage from '../pages/AuthPage'
import CustomStatPage from '../pages/CustomStatPage'
import FriendAlbumReviewPage from '../pages/FriendAlbumReviewPage'
import FriendLibraryPage from '../pages/FriendLibraryPage'
import FriendsPage from '../pages/FriendsPage'
import HomeRoute from '../pages/HomeRoute'
import MyStatsPage from '../pages/MyStatsPage'
import SearchPage from '../pages/SearchPage'
import SettingsPage from '../pages/SettingsPage'
import ToListenPage from '../pages/ToListenPage'

export type NavSection = 'library' | 'search' | 'stats' | 'friends' | 'to-listen'

export type AppRoute = {
  path: string
  element: ReactNode
  /** Default browser-tab title; pages with data (an album, a friend) refine it. */
  title: string
  /** 'protected' routes redirect to sign-in and come back afterwards. */
  access: 'public' | 'protected'
  /** Where Back goes when there's no in-app history (deep links, new tabs). */
  parent?: string
  /** Which top-nav item is highlighted. */
  section?: NavSection
  /** Fixed-height page that manages its own scrolling (the review workspace). */
  fullHeight?: boolean
  /** Starfield layout for this page. */
  seed?: number
}

/**
 * Every page in the app. To add a page: create it in src/pages, add one entry
 * here, and (if it belongs in the top bar) one entry in NAV_ITEMS.
 */
export const APP_ROUTES: AppRoute[] = [
  { path: '/', element: <HomeRoute />, title: 'Library', access: 'public', section: 'library', seed: 31337 },
  { path: '/auth', element: <AuthPage />, title: 'Sign in', access: 'public', seed: 42561 },
  { path: '/reviews/add', element: <AddAlbumPage />, title: 'Add album', access: 'protected', parent: '/', section: 'library', seed: 61893 },
  { path: '/reviews/:userSavedAlbumId', element: <AlbumReviewPage />, title: 'Review', access: 'protected', parent: '/', section: 'library', fullHeight: true, seed: 74912 },
  { path: '/artists', element: <ArtistsPage />, title: 'Artists', access: 'protected', section: 'library', seed: 96134 },
  { path: '/artists/:artistName', element: <ArtistDetailPage />, title: 'Artist', access: 'protected', parent: '/artists', section: 'library', seed: 10245 },
  { path: '/search', element: <SearchPage />, title: 'Search', access: 'protected', section: 'search', seed: 21356 },
  { path: '/stats', element: <MyStatsPage />, title: 'My stats', access: 'protected', section: 'stats', seed: 85023 },
  { path: '/stats/custom/:customStatId', element: <CustomStatPage />, title: 'Custom stat', access: 'protected', parent: '/stats', section: 'stats', seed: 85023 },
  { path: '/friends', element: <FriendsPage />, title: 'Friends', access: 'protected', section: 'friends', seed: 32467 },
  { path: '/friends/:friendUserId', element: <FriendLibraryPage />, title: 'Friend', access: 'protected', parent: '/friends', section: 'friends', seed: 43578 },
  { path: '/friends/:friendUserId/stats', element: <MyStatsPage />, title: 'Friend stats', access: 'protected', parent: '/friends/:friendUserId', section: 'friends', seed: 76801 },
  { path: '/friends/:friendUserId/stats/custom/:customStatId', element: <CustomStatPage />, title: 'Friend stats', access: 'protected', parent: '/friends/:friendUserId/stats', section: 'friends', seed: 76801 },
  { path: '/friends/:friendUserId/reviews/:userSavedAlbumId', element: <FriendAlbumReviewPage />, title: 'Friend review', access: 'protected', parent: '/friends/:friendUserId', section: 'friends', fullHeight: true, seed: 65790 },
  { path: '/to-listen', element: <ToListenPage />, title: 'To-Listen', access: 'protected', section: 'to-listen', seed: 22245 },
  { path: '/settings', element: <SettingsPage />, title: 'Settings', access: 'protected', parent: '/', seed: 99023 },
]

/** Old URLs that still work. */
export const REDIRECTS: { from: string; to: string }[] = [
  { from: '/reviews', to: '/' },
  { from: '/customize', to: '/settings' },
  { from: '/my-stuff', to: '/' },
  { from: '/explore', to: '/' },
  { from: '/friends/:friendUserId/reviews', to: '/friends/:friendUserId' },
]

export const NAV_ITEMS: { section: NavSection; label: string; to: string }[] = [
  { section: 'library', label: 'Library', to: '/' },
  { section: 'search', label: 'Search', to: '/search' },
  { section: 'stats', label: 'Stats', to: '/stats' },
  { section: 'friends', label: 'Friends', to: '/friends' },
  { section: 'to-listen', label: 'To-Listen', to: '/to-listen' },
]

const MATCHABLE = APP_ROUTES.map((route) => ({ path: route.path }))

export function useCurrentRoute(): { route: AppRoute | null; params: Params } {
  const location = useLocation()
  const matches = matchRoutes(MATCHABLE, location)
  const match = matches?.[matches.length - 1]
  if (!match) return { route: null, params: {} }
  const route = APP_ROUTES.find((candidate) => candidate.path === match.route.path) ?? null
  return { route, params: match.params }
}
