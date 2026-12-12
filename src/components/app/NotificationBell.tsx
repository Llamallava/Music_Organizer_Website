import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/auth'
import { useAsync } from '../../hooks/useAsync'
import { useDismiss } from '../../hooks/useDismiss'
import {
  countNotificationsSince,
  describeNotification,
  listExploreNotificationsForCurrentUser,
  notificationHref,
} from '../../lib/db/notificationsData'
import { formatRelativeTime } from '../../lib/format'
import { Spinner } from '../ui/States'
import { BellIcon } from '../ui/icons'

const REFRESH_MS = 120_000
const seenKey = (userId: string) => `mo:notifications-seen:${userId}`

const readSeen = (userId: string) => {
  try {
    return localStorage.getItem(seenKey(userId))
  } catch {
    return null
  }
}

export function NotificationBell() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [openCount, setOpenCount] = useState(0)
  const [refreshToken, setRefreshToken] = useState(0)
  // What "seen" meant before this opening, so new items can be highlighted in the list.
  const [previousSeen, setPreviousSeen] = useState<string | null>(null)
  useDismiss(ref, open, () => setOpen(false))

  const userId = user?.id ?? null
  const unseen = useAsync(userId ? `${userId}:${refreshToken}` : null, () =>
    countNotificationsSince(userId ? readSeen(userId) : null),
  { keepPrevious: true })
  const list = useAsync(open && userId ? `${userId}:${openCount}` : null, listExploreNotificationsForCurrentUser)

  useEffect(() => {
    const refresh = () => setRefreshToken((n) => n + 1)
    const interval = window.setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  if (!userId) return null

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setPreviousSeen(readSeen(userId))
    try {
      localStorage.setItem(seenKey(userId), new Date().toISOString())
    } catch {
      // Private mode: the badge just won't persist.
    }
    setOpenCount((n) => n + 1)
    setRefreshToken((n) => n + 1)
    setOpen(true)
  }

  const badge = unseen.data ?? 0

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-icon relative"
        aria-label={badge > 0 ? `Notifications, ${badge} new` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <BellIcon size={18} />
        {badge > 0 && <span className="nav-badge">{badge > 9 ? '9+' : badge}</span>}
      </button>

      {open && (
        <div className="menu notif-panel" role="dialog" aria-label="Notifications">
          <div className="menu-label">Notifications</div>
          {list.isLoading && (
            <div className="flex justify-center p-6"><Spinner /></div>
          )}
          {list.error && <p className="px-3 py-4 text-sm text-err">{list.error}</p>}
          {list.data && list.data.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-ink-3">You're all caught up.</p>
          )}
          {list.data && list.data.length > 0 && (
            <div className="flex max-h-[60vh] flex-col overflow-y-auto">
              {list.data.map((notification) => {
                const isUnread =
                  notification.type !== 'to_listen_backlog' && (!previousSeen || notification.createdAt > previousSeen)
                return (
                  <button
                    key={notification.id}
                    type="button"
                    className={`notif-item${isUnread ? ' is-unread' : ''}`}
                    onClick={() => {
                      setOpen(false)
                      navigate(notificationHref(notification))
                    }}
                  >
                    <span className={`notif-dot${isUnread ? '' : ' is-read'}`} />
                    <span className="min-w-0">
                      <span className="notif-text block">{describeNotification(notification)}</span>
                      {notification.type !== 'to_listen_backlog' && (
                        <span className="notif-time block">{formatRelativeTime(notification.createdAt)}</span>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
