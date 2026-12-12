import { createContext, useContext } from 'react'

export type BackgroundValue = {
  /** Two image layers for cross-fading between covers. */
  layers: [string, string]
  /** Which layer is visible, or null when there's no background. */
  activeLayer: 0 | 1 | null
  pinnedUrl: string | null
  /** Re-read the background settings (after pinning a cover or changing Settings). */
  refresh: () => void
}

export const BackgroundContext = createContext<BackgroundValue>({
  layers: ['', ''],
  activeLayer: null,
  pinnedUrl: null,
  refresh: () => {},
})

export const useBackground = () => useContext(BackgroundContext)
