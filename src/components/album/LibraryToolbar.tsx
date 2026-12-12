import { SearchIcon } from '../ui/icons'
import { SORT_OPTIONS, STATUS_OPTIONS, type LibraryParams, type LibrarySort, type LibraryStatusFilter } from './libraryView'

type LibraryToolbarProps = LibraryParams & { placeholder?: string }

/** Filter box, status filter and sort for a grid of albums. State comes from useLibraryParams. */
export function LibraryToolbar({ query, sort, status, setQuery, setSort, setStatus, placeholder = 'Filter by album or artist' }: LibraryToolbarProps) {
  return (
    <div className="toolbar flex-1 justify-end">
      <label className="search-input basis-full sm:basis-auto sm:min-w-[200px] sm:flex-1 sm:max-w-[320px]">
        <SearchIcon size={16} />
        <input
          type="search"
          className="input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
          aria-label="Filter albums"
        />
      </label>
      <select className="select select-auto flex-1 sm:flex-none" value={status} onChange={(event) => setStatus(event.target.value as LibraryStatusFilter)} aria-label="Review status">
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <select className="select select-auto flex-1 sm:flex-none" value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)} aria-label="Sort albums">
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  )
}
