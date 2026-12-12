import { createContext, useContext } from 'react'

export type ToastOptions = {
  message: string
  tone?: 'default' | 'success' | 'error'
  action?: { label: string; onClick: () => void }
  /** Milliseconds; defaults to 4000 (6000 when there's an action). */
  duration?: number
}

export const ToastContext = createContext<(options: ToastOptions) => void>(() => {})

/** Shows a short message at the bottom of the screen. */
export const useToast = () => useContext(ToastContext)
