# Music Organizer — Senior Product/Engineering Critique

Scope: full read of the routing, every page, the `src/lib/db` data layer, `src/lib/external` integrations, all 27 Supabase migrations, all Edge Functions, CI, and docs. `tsc -b` passes; `eslint .` fails with 22 errors. No tests exist. Uncommitted work in progress (LRCLIB/Genius lyrics rewrite) was included in the review.

Labels: **[Verified]** = read in code. **[Inferred]** = reasoned from code/config but not executed against the live project.

---

## 1. What this app is

A single-page React 19 + Supabase app (deployed to GitHub Pages) for writing **track-by-track album reviews**. You search MusicBrainz for a release, the app pulls the tracklist and scrapes lyrics for every track, and you get a "workspace" per album: tracklist on the left, two notes tabs per track ("lyrically" / "sonically") plus a 0–10 score in the centre, lyrics on the right with click-to-quote, and a final "Conclusion" with an album score. Around that core sit a stats page (top albums/songs/artists, word counts, favourite words), a search-your-own-library page, an artist browser, a free-text "To-Listen" list, a friends system (friend codes → read access to each other's libraries, reviews and stats, plus song/album recommendations that create notifications), and a cosmetic home-screen background that cycles your album covers. Playlists + Spotify export are built but switched off.

**Who it's for:** the docs never say. `PRODUCT_VISION.md` describes the review workspace layout, not a user or a problem. Reading the code, the user is a **serious album listener who wants to write a private, structured, per-track journal**, closer to a personal "album diary" than to a social network like RateYourMusic or Letterboxd for music. The friends layer is a small-circle add-on. **That nobody wrote down who it's for is a finding in itself**: it explains why effort is spread across six peripheral features and a lot of space-themed visual polish while the core loop still has data-loss and data-integrity holes.

**What it claims:** the README claims score history "so you can see how your opinion changes over time" (it isn't shown anywhere), says Search "find[s] albums and songs using MusicBrainz" (it doesn't; it filters your own library), says covers come from Cover Art Archive (they come from a fuzzy Spotify text search), and says playlists can be exported to Spotify (the route is commented out).

### Core journeys traced end to end
1. **Add album:** `AddAlbumPage.handleSearch` → `searchAlbums` (MusicBrainz `/release`, then one Spotify edge call for covers) → `handleSave` → `fetchAlbumTracksWithLyrics` (MusicBrainz lookup + **LRCLIB/Genius lyrics for every track, 4 at a time, blocking**) → `saveAlbumForCurrentUser` (upsert shared `albums`, upsert shared `album_tracks`, upsert `user_saved_albums`) → navigate to workspace.
2. **Review a track:** `AlbumReviewPage` loads workspace + friends + tags + lyric overrides in parallel → edits live only in `draftBySection` React state → Save / Ctrl+S → `upsertTrackReviewSectionForCurrentUser` (getUser → select → update/insert → optional score-history insert) → local saved-map update.
3. **Friend + recommend:** `FriendsPage` → `addFriendByCodeForCurrentUser` (lookup profile by code → insert `friendships` row, instant and mutual) → `AlbumReviewPage` "Recommend song" → insert `song_recommendations` → DB trigger inserts `notification_events` → receiver sees it in the bell (`AccountMenu`) and on `ToListenPage` → "Listened" deletes the recommendation → trigger tells the sender "X listened to…".
4. **Stats:** `MyStatsPage` → `buildStatsFromSavedAlbums` downloads every review section (including the full notes text) and every track row, then aggregates and tokenises words client-side.

---

## 2. Top 5 most serious problems (ranked by impact)

**1. Any signed-up stranger can read every user's private reviews. The friend-code "gate" isn't one.** [Verified] `profiles_select_authenticated` is `using (true)` (`20260218102000_add_friend_codes_and_friendships.sql:63`), so any authenticated user can run `select user_id, friend_code from profiles` and get the whole user table. `friendships_insert_member` only checks `auth.uid() = user_id or auth.uid() = friend_user_id` (`:81`). There's no consent and no pending/accept state, and the policy doesn't require knowing the other person's code. Sign-up is open and the anon key is public in the bundle, so one script can befriend every account. The friend-read policies (`20260218171000_allow_friend_stats_reads.sql`) then expose every library, every note and every score. Even without the exploit, adding someone's code gives you **instant, one-sided, mutual access** to their journal with no approval. For an app whose core value is personal, candid writing, this kills trust as soon as anyone notices. It's also the one problem here that can actually hurt someone.

**2. The shared catalogue can be vandalised by any user, and the app overwrites it routinely.** [Verified] `albums` and `album_tracks` are global tables shared by all users, and `20260501120000_allow_album_updates.sql` grants `update … using (true) with check (true)` to every authenticated user. Any user can rewrite any album's title, cover URL or tracks, or blank the lyrics, for everyone. The app itself does this as normal behaviour: re-adding an existing album re-scrapes and upserts all tracks (`reviewsData.ts:283-298`), and "Re-fetch lyrics" writes the new text into the shared row (`updateTrackLyrics`, `reviewsData.ts:502-513`; called from `AlbumReviewPage.tsx` `handleRefetchLyrics`). One user's bad Genius match replaces lyrics every other user was quoting from. The steelman is that the migration comment says the policy was needed for `ON CONFLICT DO UPDATE`. That's true, but the fix is a `security definer` RPC that inserts-if-missing, not opening UPDATE on the whole catalogue.

**3. The core writing loop can lose work, and "Save All" saves the wrong things.** [Verified] Drafts live only in component state (`draftBySection`, `AlbumReviewPage.tsx:113`). There's no autosave, no `beforeunload` guard, no router blocker and no local persistence (grep for `beforeunload|useBlocker|debounce` returns nothing). Closing the tab, tapping the nav bar, a mobile OS killing the tab, or a session expiry mid-write throws away everything since the last manual save. The per-track "dirty" dots are a nice touch but don't stop any of this. "Save All" (`:466-510`) skips the Conclusion entirely, writes a row for **every** track including untouched ones, fires `4×N` network calls with `Promise.all`, and aborts halfway if any one score is invalid (`parseScoreInput` throws inside the map), leaving a partial save. For a journaling app, losing a paragraph once is enough to make someone stop trusting it.

**4. Library-wide features silently break as the library grows, and they break exactly for the most engaged users.** [Verified code / Inferred limits] Stats (`statsData.ts:162-167`), Search (`searchData.ts:47-52`) and Artist stats pull **every** `review_sections` and `album_tracks` row for the user via `.in('user_saved_album_id', [all ids])`, with no pagination. Supabase's default `max_rows` is 1000, so ~80 albums × 12 tracks already exceeds it, and results are **silently truncated**: stats become wrong and Search misses tracks with no error shown. Long `.in()` lists of UUIDs go into the GET query string and will hit URL length limits in the low hundreds of albums. Search also downloads the **full lyrics of every saved track** to the browser to do substring matching. Separately, the Reviews grid stays hidden behind a spinner until **every** cover image has loaded (`ReviewsPage.tsx:192,217`, all `loading="eager"`). Your best users, the ones with 300 albums, get the slowest and least correct app.

**5. The product has no centre of gravity, and the effort shows it.** [Verified + Inferred] There are 17 routes. Two of them, `/explore` and `/my-stuff`, aren't linked from anywhere: `ExplorePage` duplicates the bell dropdown and `MyStuffPage` duplicates the home buttons. Playlists are ~1,400 lines of client code plus a 697-line Spotify export Edge Function, all disabled. Tags have a table, a data module and loading on every workspace open, but the UI was removed and is left behind `@ts-ignore`. Score history is written on every change and never read. Meanwhile, table stakes for a journaling product (password reset, export/backup, account deletion, autosave, sorting the library by score/date) don't exist. Roughly 25 of the last 40 commits are visual work ("Space themes", "Different star layouts", "Font changes", per-page starfield seeds in `App.tsx:20-37`). The logged-out home page shows the title "Music Organizer" next to five buttons that all redirect to a login page, with no explanation of what the app does (`HomePage.tsx:80-106`), and the browser tab says "Everything Music" (`index.html:7`). A new visitor can't tell what this is for, and the code doesn't show what it's meant to be best at.

---

## 3. Detailed findings by category

### 3.1 Features that shouldn't exist (or not in this form)

| Sev | Finding |
|---|---|
| High | **Playlists + Spotify export, disabled but shipped.** `PlaylistsPage.tsx` (684 lines), `playlistsData.ts` (628), `spotifyPlaylistExport.ts`, `LinearBackButton.tsx` (only used by Playlists), 4 migrations, an OAuth start/callback pair, and `spotify-export-playlist` (697 lines) that stores refresh tokens. The route is commented out (`App.tsx:118-125`). It's a liability with no user value right now: it carries schema, a token-storing table and attack surface, and every DB change has to keep it working. Either finish it or delete it and keep it on a branch. |
| High | **Lyrics scraping as a core dependency.** `genius-lyrics` fetches genius.com HTML with a spoofed Chrome User-Agent (`supabase/functions/genius-lyrics/index.ts:44-45,125-131`) and the client parses it. That's against Genius's API terms, it breaks whenever Genius changes markup or Cloudflare rules, and it **stores copyrighted lyrics in your database** (`album_tracks.lyrics`). The intent is right (quoting lyrics in notes is a genuinely good feature), but the delivery should be LRCLIB only (its permissive API is already the primary path) plus user-pasted overrides, not scraping. |
| Medium | **To-Listen as a free-text island.** `to_listen_songs` is just `song_name` + `artist_name` strings (`20260218190000_add_to_listen_songs.sql`). It isn't linked to MusicBrainz or the library, and the only action is "Listened", which **deletes** the row (`ToListenPage.tsx:141-152`). So the one feature that could feed the core loop ("I want to hear this → add and review it") is a dead end and keeps no record. It should be an "Add & review" funnel into `AddAlbumPage`, or removed. |
| Medium | **Home background customisation** (`CustomizePage`, `BackgroundContext`, 3 migrations, 3 separate profile queries on every login, a perpetual `requestAnimationFrame` drift loop in `HomePage.tsx:23-58`). It's decoration that costs battery on mobile and adds account settings before basics like a password change exist. |
| Medium | **Two orphan pages.** `/explore` (`ExplorePage.tsx`, duplicates `AccountMenu`'s notification list and `renderNotificationText` copy-for-copy) and `/my-stuff` (duplicates the HomePage buttons). Nothing links to either. Delete them. |
| Low | **Per-route starfield seeds** (`App.tsx:20-51`): a hand-maintained table that has to stay in sync with the routes, for a background nobody looks at. Cheap, but typical of where the time has gone. |
| Low | **Split notes "lyrically / sonically".** Not a bad idea, but it's forced on every track. The Conclusion only has one field (`upsertConclusionSectionForCurrentUser` drops `notesSonically`), stats merge the two anyway, and many people would write one paragraph. Make it optional rather than the default structure. |

### 3.2 Critical missing features
(Table in §4.) The ones that matter most: **password reset** (there's no "forgot password", and Change Password/Change Email are hard-`disabled` buttons in `AccountMenu.tsx:507-522`), **autosave / unsaved-changes guard**, **export / backup**, **account deletion**, **friend-request consent**, **library sort/filter by score/date/progress**, and **review progress on album cards**.

### 3.3 UX and flow problems

| Sev | Finding |
|---|---|
| High | **Logged-out landing is a dead end.** `/` is public but shows five buttons that all bounce to `/auth`, with no value proposition, no screenshots and no sign-up CTA (`HomePage.tsx`). The nav shows "Music Organizer" while the tab title is "Everything Music". |
| High | **Adding an album blocks on scraping lyrics for every track** behind a full-screen modal that says "This may take a while" (`AddAlbumPage.tsx:73-77,104-117`). A 20-track deluxe edition is 20+ sequential-ish network round trips through two providers before the user can type a word. Save the album first and fetch lyrics lazily or in the background. |
| High | **"Search" means two different things.** The nav "Search" is a 5-field filter over your own library (`SearchPage.tsx:77-86`, title "Search Songs"). Discovering new music is under Reviews → Add Album. The README describes the opposite. Users looking to add an album will go to Search and not find it. |
| High | **Album cards show nothing about the review.** The grid (`ReviewsPage.tsx:220-270`) shows cover, title and artist only. You can't see the score, how many tracks you've reviewed, or whether you finished. It's sorted only by title (`reviewsData.ts:148` discards the `created_at` order it just queried). For a review app, this is the main screen and it carries none of the review data. |
| Medium | **Sign-up copy is wrong when email confirmation is on.** If `signUp` returns no session, the UI says "Account created. Please sign in now." (`AuthPage.tsx:69`). That case almost always means "confirm your email", so the user tries to sign in and gets "Email not confirmed". A username collision fails inside the `handle_new_auth_user` trigger and surfaces as Supabase's generic "Database error saving new user" [Inferred]. |
| Medium | **ProtectedRoute loses your destination.** It redirects to `/auth` without `state.from` (`ProtectedRoute.tsx:19`), and AuthPage always goes to `/`. Deep links to a review (including friend-shared links) land on the home page after login. |
| Medium | **"Listened" on a recommendation is the only way to dismiss it**, and the DB trigger then tells the sender "X listened to…" (`20260218210000…sql` DELETE branch). Dismissing a recommendation you don't want sends the sender a false notification. |
| Medium | **Notifications have no read state.** `notification_events.read_at` exists but is never written or read (grep confirms). There's no badge or unread count, so the bell gives no signal and is reloaded on every open (`AccountMenu.tsx:161-197`). The "You have N songs in To-Listen" pseudo-notification is permanently pinned to the top. |
| Medium | **Destructive actions are confusingly paired.** "Reset album data" and "Remove this album" sit side by side in the card menu, both require typing the album title, and there's no undo for either. Reset also silently leaves score history orphaned in meaning (it cascades only because the section rows are deleted). |
| Low | **The review page locks body scroll** (`AlbumReviewPage.tsx:144-147`) and adds document-level swipe handlers that use magic pixel values (`40`, `310`, `350`, `640`). This breaks on tablets/foldables and fights the browser's edge-swipe-back gesture on iOS/Android. |
| Low | **Score input is free text** validated on save only. A typo is only reported when you press Save, and in "Save All" it cancels the batch. |

### 3.4 Architecture and code quality

| Sev | Finding |
|---|---|
| High | **No tests at all, and CI doesn't run lint.** `deploy.yml` runs `npm ci && npm run build` and publishes straight to production. `eslint .` currently fails with 22 errors. There are no tests for RLS (the place where the Critical bugs are), the save path, or stats aggregation. Every push to `main` deploys untested. |
| High | **Business logic lives in the browser.** The workspace is assembled with 4–5 sequential queries (`getAlbumWorkspaceByUserId`), "upsert" is find-then-insert in JS (`reviewsData.ts:321-399`), score history is a second client write that can fail independently, and stats/search are full table pulls aggregated in JS. These should be Postgres views/RPCs: one call, atomic, paginated, and testable. |
| High | **Copy-paste data layer.** `requireAuthenticatedUserId` + `throwIfError` are redefined in 8 files. `buildStatsFromSavedAlbums` and `buildArtistStatsFromSavedAlbums` are ~200 near-identical lines (`statsData.ts:142-372` vs `384-600`). `FriendAlbumReviewPage` re-implements the review workspace (`parseTrackNumberFromKey`, `formatDuration`, constants) instead of sharing a read-only mode. `renderNotificationText` exists twice. Bugs fixed in one copy will survive in the others. |
| Medium | **1,279-line god component.** `AlbumReviewPage.tsx` holds ~40 `useState` hooks, three near-identical "click outside to close" effects (`:250-303`), the recommendation modal, lyrics editing, tag code that's been removed from the UI, swipe gestures and keyboard shortcuts. Every keystroke re-renders the entire page, including the lyrics list. |
| Medium | **Auth state is per-component, not shared.** `useAuthSession` is called independently by `NavBar`, `AccountMenu`, `BackgroundProvider` and every `ProtectedRoute`, each creating its own subscription and `getSession` call. Each route change re-mounts `ProtectedRoute`, which briefly flashes "Checking session..." [Inferred from code]. Meanwhile every DB helper calls `supabase.auth.getUser()`, which is a **network round trip to the Auth server**, before every query. |
| Medium | **Styling is three systems at once**: Tailwind classes, a 2,426-line `index.css` of `vco-*` classes, and large inline `style={{…}}` objects with hard-coded hex colours (e.g. `AuthPage.tsx:80-88,123-127`). There's no single source of truth for design tokens, which makes theming or accessibility fixes slow. |
| Medium | **Release-level, not album-level, identity.** Albums are keyed on MusicBrainz *release* id (`albums_provider_id_unique`), and search dedupes by release-group but keeps whichever release happened to sort first (`musicMetadata.ts:264-275`). Two friends who add "the same album" may have different releases, so any future "compare with a friend" or aggregate feature can't join them. Key on release-group. |
| Low | **Dead/half-removed code kept compiling with `@ts-ignore`** (`AlbumReviewPage.tsx:614-660`), unused `_tagsByTrack` state, a `PlaylistsPage` import kept around in comments. |
| Low | **Committed local tooling state:** `.claude/settings.local.json` and `supabase/.temp/*` (including the pooler connection string with project ref) are tracked in git. No password is in there, but it's noise and leaks infrastructure identifiers. |

### 3.5 Reliability and edge cases

| Sev | Finding |
|---|---|
| Critical | **Silent truncation at the 1000-row cap** for stats/search/artist stats (see Top 5 #4). [Verified no pagination; Inferred default project limit.] |
| High | **Race conditions in "upsert".** `upsertTrackReviewSectionForCurrentUser` selects, then inserts or updates. Two tabs, or a double Ctrl+S, can both see "no row" and both insert. The partial unique index will reject one with a raw Postgres error shown to the user. Score history can record a change from a stale `existing.score`. Use a real `upsert` on the unique index, or an RPC. |
| High | **`resetAlbumDataForCurrentUser` ignores errors.** The `Promise.all` of three deletes discards all three `{ error }` results (`reviewsData.ts:539-543`). The UI reports success even if nothing was deleted. |
| High | **Lyrics re-fetch is non-atomic across shared and private data.** It writes the shared track row, then deletes the user's override in a second call (`handleRefetchLyrics`). If the second call fails, the user sees stale override text over new shared lyrics. Concurrent re-fetches by two users overwrite each other's `metadata.lyrics` status, because `mergeTrackLyricsStatus` is read-modify-write (`reviewsData.ts:492-499`). |
| Medium | **MusicBrainz is called straight from the browser** without the User-Agent MusicBrainz requires, and with no handling for its 1 req/s rate limit (`musicMetadata.ts:98-110`). A 503 shows "Request failed (503) for https://musicbrainz.org/…", a raw URL, as the error. |
| Medium | **Cover cache poisons on transient failure.** If the Spotify cover function errors, every requested album is cached as `null` for the session (`spotifyAlbumCovers.ts:48-55`), so a brief network blip means "No cover available" until reload. The saved `cover_url` is a Spotify CDN URL from a fuzzy text search, so it can be the **wrong album** and won't be revisited. |
| Medium | **Grid can get stuck hidden.** The grid's visibility depends on `loadedCovers.size` reaching the count of all albums with covers, but only rendered (filtered) albums ever fire `onLoad`. If you type in the library search before every cover has loaded, the grid stays at opacity 0 until you clear the search [Inferred from `ReviewsPage.tsx:192,217`]. |
| Medium | **Session expiry mid-edit.** Every write calls `auth.getUser()` first. If the refresh token has expired, the save throws "No authenticated user", and the drafts aren't persisted anywhere, so they're lost when the user goes to sign in again. |
| Low | **Multi-disc albums are renumbered 1…N** (`musicMetadata.ts:458-475`), losing disc boundaries. Bonus-disc tracks get mixed into stats. |

### 3.6 Security and privacy

| Sev | Finding |
|---|---|
| Critical | **Unconsented friendship insert + world-readable profiles ⇒ full read access to every user's reviews** (Top 5 #1). Fix: `profiles` select limited to self + friends, with a `security definer` RPC `lookup_friend_code(code)` that returns only a display name. Remove the direct INSERT policy on `friendships` and replace it with a request/accept flow (`friend_requests` table plus an RPC that creates the friendship only when the target accepts). |
| Critical | **Global UPDATE on `albums` / `album_tracks`** (Top 5 #2). Fix: drop both update policies and move catalogue writes into a `security definer` RPC that only inserts missing rows and never overwrites user-visible fields. |
| High | **Unauthenticated, unbounded Edge Functions.** `genius-lyrics`, `spotify-album-covers` and `spotify-artist-images` never call `requireSupabaseUser`, and `spotify-artist-images` explicitly sets `verify_jwt = false` (`config.toml`). The covers/images endpoints accept arrays of **any length** and fan out with `Promise.all` (`spotify-album-covers/index.ts:44-48`). Anyone with the public URL can burn your Spotify quota (getting the app rate-limited or banned for every user) and use `genius-lyrics` as a free scraping proxy that returns entire HTML pages. Add auth, cap array size (e.g. 25), and add per-user rate limiting. |
| High | **Lyrics/copyright exposure.** Scraped Genius lyrics are stored and served (see 3.1). For a hobby project the risk is a takedown. For anything public it's a real legal exposure. |
| Medium | **Over-exposed profile columns.** Because `profiles` is world-readable, every user's `friend_code`, `home_background_cover_url` and settings flags are readable by everyone. |
| Medium | **No input bounds on social text.** `song_recommendations.song_name/artist_name` and `to_listen_songs` have non-empty checks but no length limit, and there's no rate limit on recommendations. A friend (or anyone, given the Critical issue above) can spam notifications without limit. |
| Medium | **`user_lyrics_overrides` insert doesn't verify ownership of `user_saved_album_id`** (`20260319000000…sql`), unlike `song_tags`, which does. This is low impact today but inconsistent. |
| Low | **Destructive scripts in the repo** (`scripts/purge-database.mjs`, `.sql`, `supabase/scripts/clear_database.sql`) that take the service-role key. One mis-set env var points them at production. Move them out, or add a hard guard on the project ref. |
| Low | **No password policy beyond `minLength=8` in HTML**, no email verification messaging, and no MFA. That's acceptable for v1, but the password-reset gap isn't. |

### 3.7 Performance

| Sev | Finding |
|---|---|
| High | **Full-library downloads for Stats and Search**, including all notes and all lyrics, re-fetched on every visit with no caching (`statsData.ts`, `searchData.ts`). This is O(library) bandwidth and memory on mobile. Move aggregation into SQL views/RPCs, and make search a server-side `ilike`/full-text query over `tsvector` columns. |
| High | **Album add is O(tracks) lyric scrapes on the critical path** (see 3.3). |
| Medium | **Request fan-out per save.** One track save = `getUser` (Auth server) + select + update + optional history insert, so 3–4 round trips. "Save All" on a 15-track album ≈ 60 parallel requests. |
| Medium | **Reviews grid waits for all covers, all eager.** With 200 albums the page downloads 200 images before showing anything. Use `loading="lazy"`, render immediately with placeholders, and virtualise if the library is large. |
| Medium | **Single 676 KB JS bundle, no route splitting** (`dist/assets/index-*.js`). framer-motion is pulled in for card stagger animations. Lazy-load Stats/Friends/Search with `React.lazy`. |
| Medium | **Always-on animation.** HomePage runs a `requestAnimationFrame` loop forever with a blurred full-screen image on two layers (`filter: blur(8px)` + `will-change: transform`), plus a starfield and ethereal background behind every page. This drains battery on phones, and there's no `prefers-reduced-motion` check. |
| Low | **`AlbumReviewPage` re-renders everything per keystroke**, including the lyric line buttons. It's fine for a 3-minute song but noticeable on long lyrics on low-end phones. Split into memoised child components. |
| Low | **Workspace load always fetches the full friends overview** (which may also *write* a friend code via `ensureCurrentUserFriendCode`), just to populate a recommend dropdown that's rarely opened. Load it lazily when the modal opens. |

### 3.8 Product strategy

- **The one thing this app should be great at:** *writing and revisiting structured, per-track album reviews, with lyrics at your fingertips.* The review workspace (tracklist + split notes + score dial + click-to-quote lyrics) is the most original and best-built part of the product. **Keep it and invest there.** Nothing else in the app (stats, friends, to-listen, backgrounds, playlists) works unless people keep writing reviews.
- **The code doesn't reflect that priority.** The workspace still lacks autosave, its data is integrity-unsafe, and its home screen (the library grid) shows no review information. Meanwhile there are three background systems, two orphan pages, a disabled playlist product with its own OAuth flow, and a tagging system with no UI.
- **The social layer is not yet a reason to use the app**, and it's currently the biggest risk. Small-circle sharing is a reasonable bet, but it needs consent, a feed ("Sam finished *Blonde*, 8.4"), and side-by-side comparison to be worth anything. Today it's "browse a friend's grid", which they could screenshot instead.
- **Differentiation vs. RateYourMusic / Album of the Year / Musicboard:** none of them do deep per-track journaling with lyric quoting well. That's a real niche. Lean into it: track rankings within an album, "re-listen" entries with dated score changes (the score-history table already exists), and an export that turns a review into a shareable page or image. Don't try to be a catalogue or a social network.

---

## 4. Missing features

| Feature | Why it's essential | Severity | Effort |
|---|---|---|---|
| Friend-request consent (request → accept) | Current model grants access without consent, and RLS is exploitable (Top 5 #1). | Absolutely required | M |
| Autosave + unsaved-changes guard (`beforeunload` + router blocker + localStorage drafts) | Users lose writing today. This is the core loop. | Absolutely required | S–M |
| Password reset ("forgot password") | Without it, a forgotten password means a permanently locked-out account and lost journal. | Absolutely required | S |
| Change password / change email (buttons exist, disabled) | Basic account hygiene, and the disabled buttons look broken. | Absolutely required | S |
| Export (JSON/CSV/Markdown of all reviews) | Users won't put years of writing into a hobby app they can't get their data out of. Also a GDPR-style expectation. | Absolutely required | S |
| Account deletion | Privacy expectation; required in many jurisdictions for apps with accounts. | Absolutely required | S |
| Review progress + score on album cards; sort by score/date added/last edited/progress | The library is the home screen of a review app and shows no review data. | Absolutely required | S |
| Real landing page for logged-out visitors | Today a visitor can't tell what the app does. | Absolutely required | S |
| Server-side stats/search (SQL views/RPC, pagination) | Correctness beyond ~1000 rows; performance on mobile. | Absolutely required | M |
| Notification unread state + badge, mark-as-read, separate "dismiss" from "listened" | The bell gives no signal, and dismissing sends a false notification. | High | S |
| "Add & review" from To-Listen / recommendations | Connects the funnel to the core loop; today the list is a dead end. | High | S–M |
| Show score history ("first 6.0 → now 8.5") | Already collected; it's the README's headline claim; it's what makes this a journal. | High | S |
| Undo for remove/reset (soft delete with 30-day restore) | Typing the title to confirm guards against mistakes but doesn't let you recover. | High | M |
| Accessibility pass (form labels in the workspace, focus management in modals/menus, reduced motion, colour contrast on `#7c6fad` text) | Only 2 `<label>`s in the 1,279-line workspace; modals don't trap focus; ~50 aria attributes app-wide. | High | M |
| Graceful provider failures (MusicBrainz UA + retry/backoff; human error copy) | Raw URLs and status codes are shown to users today. | Medium | S |
| Offline/flaky-network handling (queue saves, retry, "saved ✓ / saving… / failed — retry" indicator) | Mobile reviewing while listening is the natural context. | Medium | M |
| Compare with a friend (side-by-side scores on shared albums) | The single social feature that makes friends worth adding. Requires release-group keying. | Nice to have | M |
| Track ranking within an album | Natural extension of per-track scoring; cheap differentiator. | Nice to have | S–M |
| Public read-only share link per review (opt-in) | Growth loop; lets people share without giving full library access. | Nice to have | M |
| Keyboard navigation between tracks (Ctrl+S exists; add ↑/↓, J/K) | Power users review whole albums in one sitting. | Nice to have | S |
| PWA install | Mobile use. | Nice to have | S |

---

## 5. Features to cut or rethink

1. **Cut Playlists + Spotify export now** (pages, data module, 4 migrations' worth of tables, OAuth functions, `spotify_connections` refresh-token storage). It's disabled, it's the largest chunk of server code, and it stores third-party credentials for a feature nobody can reach. Revive it from git history if it ever becomes the strategy.
2. **Cut `/explore` and `/my-stuff`.** Unlinked duplicates.
3. **Cut or finish tags.** There's a table, a data module and `listTagsForAlbum` on every workspace load, but no UI. If tags come back, they should feed Search and Stats. Otherwise drop the code paths and the load call.
4. **Rethink lyrics:** LRCLIB only, fetched lazily per track on first open, cached **per user** (or in an append-only, admin-moderated shared cache), with user paste/override as the fallback. Remove the Genius scraper.
5. **Rethink To-Listen** as a "queue" of MusicBrainz-linked albums with a one-tap "Start review", or remove it. A free-text list that deletes on completion isn't worth a nav slot.
6. **Demote the home background / Customize system.** Keep one tasteful static treatment, remove the rAF drift loop and the three settings columns, and spend that effort on the library grid.
7. **Reconsider the "lyrically/sonically" split as mandatory.** Offer a single notes field by default with an optional split. Today it adds friction to every track, and the conclusion and stats ignore it anyway.
8. **Rename "Search" to "Library search"**, or merge it into the Reviews page as filters, and make "Add album" the primary discovery entry point everywhere.

---

## 6. If I had 2 weeks

Ordered by leverage: trust first, then the core loop, then correctness at scale, then the funnel.

**Days 1–2 — Close the security holes (non-negotiable).**
- Replace `profiles_select_authenticated` with self + friends. Add an RPC `lookup_profile_by_friend_code(code)` returning only display name + user id.
- Drop `friendships_insert_member`. Add a `friend_requests` table + `send_friend_request` / `accept_friend_request` RPCs. Migrate existing friendships as accepted.
- Drop `albums_update_authenticated` / `album_tracks_update_authenticated`. Add an `ensure_album(...)` security-definer RPC that inserts-if-missing and never overwrites. Move lyrics re-fetch results into a per-user table (or `user_lyrics_overrides`) instead of the shared row.
- Add `requireSupabaseUser` + array-size caps to the three open Edge Functions; set `verify_jwt = true`.
- Write **RLS tests** (pgTAP or a Node script using two test users) for: can't read a non-friend's sections, can't befriend without accept, can't update albums. Run them in CI.

**Days 3–4 — Make the core loop impossible to lose work in.**
- Debounced autosave (e.g. 1.5 s idle) per section via a single `upsert_review_section` RPC (atomic upsert + score-history row in one transaction). Show a visible "Saving… / Saved / Retry" state.
- Mirror drafts to `localStorage` keyed by section; restore on load if newer than the server copy.
- `beforeunload` + React Router `useBlocker` when anything is dirty.
- Fix "Save All" to include the Conclusion, skip untouched sections, and validate before sending anything. Or delete it once autosave exists.

**Days 5–6 — Correct stats and search at any library size.**
- Postgres views/RPCs: `my_album_summaries` (score, tracks reviewed/total, last edited), `my_stats`, `search_my_tracks(query, filters, limit, offset)` with `tsvector` indexes on notes and lyrics.
- Delete the duplicated client aggregators (`statsData.ts` halves, `searchData.ts`).
- Library grid: lazy images, render immediately, show **score + progress ring** on each card, and add sort by score / date added / last edited.

**Day 7 — Account table stakes.**
- Forgot-password + reset page (`resetPasswordForEmail` + `updateUser`). Enable change password/email.
- Export all my data (JSON + Markdown) from Account Details.
- Delete account (Edge Function with service role, after re-auth).
- Fix sign-up messaging for email confirmation and username collisions (check availability before `signUp`).

**Days 8–9 — Cut scope.**
- Remove Playlists/Spotify export, `/explore`, `/my-stuff`, the tag code paths, the Genius function, and the rAF home background. Replace lyrics with lazy LRCLIB + paste.
- Make add-album instant: save the album and tracks, navigate, fetch lyrics per track on demand.
- Switch album identity to MusicBrainz release-group (migration with a mapping column) so friends' reviews line up.

**Day 10 — Funnel and first impression.**
- Logged-out landing page: one sentence of value prop, one screenshot of the workspace, a sign-up button.
- Preserve the intended destination through login (`state.from`).
- To-Listen items and recommendations get an "Add & review" button that pre-fills Add Album.
- Notification unread badge using `read_at`, mark-read on open, and a separate "Dismiss" that doesn't notify the sender.

**Remaining buffer (days 11–14) — Quality floor so it stays fixed.**
- CI: `lint` + `tsc` + RLS tests + a handful of unit tests (score parsing, draft dirty-checking, MusicBrainz mapping) must pass before deploy.
- Split `AlbumReviewPage` into `TrackList`, `NotesEditor`, `LyricsPanel` and `RecommendModal`, and reuse it read-only for `FriendAlbumReviewPage`.
- Consolidate auth into one `AuthProvider` context. Use `getSession()` (local) instead of `getUser()` (network) in the data layer, and let RLS do the enforcing.
- Route-level code splitting, `prefers-reduced-motion`, and a quick accessibility pass on the workspace (labels, modal focus trap, contrast).
- Show score history on the track view, the cheapest "wow" feature available, since the data already exists.

**What to keep as-is:** the review workspace concept and layout, click-to-quote lyrics, per-section dirty indicators, the typed `database.types.ts` + per-domain data modules (the structure is right even if the internals are duplicated), and keeping secrets server-side in Edge Functions (the pattern is right, they just need auth).
