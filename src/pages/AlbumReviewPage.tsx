import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import AlbumCover from '../components/AlbumCover'
import { RecommendDialog, type RecommendItem } from '../components/RecommendDialog'
import { Button, ButtonLink } from '../components/ui/Button'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, ListIcon, MusicIcon, SendIcon } from '../components/ui/icons'
import { Menu } from '../components/ui/Menu'
import { EmptyState, ErrorState, LoadingState, Spinner } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { AlbumSidebar, type SectionSummary } from '../components/workspace/AlbumSidebar'
import { useScrollLock, useWorkspaceDrawers } from '../components/workspace/hooks'
import { LyricsPanel, type LyricsEditor } from '../components/workspace/LyricsPanel'
import {
  CONCLUSION_KEY,
  findSection,
  paramFromSection,
  sectionFromParam,
  sectionLabel,
  sectionOrder,
  trackNumberOf,
  type SectionKey,
} from '../components/workspace/sections'
import { accentStyle, useAlbumAccent } from '../hooks/useAlbumAccent'
import { useAsync } from '../hooks/useAsync'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { deleteLyricsOverrideForCurrentUser, listLyricsOverridesForAlbum, saveLyricsOverrideForCurrentUser } from '../lib/db/lyricsData'
import {
  getAlbumWorkspaceForCurrentUser,
  updateTrackLyrics,
  updateTrackLyricsStatus,
  upsertConclusionSectionForCurrentUser,
  upsertTrackReviewSectionForCurrentUser,
  type AlbumWorkspace,
  type ReviewSection,
} from '../lib/db/reviewsData'
import { fetchLyricsAsync, toLyricsStatusRecord } from '../lib/external/lyrics'
import { countWords, formatDuration, formatScore, formatScoreFixed, parseScore, pluralize } from '../lib/format'
import { queueWrite, trackWrite } from '../lib/pendingWrites'

// ---------------------------------------------------------------------------
// Drafts: what's in the editor for each section, compared against what's saved.
// ---------------------------------------------------------------------------

type Draft = {
  notesLyrically: string
  notesSonically: string
  scoreInput: string
  isInterlude: boolean
}

type DraftMap = Partial<Record<SectionKey, Draft>>
type NotesField = 'notesLyrically' | 'notesSonically'

const EMPTY_DRAFT: Draft = { notesLyrically: '', notesSonically: '', scoreInput: '', isInterlude: false }

const draftFromSection = (section: ReviewSection | null): Draft => ({
  notesLyrically: section?.notesLyrically ?? '',
  notesSonically: section?.notesSonically ?? '',
  scoreInput: section?.score === null || section?.score === undefined ? '' : formatScore(section.score),
  isInterlude: section?.isInterlude ?? false,
})

const buildDrafts = (workspace: AlbumWorkspace): DraftMap =>
  Object.fromEntries(sectionOrder(workspace.tracks).map((key) => [key, draftFromSection(findSection(workspace, key))]))

/** "8" and "8.0" are the same score; anything unparsable is compared as typed. */
const sameScore = (a: string, b: string) => {
  const pa = parseScore(a)
  const pb = parseScore(b)
  return pa.error || pb.error ? a.trim() === b.trim() : pa.value === pb.value
}

const isDirty = (draft: Draft | undefined, saved: Draft | undefined) => {
  const d = draft ?? EMPTY_DRAFT
  const s = saved ?? EMPTY_DRAFT
  return (
    d.notesLyrically !== s.notesLyrically ||
    d.notesSonically !== s.notesSonically ||
    d.isInterlude !== s.isInterlude ||
    !sameScore(d.scoreInput, s.scoreInput)
  )
}

// ---------------------------------------------------------------------------
// Writing sections to the database.
// ---------------------------------------------------------------------------

type WriteEntry = { key: SectionKey; draft: Draft; saved: Draft | undefined }
type WriteOutcome = {
  succeeded: { key: SectionKey; sent: Draft; stored: Draft; keptScore: boolean }[]
  failed: { key: SectionKey; draft: Draft; message: string }[]
}

/**
 * Saves sections in parallel. A score that isn't a valid number keeps its last saved
 * value (`keptScore`) so the notes still save; manual saves check scores before this.
 */
