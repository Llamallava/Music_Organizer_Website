import type { ReactNode } from 'react'
import { Button } from './Button'
import { AlertIcon } from './icons'

export function Spinner({ large = false, label }: { large?: boolean; label?: string }) {
  return <div className={`spinner${large ? ' spinner-lg' : ''}`} role="status" aria-label={label ?? 'Loading'} />
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state">
      <Spinner large label={label} />
      <p className="state-text">{label}</p>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="state">
      {icon && <div className="state-icon">{icon}</div>}
      <p className="state-title">{title}</p>
      {children && <div className="state-text">{children}</div>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div className="state">
      <div className="state-icon" style={{ background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.35)', color: 'var(--color-err)' }}>
        <AlertIcon size={22} />
      </div>
      <p className="state-title">{title}</p>
      <p className="state-text">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  )
}
