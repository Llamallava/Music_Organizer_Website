import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Dialog } from '../components/ui/Dialog'
import { ChevronRightIcon, CopyIcon, TrashIcon, UsersIcon } from '../components/ui/icons'
import { PageHeader } from '../components/ui/Layout'
import { Menu } from '../components/ui/Menu'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAsync } from '../hooks/useAsync'
import { useCopy } from '../hooks/useCopy'
import {
  addFriendByCodeForCurrentUser,
  getFriendsOverviewForCurrentUser,
  lookupFriendByCodeForCurrentUser,
  removeFriendForCurrentUser,
  type FriendProfile,
} from '../lib/db/friendsData'
import { getDisplayName, getInitial, pluralize } from '../lib/format'

const nameOf = (friend: FriendProfile) => getDisplayName(friend.username, friend.friendCode)

function FriendsPage() {
  const toast = useToast()
  const copy = useCopy()
  const overview = useAsync('friends-overview', getFriendsOverviewForCurrentUser)
  const [code, setCode] = useState('')
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [isLooking, setIsLooking] = useState(false)
  const [candidate, setCandidate] = useState<FriendProfile | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<FriendProfile | null>(null)

  const friends = overview.data?.friends ?? []
  const myFriendCode = overview.data?.myFriendCode ?? ''
  const candidateIsFriend = candidate ? friends.some((friend) => friend.userId === candidate.userId) : false

  const lookUp = async (event: FormEvent) => {
    event.preventDefault()
    setIsLooking(true)
    setLookupError(null)
    try {
      setCandidate(await lookupFriendByCodeForCurrentUser(code))
      setAddError(null)
    } catch (error) {
      setLookupError(error instanceof Error ? error.message : 'Could not look up that code.')
    } finally {
      setIsLooking(false)
    }
  }

  const confirmAdd = async () => {
    if (!candidate) return
    setIsAdding(true)
    setAddError(null)
    try {
      await addFriendByCodeForCurrentUser(candidate.friendCode)
      toast({ message: `${nameOf(candidate)} is now your friend.`, tone: 'success' })
      setCandidate(null)
      setCode('')
      overview.reload()
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Could not add this friend.')
    } finally {
      setIsAdding(false)
    }
  }

  return (
    <main className="page page-narrow">
      <PageHeader title="Friends" subtitle="Read each other's reviews and compare stats." />

      {overview.error && <ErrorState title="Couldn't load your friends" message={overview.error} onRetry={overview.reload} />}
      {overview.isLoading && <LoadingState />}

      {overview.data && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="card card-pad">
              <p className="eyebrow">Your friend code</p>
              <div className="mt-2 flex items-center gap-3">
                <p className="friend-code">{myFriendCode}</p>
                <Button variant="ghost" size="sm" icon onClick={() => void copy(myFriendCode, 'Friend code')} aria-label="Copy friend code">
                  <CopyIcon size={16} />
                </Button>
              </div>
              <p className="mt-2 text-sm text-ink-3">Share it so friends can add you.</p>
            </section>

            <form className="card card-pad" onSubmit={lookUp} noValidate>
              <label className="field">
                <span className="eyebrow">Add a friend</span>
                <div className="mt-2 flex gap-2">
                  <input
                    className="input font-mono uppercase tracking-[0.12em]"
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value.toUpperCase())
                      setLookupError(null)
                    }}
                    placeholder="FRIEND CODE"
                    maxLength={10}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={lookupError ? true : undefined}
                    aria-describedby="friend-code-help"
                  />
                  <Button type="submit" variant="primary" disabled={isLooking || code.trim().length === 0}>
                    {isLooking ? 'Checking…' : 'Find'}
                  </Button>
                </div>
              </label>
              <p id="friend-code-help" className={lookupError ? 'field-error mt-2' : 'mt-2 text-sm text-ink-3'}>
                {lookupError ?? 'Codes are 10 letters and numbers.'}
              </p>
            </form>
          </div>

          <section className="mt-10">
            <h2 className="eyebrow mb-3">{friends.length > 0 ? pluralize(friends.length, 'friend') : 'Friends'}</h2>
            {friends.length === 0 ? (
              <EmptyState icon={<UsersIcon size={22} />} title="No friends yet">
                Add someone with their friend code to read their reviews.
              </EmptyState>
            ) : (
              <ul>
                {friends.map((friend) => (
                  <li key={friend.userId} className="list-row">
                    <Link to={`/friends/${friend.userId}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="avatar" aria-hidden>{getInitial(nameOf(friend))}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{nameOf(friend)}</span>
                        <span className="block font-mono text-xs text-ink-3">{friend.friendCode}</span>
                      </span>
                      <ChevronRightIcon size={16} className="ml-auto text-ink-4" />
                    </Link>
                    <Menu
                      label={`Options for ${nameOf(friend)}`}
                      items={[{ label: 'Remove friend…', icon: <TrashIcon size={15} />, danger: true, onSelect: () => setPendingRemove(friend) }]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <Dialog
        open={candidate !== null}
        onClose={() => setCandidate(null)}
        busy={isAdding}
        title={candidateIsFriend ? 'Already friends' : 'Add this friend?'}
        actions={
          <>
            <Button onClick={() => setCandidate(null)} disabled={isAdding}>{candidateIsFriend ? 'Close' : 'Cancel'}</Button>
            {!candidateIsFriend && (
              <Button variant="primary" onClick={() => void confirmAdd()} disabled={isAdding}>
                {isAdding ? 'Adding…' : 'Add friend'}
              </Button>
            )}
          </>
        }
      >
        {candidate && (
          <div className="flex items-center gap-3">
            <span className="avatar avatar-lg" aria-hidden>{getInitial(nameOf(candidate))}</span>
            <div>
              <p className="font-semibold text-ink">{nameOf(candidate)}</p>
              <p className="font-mono text-sm text-ink-3">{candidate.friendCode}</p>
            </div>
          </div>
        )}
        {candidateIsFriend && <p className="text-sm text-ink-3">This person is already in your friends list.</p>}
        {addError && <div className="notice notice-error">{addError}</div>}
      </Dialog>

      <ConfirmDialog
        open={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        title={`Remove ${pendingRemove ? nameOf(pendingRemove) : 'friend'}?`}
        description="You'll stop seeing each other's reviews and stats. You can add them again with their friend code."
        confirmLabel="Remove friend"
        onConfirm={async () => {
          if (!pendingRemove) return
          const removed = pendingRemove
          await removeFriendForCurrentUser(removed.userId)
          overview.setData((current) => ({ ...current, friends: current.friends.filter((friend) => friend.userId !== removed.userId) }))
          toast({ message: `Removed ${nameOf(removed)}.` })
        }}
      />
    </main>
  )
}

export default FriendsPage