const writeSections = async (userSavedAlbumId: string, entries: WriteEntry[]): Promise<WriteOutcome> => {
  const results = await Promise.allSettled(
    entries.map(({ key, draft, saved }) => {
      const parsed = parseScore(draft.scoreInput)
      const keptScore = parsed.error !== null
      const score = keptScore ? parseScore(saved?.scoreInput ?? '').value : parsed.value
      const trackNumber = trackNumberOf(key)
      return queueWrite(`review-section:${userSavedAlbumId}:${key}`, async () => {
        if (trackNumber === null) {
          await upsertConclusionSectionForCurrentUser({ userSavedAlbumId, notesLyrically: draft.notesLyrically, score })
        } else {
          await upsertTrackReviewSectionForCurrentUser({
            userSavedAlbumId,
            trackNumber,
            isInterlude: draft.isInterlude,
            notesLyrically: draft.notesLyrically,
            notesSonically: draft.notesSonically,
            score,
          })
        }
        return { key, sent: draft, stored: { ...draft, scoreInput: score === null ? '' : formatScore(score) }, keptScore }
      })
    }),
  )

  const outcome: WriteOutcome = { succeeded: [], failed: [] }
  results.forEach((result, index) => {
    const { key, draft } = entries[index]
    if (result.status === 'fulfilled') outcome.succeeded.push(result.value)
    else outcome.failed.push({ key, draft, message: result.reason instanceof Error ? result.reason.message : 'Save failed.' })
  })
  return outcome
}

/** Changes whose save on the way out of a review failed; reopening that review puts them back. */
const strandedDrafts = new Map<string, DraftMap>()

const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

const PLACEHOLDERS: Record<NotesField | 'conclusion', string> = {
  notesLyrically: 'What is this song saying? Which lines stay with you?',
  notesSonically: 'How does it sound? Production, performance, the moment it clicks…',
  conclusion: 'How does the album hold together? What will you take away from it?',
}

// ---------------------------------------------------------------------------
// Page: loads the review, then hands it to the workspace.
// ---------------------------------------------------------------------------

type LoadedReview = { workspace: AlbumWorkspace; overrides: Record<number, string> }

