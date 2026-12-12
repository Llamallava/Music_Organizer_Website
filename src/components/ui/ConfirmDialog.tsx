import { useState, type ReactNode } from 'react'
import { Button } from './Button'
import { Dialog } from './Dialog'

type ConfirmDialogProps = {
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
  title: string
  description: ReactNode
  confirmLabel: string
  /** When set, the user has to type this text before confirming (for actions that can't be undone). */
  requireText?: string
  danger?: boolean
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel, requireText, danger = true }: ConfirmDialogProps) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canConfirm = !requireText || typed.trim() === requireText.trim()

  const close = () => {
    setTyped('')
    setError(null)
    onClose()
  }

  const confirm = async () => {
    if (!canConfirm || busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      setTyped('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      busy={busy}
      title={title}
      description={description}
      actions={
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant={danger ? 'danger-solid' : 'primary'} onClick={() => void confirm()} disabled={!canConfirm || busy}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </>
      }
    >
      {requireText && (
        <label className="field">
          <span className="field-label">Type <strong className="text-ink">{requireText}</strong> to confirm</span>
          <input
            className="input"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void confirm()
            }}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      )}
      {error && <div className="notice notice-error">{error}</div>}
    </Dialog>
  )
}
