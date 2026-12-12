import { useEffect, useEffectEvent } from 'react'

/** The workspace fills the viewport; stop the page behind it from scrolling. */
export function useScrollLock() {
  useEffect(() => {
    document.documentElement.classList.add('scroll-locked')
    return () => document.documentElement.classList.remove('scroll-locked')
  }, [])
}

// Must match the drawer breakpoints in index.css (.ws-side / .ws-lyrics-panel).
const TRACKS_DRAWER_QUERY = '(max-width: 899px)'
const LYRICS_DRAWER_QUERY = '(max-width: 1179px)'
const EDGE = 32
const MIN_DISTANCE = 50

type DrawerState = {
  tracksOpen: boolean
  lyricsOpen: boolean
  setTracksOpen: (open: boolean) => void
  setLyricsOpen: (open: boolean) => void
}

/**
 * Touch gestures for the workspace drawers, only at widths where they are drawers:
 * swipe in from the left edge for the tracklist, from the right edge for lyrics,
 * and swipe back the other way to close. Escape closes whichever is open.
 */
export function useWorkspaceDrawers({ tracksOpen, lyricsOpen, setTracksOpen, setLyricsOpen }: DrawerState) {
  const onSwipe = useEffectEvent((startX: number, dx: number) => {
    const tracksAreDrawer = window.matchMedia(TRACKS_DRAWER_QUERY).matches
    const lyricsAreDrawer = window.matchMedia(LYRICS_DRAWER_QUERY).matches
    if (dx > 0) {
      if (lyricsOpen) setLyricsOpen(false)
      else if (tracksAreDrawer && startX < EDGE) setTracksOpen(true)
    } else {
      if (tracksOpen) setTracksOpen(false)
      else if (lyricsAreDrawer && startX > window.innerWidth - EDGE) setLyricsOpen(true)
    }
  })

  const onEscape = useEffectEvent(() => {
    setTracksOpen(false)
    setLyricsOpen(false)
  })

  useEffect(() => {
    let startX = 0
    let startY = 0
    const onTouchStart = (event: TouchEvent) => {
      startX = event.touches[0].clientX
      startY = event.touches[0].clientY
    }
    const onTouchEnd = (event: TouchEvent) => {
      const dx = event.changedTouches[0].clientX - startX
      const dy = event.changedTouches[0].clientY - startY
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dy) > Math.abs(dx)) return
      onSwipe(startX, dx)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape()
    }
    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchend', onTouchEnd, { passive: true })
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchend', onTouchEnd)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}