function AlbumReviewPage() {
  const { userSavedAlbumId = '' } = useParams()
  const review = useAsync(userSavedAlbumId ? `review:${userSavedAlbumId}` : null, async (): Promise<LoadedReview | null> => {
    const [workspace, overrides] = await Promise.all([
      getAlbumWorkspaceForCurrentUser(userSavedAlbumId),
      listLyricsOverridesForAlbum(userSavedAlbumId),
    ])
    return workspace ? { workspace, overrides } : null
  })
  useDocumentTitle(review.data?.workspace.album.title)

  if (review.error && !review.data) {
    return (
      <main className="ws-page grid place-items-center">
        <ErrorState title="Couldn't open this review" message={review.error} onRetry={review.reload} />
      </main>
    )
  }
  if (review.isLoading || review.data === undefined) {
    return (
      <main className="ws-page grid place-items-center">
        <LoadingState label="Opening review…" />
      </main>
    )
  }
  if (review.data === null) {
    return (
      <main className="ws-page grid place-items-center">
        <EmptyState title="Review not found" action={<ButtonLink to="/" variant="primary">Back to library</ButtonLink>}>
          This album isn't in your library. It may have been removed.
        </EmptyState>
      </main>
    )
  }

  return <ReviewWorkspace key={userSavedAlbumId} initial={review.data} />
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

function ReviewWorkspace({ initial }: { initial: LoadedReview }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [workspace, setWorkspace] = useState(initial.workspace)
  const [overrides, setOverrides] = useState(initial.overrides)
  const [saved, setSaved] = useState<DraftMap>(() => buildDrafts(initial.workspace))
  const [drafts, setDrafts] = useState<DraftMap>(() => ({
    ...buildDrafts(initial.workspace),
    ...strandedDrafts.get(initial.workspace.userSavedAlbumId),
  }))
  const [tab, setTab] = useState<NotesField>('notesLyrically')
  const [savingCount, setSavingCount] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(() =>
    strandedDrafts.has(initial.workspace.userSavedAlbumId) ? "Your last changes didn't save, so they're back here. Save to try again." : null,
  )
  const [justSaved, setJustSaved] = useState<SectionKey | 'all' | null>(null)
  const [tracksOpen, setTracksOpen] = useState(false)
  const [lyricsOpen, setLyricsOpen] = useState(false)
  const [recommendItem, setRecommendItem] = useState<RecommendItem | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // Where the cursor was in the editor, so a quote lands there even after focus moves to the lyrics.
  const caretRef = useRef<{ editorKey: string; start: number; end: number } | null>(null)

  useScrollLock()
  useWorkspaceDrawers({ tracksOpen, lyricsOpen, setTracksOpen, setLyricsOpen })
  const accent = useAlbumAccent(workspace.album.coverUrl)

  const { album, tracks, userSavedAlbumId } = workspace
  const isSaving = savingCount > 0
  const order = useMemo(() => sectionOrder(tracks), [tracks])

  // Restored changes now live in this workspace's drafts.
  useEffect(() => {
    strandedDrafts.delete(userSavedAlbumId)
  }, [userSavedAlbumId])
  const activeKey = sectionFromParam(searchParams.get('track'), tracks)
  const activeIndex = order.indexOf(activeKey)
  const isConclusion = activeKey === CONCLUSION_KEY
  const activeTrackNumber = trackNumberOf(activeKey)
  const activeTrack = tracks.find((track) => track.trackNumber === activeTrackNumber) ?? null
  const draft = drafts[activeKey] ?? EMPTY_DRAFT
  const notesField: NotesField = isConclusion ? 'notesLyrically' : tab
  const editorKey = `${activeKey}:${notesField}`
  const score = parseScore(draft.scoreInput)

  const dirtyKeys = order.filter((key) => isDirty(drafts[key], saved[key]))
  const isActiveDirty = dirtyKeys.includes(activeKey)
  const otherDirtyCount = dirtyKeys.length - (isActiveDirty ? 1 : 0)

  const lyricsText = activeTrack ? (overrides[activeTrack.trackNumber] ?? activeTrack.lyrics) : ''
  const isLyricsEdited = activeTrack ? overrides[activeTrack.trackNumber] !== undefined : false

  // --- Navigation ---------------------------------------------------------

  const select = (key: SectionKey) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('track', paramFromSection(key))
        return next
      },
      { replace: true },
    )
    setTracksOpen(false)
    setSaveError(null)
    setJustSaved(null)
  }

  const go = (direction: 1 | -1) => {
    const next = order[activeIndex + direction]
    if (next) select(next)
  }

  // --- Editing ------------------------------------------------------------

  const updateDraft = (patch: Partial<Draft>) => {
    setJustSaved(null)
    setDrafts((previous) => ({ ...previous, [activeKey]: { ...(previous[activeKey] ?? EMPTY_DRAFT), ...patch } }))
  }

  const stepScore = (delta: number) => {
    const base = score.value ?? 0
    const next = Math.min(10, Math.max(0, Math.round((base + delta) * 10) / 10))
    updateDraft({ scoreInput: formatScore(next) })
  }

  const onScoreKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.altKey) return // Alt+arrows change track
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const size = event.shiftKey ? 1 : 0.1
      stepScore(event.key === 'ArrowUp' ? size : -size)
    }
  }

  const rememberCaret = () => {
    const el = textareaRef.current
    if (el) caretRef.current = { editorKey, start: el.selectionStart, end: el.selectionEnd }
  }

  const insertQuote = (text: string) => {
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length === 0) return
    const block = `"${lines.join('\n')}"`
    const value = draft[notesField]
    const caret = caretRef.current?.editorKey === editorKey ? caretRef.current : null
    const start = Math.min(caret?.start ?? value.length, value.length)
    const end = Math.min(caret?.end ?? value.length, value.length)
    const before = value.slice(0, start)
    const after = value.slice(end)
    const inserted = `${before && !before.endsWith('\n') ? '\n' : ''}${block}${after.startsWith('\n') ? '' : '\n'}`
    const cursor = before.length + inserted.length
    updateDraft({ [notesField]: before + inserted + after })
    caretRef.current = { editorKey, start: cursor, end: cursor }

    // In drawer layouts, stay in the lyrics (and don't pop the keyboard); otherwise jump back to writing.
    if (window.matchMedia('(min-width: 1180px)').matches) {
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (!el) return
        el.focus()
        el.setSelectionRange(cursor, cursor)
      })
    } else {
      toast({ message: 'Quoted in your notes.', duration: 1800 })
    }
  }

  // --- Saving -------------------------------------------------------------

  const entriesFor = (keys: SectionKey[]): WriteEntry[] => keys.map((key) => ({ key, draft: drafts[key] ?? EMPTY_DRAFT, saved: saved[key] }))

  /**
   * Saves sections and updates the editor with the result.
   * - manual (Save, Save all): every score must be valid first, so nothing half-saves.
   * - background (switching away from the tab): saves what it can; an invalid score
   *   stays in the editor, unsaved, with its error showing.
   */
  const saveSections = async (keys: SectionKey[], mode: 'manual' | 'background' = 'manual') => {
    if (keys.length === 0) return

    if (mode === 'manual') {
      for (const key of keys) {
        const { error } = parseScore(drafts[key]?.scoreInput ?? '')
        if (error) {
          if (key !== activeKey) select(key)
          setSaveError(`${sectionLabel(key, tracks)}: ${error}.`)
          return
        }
      }
    }

    setSavingCount((count) => count + 1)
    setSaveError(null)
    setJustSaved(null)
    const { succeeded, failed } = await writeSections(userSavedAlbumId, entriesFor(keys))

    setSaved((previous) => {
      const next = { ...previous }
      for (const { key, stored } of succeeded) next[key] = stored
      return next
    })
    // Tidy the score text ("8.0" → "8") unless the section was edited while saving.
    setDrafts((previous) => {
      const next = { ...previous }
      for (const { key, sent, stored, keptScore } of succeeded) if (!keptScore && previous[key] === sent) next[key] = stored
      return next
    })
    setSavingCount((count) => count - 1)

    if (failed.length > 0) {
      const names = failed.map((failure) => sectionLabel(failure.key, tracks)).join(', ')
      setSaveError(
        failed.length === 1 ? `Couldn't save ${names}. ${failed[0].message}` : `Couldn't save ${failed.length} sections (${names}). ${failed[0].message}`,
      )
    } else {
      setJustSaved(mode === 'manual' && keys.length === 1 ? keys[0] : 'all')
      if (mode === 'manual' && keys.length > 1) toast({ message: `Saved ${pluralize(keys.length, 'section')}.`, tone: 'success' })
    }
  }

  const saveCurrent = () => void saveSections(isActiveDirty ? [activeKey] : [])
  const saveAll = () => void saveSections(dirtyKeys)

  // --- Autosave -----------------------------------------------------------

  // Leaving the review (any link, the back button, another album): save everything
  // that changed. The workspace is gone by the time this finishes, so report by toast.
  // If it fails, the changes are kept and come back when the review is reopened.
  const saveOnExit = useEffectEvent(() => {
    const entries = entriesFor(dirtyKeys)
    if (entries.length === 0) return
    const reviewId = userSavedAlbumId
    const title = album.title
    const labelFor = (key: SectionKey) => sectionLabel(key, tracks)

    void trackWrite(
      writeSections(reviewId, entries).then(({ succeeded, failed }) => {
        if (failed.length > 0) {
          strandedDrafts.set(reviewId, Object.fromEntries(failed.map((failure) => [failure.key, failure.draft])))
          toast({
            tone: 'error',
            message: `Couldn't save your changes to ${title}. ${failed[0].message}`,
            action: { label: 'Reopen', onClick: () => navigate(`/reviews/${reviewId}?track=${paramFromSection(failed[0].key)}`) },
            duration: 12000,
          })
          return
        }
        const kept = succeeded.find((result) => result.keptScore)
        toast(
          kept
            ? { message: `Saved ${title}. ${labelFor(kept.key)} kept its old score, since the new one wasn't a number from 0 to 10.`, duration: 7000 }
            : { message: `Saved your review of ${title}.`, tone: 'success', duration: 2500 },
        )
      }),
    )
  })

  useEffect(() => () => saveOnExit(), [])

  // Switching tabs or apps (on phones, often the last chance before the page is closed).
  const onVisibilityChange = useEffectEvent(() => {
    if (document.visibilityState === 'hidden') void saveSections(dirtyKeys, 'background')
  })

  useEffect(() => {
    const handler = () => onVisibilityChange()
    document.addEventListener('visibilitychange', handler)
    return () => document.removeEventListener('visibilitychange', handler)
  }, [])

  // --- Keyboard and leave guard -------------------------------------------

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (event.shiftKey) saveAll()
      else saveCurrent()
      return
    }
    if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      go(event.key === 'ArrowDown' ? 1 : -1)
    }
  })

  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKeyDown(event)
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  // Closing or reloading the tab can't wait for a save, so warn instead.
  const hasUnsaved = dirtyKeys.length > 0
  useEffect(() => {
    if (!hasUnsaved) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasUnsaved])

  // --- Lyrics -------------------------------------------------------------

  const setOverride = (trackNumber: number, text: string | null) =>
    setOverrides((previous) => {
      const next = { ...previous }
      if (text === null) delete next[trackNumber]
      else next[trackNumber] = text
      return next
    })

  const lyricsEditor: LyricsEditor | undefined = activeTrack
    ? {
        onSave: async (text) => {
          if (text === activeTrack.lyrics) {
            await deleteLyricsOverrideForCurrentUser(userSavedAlbumId, activeTrack.trackNumber)
            setOverride(activeTrack.trackNumber, null)
          } else {
            await saveLyricsOverrideForCurrentUser(userSavedAlbumId, activeTrack.trackNumber, text)
            setOverride(activeTrack.trackNumber, text)
          }
        },
        onRevert: async () => {
          await deleteLyricsOverrideForCurrentUser(userSavedAlbumId, activeTrack.trackNumber)
          setOverride(activeTrack.trackNumber, null)
        },
        onRefetch: async () => {
          const result = await fetchLyricsAsync({
            songName: activeTrack.title,
            artistName: album.artistNames[0] ?? album.artistName,
            albumName: album.title,
            durationSeconds: activeTrack.durationSeconds,
          })
          const status = toLyricsStatusRecord(result)
          const patchTrack = (fields: Partial<AlbumWorkspace['tracks'][number]>) =>
            setWorkspace((previous) => ({
              ...previous,
              tracks: previous.tracks.map((track) => (track.id === activeTrack.id ? { ...track, ...fields } : track)),
            }))

          if (!result.ok) {
            // Keep whatever lyrics are stored; only record the failure when there's nothing to show.
            if (!activeTrack.lyrics.trim()) {
              await updateTrackLyricsStatus(activeTrack.id, status)
              patchTrack({ lyricsStatus: status })
            }
            throw new Error(result.message)
          }
          await updateTrackLyrics(activeTrack.id, result.lyrics, status)
          await deleteLyricsOverrideForCurrentUser(userSavedAlbumId, activeTrack.trackNumber)
          setOverride(activeTrack.trackNumber, null)
          patchTrack({ lyrics: result.lyrics, lyricsStatus: status })
        },
      }
    : undefined

  // --- Derived display ----------------------------------------------------

  const summaryFor = (key: SectionKey): SectionSummary => {
    const section = drafts[key] ?? EMPTY_DRAFT
    return { score: parseScore(section.scoreInput).value, dirty: isDirty(section, saved[key]), interlude: section.isInterlude }
  }

  const trackAverage = useMemo(() => {
    const scores = tracks
      .map((track) => drafts[`track:${track.trackNumber}`])
      .filter((section): section is Draft => section !== undefined && !section.isInterlude)
      .map((section) => parseScore(section.scoreInput).value)
      .filter((value): value is number => value !== null)
    return scores.length > 0 ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null
  }, [drafts, tracks])

  const previousKey = order[activeIndex - 1]
  const nextKey = order[activeIndex + 1]
  const lyricallyWords = countWords(draft.notesLyrically)
  const sonicallyWords = countWords(draft.notesSonically)

  let status: { text: string; tone: '' | 'is-dirty' | 'is-error' } | null = null
  if (saveError) status = { text: saveError, tone: 'is-error' }
  else if (isActiveDirty) status = { text: 'Unsaved changes', tone: 'is-dirty' }
  else if (justSaved === activeKey || justSaved === 'all') status = { text: 'Saved', tone: '' }

  return (
    <main className="ws-page" style={accentStyle(accent)}>
      <div className="ws-shell">
        <AlbumSidebar
          album={album}
          tracks={tracks}
          summaryFor={summaryFor}
          activeKey={activeKey}
          onSelect={select}
          artistHref={`/artists/${encodeURIComponent(album.artistName)}`}
          isOpen={tracksOpen}
        />

        <section className="ws-panel ws-main" aria-label="Review">
          <div className="ws-mobile-album">
            <Button variant="secondary" size="sm" className="ws-drawer-toggle for-tracks" onClick={() => setTracksOpen(true)} aria-label="Show tracklist">
              <ListIcon size={15} /> Tracks
            </Button>
            <AlbumCover src={album.coverUrl} alt="" title={album.title} loading="eager" />
            <div className="ws-mobile-album-text">
              <p className="text-sm font-semibold text-ink">{album.title}</p>
              <p className="text-xs text-ink-3">{album.artistName}</p>
            </div>
          </div>

          <header className="ws-head">
            <div className="ws-head-text">
              <p className="eyebrow">{isConclusion ? 'Album conclusion' : `Track ${activeTrackNumber} of ${tracks.length}`}</p>
              <h2 className="ws-head-title">{isConclusion ? 'Conclusion' : (activeTrack?.title ?? `Track ${activeTrackNumber}`)}</h2>
              <div className="ws-head-meta">
                {isConclusion ? (
                  <span>Your overall take on {album.title}</span>
                ) : (
                  <>
                    {activeTrack?.durationSeconds ? <span className="font-mono">{formatDuration(activeTrack.durationSeconds)}</span> : null}
                    {draft.isInterlude && <span className="chip">Interlude</span>}
                  </>
                )}
              </div>
            </div>

            <div className="ws-score">
              <div className="ws-score-row">
                <input
                  className="ws-score-input"
                  inputMode="decimal"
                  autoComplete="off"
                  value={draft.scoreInput}
                  onChange={(event) => updateDraft({ scoreInput: event.target.value })}
                  onKeyDown={onScoreKeyDown}
                  placeholder="–"
                  aria-label={isConclusion ? 'Album score out of 10' : 'Track score out of 10'}
                  aria-invalid={score.error ? true : undefined}
                  aria-describedby="ws-score-hint"
                />
                <span className="ws-score-of">/10</span>
                <div className="ws-score-steps">
                  <Button variant="ghost" size="sm" onClick={() => stepScore(0.5)} aria-label="Raise score by 0.5" tabIndex={-1}>
                    <ChevronUpIcon size={14} />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => stepScore(-0.5)} aria-label="Lower score by 0.5" tabIndex={-1}>
                    <ChevronDownIcon size={14} />
                  </Button>
                </div>
              </div>
              <p id="ws-score-hint" className={`ws-score-hint${score.error ? ' is-error' : ''}`}>
                {score.error ?? (isConclusion && trackAverage !== null ? `Track average ${formatScoreFixed(trackAverage)}` : ' ')}
              </p>
            </div>
          </header>

          <div className="ws-tabs">
            {isConclusion ? (
              <span className="ws-tab is-active" style={{ cursor: 'default' }}>
                Notes
                {lyricallyWords > 0 && <span className="ws-tab-count">{lyricallyWords}</span>}
              </span>
            ) : (
              <div role="tablist" aria-label="Notes" className="flex">
                {(
                  [
                    ['notesLyrically', 'Lyrically', lyricallyWords],
                    ['notesSonically', 'Sonically', sonicallyWords],
                  ] as const
                ).map(([field, label, words]) => (
                  <button
                    key={field}
                    type="button"
                    role="tab"
                    aria-selected={tab === field}
                    className={`ws-tab${tab === field ? ' is-active' : ''}`}
                    onClick={() => setTab(field)}
                  >
                    {label}
                    {tab === field ? words > 0 && <span className="ws-tab-count">{words}</span> : words > 0 && <span className="ws-tab-dot" title="Has notes" />}
                  </button>
                ))}
              </div>
            )}
            <div className="ws-tabs-end">
              {!isConclusion && (
                <button
                  type="button"
                  className="ws-interlude"
                  aria-pressed={draft.isInterlude}
                  onClick={() => updateDraft({ isInterlude: !draft.isInterlude })}
                  title="Interludes, skits and intros are ranked in their own list and left out of the album's track average."
                >
                  Interlude
                </button>
              )}
              {!isConclusion && (
                <Button variant="secondary" size="sm" className="ws-drawer-toggle for-lyrics" onClick={() => setLyricsOpen(true)} aria-label="Lyrics">
                  <MusicIcon size={14} /> <span className="ws-lyrics-label">Lyrics</span>
                </Button>
              )}
            </div>
          </div>

          <div className="ws-editor">
            <textarea
              key={editorKey}
              ref={textareaRef}
              className="ws-textarea"
              value={draft[notesField]}
              onChange={(event) => updateDraft({ [notesField]: event.target.value })}
              onSelect={rememberCaret}
              onBlur={rememberCaret}
              placeholder={isConclusion ? PLACEHOLDERS.conclusion : PLACEHOLDERS[notesField]}
              aria-label={isConclusion ? 'Conclusion notes' : `${notesField === 'notesLyrically' ? 'Lyrical' : 'Sonic'} notes for ${activeTrack?.title ?? 'this track'}`}
              spellCheck
            />
          </div>

          <footer className="ws-foot">
            <div className="ws-foot-nav">
              <Button variant="ghost" size="sm" onClick={() => go(-1)} disabled={!previousKey} title="Previous (Alt+↑)" aria-label="Previous section">
                <ChevronLeftIcon size={16} />
                {previousKey && <span>{sectionLabel(previousKey, tracks)}</span>}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => go(1)} disabled={!nextKey} title="Next (Alt+↓)" aria-label="Next section">
                {nextKey && <span>{sectionLabel(nextKey, tracks)}</span>}
                <ChevronRightIcon size={16} />
              </Button>
            </div>

            <div className="ws-foot-actions">
              {isSaving ? (
                <span className="ws-foot-status"><Spinner /> Saving…</span>
              ) : (
                status && (
                  <span
                    className={`ws-foot-status ${status.tone}`}
                    role={status.tone === 'is-error' ? 'alert' : 'status'}
                    title={status.tone === 'is-dirty' ? 'Saves automatically when you leave this review' : undefined}
                  >
                    {status.text}
                  </span>
                )
              )}
              {otherDirtyCount > 0 && (
                <Button size="sm" onClick={saveAll} disabled={isSaving} title={`Save every section with changes (${MOD_KEY}+Shift+S)`}>
                  Save all ({dirtyKeys.length})
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={saveCurrent} disabled={!isActiveDirty || isSaving} title={`Save (${MOD_KEY}+S)`}>
                Save
              </Button>
              <Menu
                label="More actions"
                placement="above"
                items={[
                  ...(activeTrack
                    ? [{ label: 'Recommend this song', icon: <SendIcon size={15} />, onSelect: () => setRecommendItem({ type: 'song', title: activeTrack.title, artistName: album.artistName, coverUrl: album.coverUrl }) }]
                    : []),
                  { label: 'Recommend this album', icon: <SendIcon size={15} />, onSelect: () => setRecommendItem({ type: 'album', title: album.title, artistName: album.artistName, coverUrl: album.coverUrl }) },
                ]}
              />
            </div>
          </footer>
        </section>

        <LyricsPanel
          track={activeTrack}
          text={lyricsText}
          isEdited={isLyricsEdited}
          isOpen={lyricsOpen}
          onClose={() => setLyricsOpen(false)}
          onQuote={insertQuote}
          editor={lyricsEditor}
        />
      </div>

      {tracksOpen && <div className="ws-scrim for-tracks" onClick={() => setTracksOpen(false)} />}
      {lyricsOpen && <div className="ws-scrim for-lyrics" onClick={() => setLyricsOpen(false)} />}

      <RecommendDialog item={recommendItem} onClose={() => setRecommendItem(null)} />
    </main>
  )
}

export default AlbumReviewPage
