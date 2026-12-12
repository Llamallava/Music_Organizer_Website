import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Button } from './Button'
import { CloseIcon } from './icons'
import { ToastContext, type ToastOptions } from './toast'

type ActiveToast = ToastOptions & { id: number }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ActiveToast[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const show = useCallback(
    (options: ToastOptions) => {
      nextId.current += 1
      const id = nextId.current
      setToasts((current) => [...current.slice(-2), { ...options, id }])
      window.setTimeout(() => dismiss(id), options.duration ?? (options.action ? 6000 : 4000))
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast${toast.tone && toast.tone !== 'default' ? ` is-${toast.tone}` : ''}`} role="status">
            <span className="toast-dot" />
            <span className="toast-message">{toast.message}</span>
            {toast.action && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  toast.action?.onClick()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
              <CloseIcon size={14} />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
