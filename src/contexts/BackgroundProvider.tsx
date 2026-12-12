import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAsync } from '../hooks/useAsync'
import {
  getAutoBackgroundEnabledForCurrentUser,
  getBackgroundAllCoversEnabledForCurrentUser,
  getHomeBackgroundForCurrentUser,
  listAllCoversForHomeBackground,
  listCoversForHomeBackground,
} from '../lib/db/profileData'
import { useAuth } from './auth'
import { BackgroundContext, type BackgroundValue } from './background'

const CYCLE_INTERVAL_MS = 30_000

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

type BackgroundSource = { pinnedUrl: string | null; covers: string[] }

const loadBackgroundSource = async (): Promise<BackgroundSource> => {
  const [pinnedUrl, autoEnabled, allCoversEnabled] = await Promise.all([
    getHomeBackgroundForCurrentUser().catch(() => null),
    getAutoBackgroundEnabledForCurrentUser().catch(() => true),
    getBackgroundAllCoversEnabledForCurrentUser().catch(() => false),
  ])
  if (pinnedUrl) return { pinnedUrl, covers: [pinnedUrl] }
  if (!autoEnabled) return { pinnedUrl: null, covers: [] }
  const covers = await (allCoversEnabled ? listAllCoversForHomeBackground() : listCoversForHomeBackground()).catch(
    () => [] as string[],
  )
  return { pinnedUrl: null, covers: shuffle(covers) }
}

/** Supplies the cover art that drifts behind the library hero (settings live under Settings → Appearance). */
export function BackgroundProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [version, setVersion] = useState(0)
  const source = useAsync(user ? `${user.id}:${version}` : null, loadBackgroundSource)
  const covers = useMemo(() => source.data?.covers ?? [], [source.data])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (covers.length <= 1) return
    const interval = setInterval(() => {
      setTick((n) => {
        const next = n + 1
        // Warm the cache for the cover after this one so the fade has something to show.
        const upcoming = covers[(next + 1) % covers.length]
        if (upcoming) new Image().src = upcoming
        return next
      })
    }, CYCLE_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [covers])

  const value = useMemo<BackgroundValue>(() => {
    const refresh = () => setVersion((n) => n + 1)
    if (!user || covers.length === 0) {
      return { layers: ['', ''], activeLayer: null, pinnedUrl: null, refresh }
    }
    const index = tick % covers.length
    const previous = covers[(index - 1 + covers.length) % covers.length]
    const active = (tick % 2) as 0 | 1
    const layers: [string, string] = active === 0 ? [covers[index], previous] : [previous, covers[index]]
    return { layers, activeLayer: active, pinnedUrl: source.data?.pinnedUrl ?? null, refresh }
  }, [user, covers, tick, source.data])

  return <BackgroundContext.Provider value={value}>{children}</BackgroundContext.Provider>
}
