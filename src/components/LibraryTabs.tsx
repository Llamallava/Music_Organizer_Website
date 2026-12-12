import { useLocation } from 'react-router-dom'
import { TabLinks } from './ui/Layout'
import { DiscIcon, UsersIcon } from './ui/icons'

/** Albums / Artists switcher shown at the top of the library views. */
export function LibraryTabs() {
  const { pathname } = useLocation()
  const onArtists = pathname.startsWith('/artists')
  return (
    <TabLinks
      label="Library view"
      tabs={[
        { label: 'Albums', to: '/', active: !onArtists, icon: <DiscIcon size={14} /> },
        { label: 'Artists', to: '/artists', active: onArtists, icon: <UsersIcon size={14} /> },
      ]}
    />
  )
}
