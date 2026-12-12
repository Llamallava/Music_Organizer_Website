import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAsync } from '../hooks/useAsync'
import { getFriendsOverviewForCurrentUser } from '../lib/db/friendsData'
import { sendRecommendationForCurrentUser, type RecommendationType } from '../lib/db/toListenData'
import { getDisplayName } from '../lib/format'
import AlbumCover from './AlbumCover'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Spinner } from './ui/States'
import { useToast } from './ui/toast'

export type RecommendItem = {
  type: RecommendationType
  title: string
  artistName: string
  coverUrl?: string | null
}

type RecommendDialogProps = {
  item: RecommendItem | null
  onClose: () => void
}

/** Sends a song or album to a friend. Friends are loaded only when the dialog opens. */
export function RecommendDialog({ item, onClose }: RecommendDialogProps) {
  const toast = useToast()
  const friends = useAsync(item ? 'friends' : null, async () => (await getFriendsOverviewForCurrentUser()).friends)
  const [selectedId, setSelectedId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const friendList = friends.data ?? []
  const effectiveId = selectedId || friendList[0]?.userId || ''

  const close = () => {
    setError(null)
    setSelectedId('')
    onClose()
  }

  const send = async () => {
    if (!item || !effectiveId) return
    setBusy(true)
    setError(null)
    try {
      await sendRecommendationForCurrentUser({
        friendUserId: effectiveId,
        recommendationType: item.type,
        songName: item.title,
        artistName: item.artistName,
      })
      const friend = friendList.find((f) => f.userId === effectiveId)
      toast({ message: `Sent "${item.title}" to ${getDisplayName(friend?.username, friend?.friendCode)}.`, tone: 'success' })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send recommendation.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={item !== null}
      onClose={close}
      busy={busy}
      title={item?.type === 'album' ? 'Recommend this album' : 'Recommend this song'}
      actions={
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={() => void send()} disabled={busy || !effectiveId}>
            {busy ? 'Sending…' : 'Send'}
          </Button>
        </>
      }
    >
      {item && (
        <div className="flex items-center gap-3 rounded-xl border border-edge bg-surface-2/70 p-3">
          {item.coverUrl !== undefined && (
            <div className="w-14 shrink-0">
              <AlbumCover src={item.coverUrl ?? null} alt="" title={item.title} />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{item.title}</p>
            <p className="truncate text-sm text-ink-3">{item.artistName} · {item.type === 'album' ? 'Album' : 'Song'}</p>
          </div>
        </div>
      )}

      {friends.isLoading && <div className="flex justify-center py-2"><Spinner /></div>}
      {friends.error && <div className="notice notice-error">{friends.error}</div>}
      {friends.data && friendList.length === 0 && (
        <div className="notice notice-info">
          You haven't added any friends yet. <Link to="/friends" className="underline" onClick={close}>Add a friend</Link> to send recommendations.
        </div>
      )}
      {friendList.length > 0 && (
        <label className="field">
          <span className="field-label">Send to</span>
          <select className="select" value={effectiveId} onChange={(event) => setSelectedId(event.target.value)} disabled={busy}>
            {friendList.map((friend) => (
              <option key={friend.userId} value={friend.userId}>
                {getDisplayName(friend.username, friend.friendCode)}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <div className="notice notice-error">{error}</div>}
    </Dialog>
  )
}
