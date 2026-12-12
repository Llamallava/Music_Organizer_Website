import { getFriendsOverviewForCurrentUser, type FriendProfile } from '../lib/db/friendsData'
import { getDisplayName } from '../lib/format'
import { useAsync } from './useAsync'

/** Looks a friend up by id. `data` is null when they aren't (or are no longer) a friend. */
export const useFriend = (friendUserId: string) =>
  useAsync(`friend:${friendUserId}`, async (): Promise<FriendProfile | null> => {
    const overview = await getFriendsOverviewForCurrentUser()
    return overview.friends.find((friend) => friend.userId === friendUserId) ?? null
  })

export const friendName = (friend: FriendProfile) => getDisplayName(friend.username, friend.friendCode)
