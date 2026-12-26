import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { friendName } from '../hooks/useFriend'
import { removeFriendForCurrentUser, type FriendProfile } from '../lib/db/friendsData'
import { getInitial, toPossessive } from '../lib/format'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { BarChartIcon, DiscIcon, TrashIcon } from './ui/icons'
import { TabLinks } from './ui/Layout'
import { Menu } from './ui/Menu'
import { useToast } from './ui/toast'

/** Identity and navigation shared by a friend's library and stats pages. */
export function FriendHeader({ friend }: { friend: FriendProfile }) {
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const [confirmRemove, setConfirmRemove] = useState(false)
  const name = friendName(friend)
  const base = `/friends/${friend.userId}`

  return (
    <header className="page-header">
      <div className="flex min-w-0 items-center gap-4">
        <span className="avatar avatar-lg" aria-hidden>{getInitial(name)}</span>
        <div className="min-w-0">
          <h1 className="page-title truncate">{name}</h1>
          <p className="page-subtitle font-mono">{friend.friendCode}</p>
        </div>
      </div>
      <div className="toolbar">
        <TabLinks
          label={`${toPossessive(name)} pages`}
          tabs={[
            { label: 'Library', to: base, active: location.pathname === base, icon: <DiscIcon size={15} /> },
            { label: 'Stats', to: `${base}/stats`, active: location.pathname.startsWith(`${base}/stats`), icon: <BarChartIcon size={15} /> },
          ]}
        />
        <Menu
          label={`Options for ${name}`}
          triggerVariant="secondary"
          items={[{ label: 'Remove friend…', icon: <TrashIcon size={15} />, danger: true, onSelect: () => setConfirmRemove(true) }]}
        />
      </div>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={`Remove ${name}?`}
        description="You'll stop seeing each other's reviews and stats. You can add them again with their friend code."
        confirmLabel="Remove friend"
        onConfirm={async () => {
          await removeFriendForCurrentUser(friend.userId)
          toast({ message: `Removed ${name} from your friends.` })
          navigate('/friends', { replace: true })
        }}
      />
    </header>
  )
}
