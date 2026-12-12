import { useEffect } from 'react'

export const APP_NAME = 'Music Organizer'

/** Sets the browser tab title; pass null to leave it to the route default. */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return
    document.title = title === APP_NAME ? APP_NAME : `${title} · ${APP_NAME}`
  }, [title])
}
