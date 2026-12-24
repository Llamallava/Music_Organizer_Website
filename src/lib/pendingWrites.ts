/**
 * Tracks saves that are still running, including ones started by a page that has
 * since closed (the review workspace saves on the way out).
 *
 * - `queueWrite` runs writes to the same row one after another, so two saves of one
 *   review section can't race and insert it twice.
 * - `whenWritesSettle` lets loaders wait, so a page opened right after leaving the
 *   workspace shows what was just saved rather than what was there before.
 */

const chains = new Map<string, Promise<unknown>>()
const pending = new Set<Promise<unknown>>()

/** Counts `work` as a pending write until it settles. Returns it unchanged. */
export function trackWrite<T>(work: Promise<T>): Promise<T> {
  pending.add(work)
  const done = () => pending.delete(work)
  work.then(done, done)
  return work
}

/** Runs `write` after any earlier write queued under the same key has finished. */
export function queueWrite<T>(key: string, write: () => Promise<T>): Promise<T> {
  const previous = chains.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(write)
  chains.set(key, run)
  const done = () => {
    if (chains.get(key) === run) chains.delete(key)
  }
  run.then(done, done)
  return trackWrite(run)
}

/** Resolves once every pending write has finished, whether it succeeded or not. */
export async function whenWritesSettle(): Promise<void> {
  while (pending.size > 0) {
    await Promise.allSettled([...pending])
  }
}
