import { supabase } from '../supabaseClient'

export const throwIfError = (error: { message: string } | null, context: string) => {
  if (error) {
    throw new Error(`${context}: ${error.message}`)
  }
}

export const requireAuthenticatedUserId = async () => {
  const { data, error } = await supabase.auth.getUser()
  throwIfError(error, 'Failed to resolve current user')

  const userId = data.user?.id
  if (!userId) {
    throw new Error('You are signed out. Sign in again to continue.')
  }

  return userId
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null }

const ID_CHUNK_SIZE = 100
const PAGE_SIZE = 1000

/**
 * Fetches every row matching a list of ids.
 *
 * Supabase caps a response at 1000 rows and long `.in()` lists overflow the
 * URL, so this splits the ids into chunks and pages through each chunk.
 * `fetchPage` must apply a stable `.order()` and `.range(from, to)`.
 */
export const fetchAllByIds = async <T>(
  ids: string[],
  fetchPage: (chunk: string[], from: number, to: number) => PromiseLike<PageResult<T>>,
  context: string,
): Promise<T[]> => {
  const unique = Array.from(new Set(ids))
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += ID_CHUNK_SIZE) {
    chunks.push(unique.slice(i, i + ID_CHUNK_SIZE))
  }

  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const rows: T[] = []
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await fetchPage(chunk, from, from + PAGE_SIZE - 1)
        throwIfError(error, context)
        const page = data ?? []
        rows.push(...page)
        if (page.length < PAGE_SIZE) break
      }
      return rows
    }),
  )

  return results.flat()
}
