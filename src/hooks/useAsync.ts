import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { whenWritesSettle } from '../lib/pendingWrites'

type AsyncState<T> = {
  key: string | null
  data: T | undefined
  error: string | null
}

export type AsyncResult<T> = {
  data: T | undefined
  error: string | null
  /** True until the first result for the current key arrives. */
  isLoading: boolean
  /** Re-runs the loader for the current key, keeping the current data on screen. */
  reload: () => void
  /** Local, optimistic edits to the loaded data. */
  setData: (update: (previous: T) => T) => void
}

/**
 * Loads data for a key and tracks loading/error state the same way on every page.
 * Change `key` to load something else; results for stale keys are ignored.
 * Pass `null` as the key to skip loading. With `keepPrevious`, the last result stays
 * visible while a new key loads (useful for counters that refresh).
 * Loads wait for any saves still in flight (see lib/pendingWrites), so they never
 * return data from before a save the user already made.
 */
export function useAsync<T>(
  key: string | null,
  load: () => Promise<T>,
  options: { keepPrevious?: boolean } = {},
): AsyncResult<T> {
  const [state, setState] = useState<AsyncState<T>>({ key: null, data: undefined, error: null })
  const [reloadToken, setReloadToken] = useState(0)
  const runLoad = useEffectEvent(load)

  useEffect(() => {
    if (key === null) return
    let isActive = true
    whenWritesSettle().then(() => runLoad()).then(
      (data) => { if (isActive) setState({ key, data, error: null }) },
      (error: unknown) => {
        if (!isActive) return
        const message = error instanceof Error ? error.message : 'Something went wrong.'
        setState((previous) => ({
          key,
          data: previous.key === key ? previous.data : undefined,
          error: message,
        }))
      },
    )
    return () => { isActive = false }
  }, [key, reloadToken])

  const isCurrent = key !== null && state.key === key

  const reload = useCallback(() => setReloadToken((n) => n + 1), [])
  const setData = useCallback((update: (previous: T) => T) => {
    setState((previous) => (previous.data === undefined ? previous : { ...previous, data: update(previous.data) }))
  }, [])

  return {
    data: isCurrent || options.keepPrevious ? state.data : undefined,
    error: isCurrent ? state.error : null,
    isLoading: key !== null && !isCurrent,
    reload,
    setData,
  }
}
