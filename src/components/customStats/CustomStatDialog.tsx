import { useState, type FormEvent } from 'react'
import { ENTRY_TYPES, MAX_STAT_NAME, MAX_STAT_SIZE, SUGGESTIONS, type CustomStat, type EntryType } from '../../lib/customStats'
import { createCustomStatForCurrentUser, updateCustomStat } from '../../lib/db/customStatsData'
import { pluralize } from '../../lib/format'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

type CustomStatDialogProps = {
  /** The stat to edit; leave out to create one. */
  stat?: CustomStat
  onClose: () => void
  onSaved: (statId: string) => void
}

/** Creates or edits a custom stat. Render it only while it's open, so each opening starts fresh. */
export function CustomStatDialog({ stat, onClose, onSaved }: CustomStatDialogProps) {
  const [name, setName] = useState(stat?.name ?? '')
  const [entryType, setEntryType] = useState<EntryType>(stat?.entryType ?? 'moment')
  const [sizeInput, setSizeInput] = useState(String(stat?.size ?? 10))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const size = /^\d+$/.test(sizeInput.trim()) ? Number(sizeInput) : NaN
  const sizeIsValid = size >= 1 && size <= MAX_STAT_SIZE
  const typeLocked = stat !== undefined && stat.ranked.length + stat.bench.length > 0
  const overflow = stat && sizeIsValid ? Math.max(0, stat.ranked.length - size) : 0

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!name.trim()) return setError('Give your stat a name.')
    if (!sizeIsValid) return setError(`Size must be a whole number from 1 to ${MAX_STAT_SIZE}.`)

    setBusy(true)
    setError(null)
    try {
      const input = { name: name.trim(), entryType, size }
      if (stat) await updateCustomStat(stat.id, input)
      onSaved(stat ? stat.id : await createCustomStatForCurrentUser(input))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={busy}
      title={stat ? 'Edit custom stat' : 'New custom stat'}
      description={stat ? undefined : 'A list you rank yourself. Your friends can see it on your stats page.'}
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="custom-stat-form" disabled={busy}>
            {busy ? 'Saving…' : stat ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <form id="custom-stat-form" className="flex flex-col gap-3.5" onSubmit={(event) => void save(event)} noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={MAX_STAT_NAME} placeholder="Top riffs" autoComplete="off" />
        </label>

        {!stat && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Suggestions">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.name}
                type="button"
                className="chip cursor-pointer"
                aria-pressed={name === suggestion.name && entryType === suggestion.entryType}
                onClick={() => {
                  setName(suggestion.name)
                  setEntryType(suggestion.entryType)
                }}
              >
                {suggestion.name}
              </button>
            ))}
          </div>
        )}

        <label className="field">
          <span className="field-label">What goes on it</span>
          <select className="select" value={entryType} onChange={(event) => setEntryType(event.target.value as EntryType)} disabled={typeLocked}>
            {Object.entries(ENTRY_TYPES).map(([value, type]) => (
              <option key={value} value={value}>{type.label}</option>
            ))}
          </select>
          <span className="field-hint">{typeLocked ? "This can't change while the stat has entries." : ENTRY_TYPES[entryType].hint}</span>
        </label>

        <label className="field">
          <span className="field-label">Size</span>
          <input
            className="input"
            inputMode="numeric"
            autoComplete="off"
            value={sizeInput}
            onChange={(event) => setSizeInput(event.target.value)}
            aria-invalid={sizeInput.trim() !== '' && !sizeIsValid ? true : undefined}
          />
          <span className="field-hint">
            {overflow > 0
              ? `The last ${pluralize(overflow, 'ranked entry', 'ranked entries')} will move to the bench.`
              : `How many entries are ranked, from 1 to ${MAX_STAT_SIZE}. Extras wait on the bench.`}
          </span>
        </label>
      </form>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
    </Dialog>
  )
}
