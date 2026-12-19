# Platform2e development plan

Keep offline play available throughout the roadmap.

## Review baseline

- [x] Restore the character generator's missing SheetJS dependency. Verified that `xlsx@0.20.3` resolves locally, all 619 tests pass, and both `npm run typecheck` and `npm run build:site` succeed.
- [x] Reconcile the audit updates. [The lockfile](package-lock.json) already pins Vite 6.4.6 and ws 8.23.3, so the earlier mismatch is gone. Verified on Node 22.11.0 with a clean `npm ci` (Vite 6.4.6, ws 8.23.3, xlsx 0.20.3), `npm audit` (0 vulnerabilities), root typecheck, all 667 workspace tests and `npm run build:site`. On Windows Git Bash, `npm ci` fails in the install-script step unless `ComSpec` is set to `cmd.exe`.

The online findings come from code review and documented limitations. Reproduce them in a test session before changing the protocol. Live Supabase, the deployed site and the Chrome side panel still need end-to-end verification.

## Phase 1 — Protect saves and stabilise online play

### 1. Recover from invalid encounters and failed saves

- [x] Add a regression test using `{"phase":"bogus","combatants":[]}` and a valid encounter already in progress. Reject the import without changing the screen, saved encounter or published player view.
- [x] Share one versioned loader between [file import](apps/tracker/src/ui/setup.ts) and [startup](apps/tracker/src/state.ts). Migrate supported older saves, validate the phase, combatants, modifiers, round and loot before replacing state. Cover valid legacy files, malformed nested data and unsupported versions. See the [encounter loader](apps/tracker/src/encounter.ts).
- [x] Add a [startup recovery screen](apps/tracker/src/main.ts) for unreadable saves. Preserve the original data for download and offer a valid backup or an explicit reset. Verify recovery survives reload.
- [x] Simulate blocked storage and quota errors. Keep the encounter playable, show a persistent unsaved warning and offer JSON export from every phase. Clear the warning after a successful save.

[Regression tests](apps/tracker/src/encounter.test.ts) cover import rejection, migration, recovery across reloads and storage failures in all four phases. Pending lair rolls survive export, import and reload, and only the latest roll per type counts towards session totals. Tests also cover missing initiative totals and switching from manual XP to library monsters. All 274 tracker tests and 661 workspace tests passed. Root typecheck and site build passed. The player view was checked locally without a live session.

### 2. Let the DM recover an expired session

- [x] Simulate a saved session removed by [database cleanup](apps/tracker/supabase/maintenance/schedule_cleanup.sql). Check both publish and close failures in [session handling](apps/tracker/src/sync/session.ts).
- [x] Add **Forget session** to the [DM session bar](apps/tracker/src/ui/sessionBar.ts). Explain that this removes the local connection and cannot guarantee remote closure. Stop polling and pending publishes, clear the saved session and preserve the encounter.
- [x] Verify the DM can start a new session after forgetting the old one and after reloading. A temporary outage or oversized view must preserve the active session for recovery.

[Session bar tests](apps/tracker/src/ui/sessionBar.test.ts) and [publishing tests](apps/tracker/src/sync/publishing.test.ts) cover a session the server has lost (End fails and points to Forget session), declining the confirmation, an unchanged encounter, starting a new session straight away and after reload, and an outage or oversized view keeping the saved session. All 677 workspace tests, root typecheck and the site build passed. Not yet checked against live Supabase: the real error for a deleted session is assumed to be `invalid session or secret`, from the migrations.

### 3. Keep player actions tied to the correct turn

- [ ] Delay a declaration or Done request across a round, encounter, character or segment change. Send the expected identifiers with each request and check them server-side before recording the action. Reject stale requests with a clear retry message. Cover [declarations](apps/tracker/supabase/migrations/0008_declaration_modifiers.sql) and [Done](apps/tracker/supabase/migrations/0007_segment_done.sql) in new migrations.
- [ ] In the [shared player client](apps/tracker/src/player/main.ts), test responses arriving out of order. Ignore superseded reads and submissions for a previous character or round. Preserve the current total and any in-progress form edits.
- [ ] Give each initiative lock a distinct revision. Re-enter initiative and lock again in the same round. Verify old Done taps disappear on both screens and a repeated tap in the current revision remains harmless.
- [ ] Show connection status and let the DM release abandoned seats. Test closing a tab without leaving, reconnecting briefly and reclaiming a released character. Decide whether automatic expiry and DM approval of character claims are useful for trusted groups.

### 4. Verify the full multiplayer workflow

- [ ] Automate a DM and two players joining, claiming, declaring, locking initiative, completing segments, reconnecting and ending the session. Include manual dice rolls and an offline encounter.
- [ ] Run the player flow in both the browser and the [Chrome side panel](apps/extension/README.md). Confirm DM-only data stays private and remote updates preserve edits.
- [ ] Document a repeatable migration and deployment procedure following the [tracker guidance](apps/tracker/CLAUDE.md). Apply additive changes first, coordinate signature changes with client releases and run the matching smoke tests on a test project. Include an extension compatibility check. Written up in [supabase/README.md](apps/tracker/supabase/README.md) with a staging project; still to do: apply 0001-0009 to staging and get both smoke tests passing there, then the Supabase CLI.

## Phase 2 — Connect the tools

- [x] Define a versioned character format. Send a generated character to tracker setup and save reusable parties locally. Verify names, HP and modifiers survive a round trip.
- [x] Send a dungeon encounter into tracker setup. Preview the roster and let the DM choose how to handle an existing encounter.
- [x] Share treasure and 2e rules through packages when a second tool needs them. Carry XP and loot between encounters without double-counting a saved award.

All 667 workspace tests, root typecheck and the site build passed. In Chrome on the local production build, a generated fighter kept her name, HP and Dexterity adjustment through party save and reload. Cancelling a dungeon preview preserved initiative. Replacing the party kept the room monsters. [Tracker tests](apps/tracker/src/roster.test.ts) cover duplicate room awards and skipped loot. [Dungeon tests](apps/dungeon/src/tests/monsterLibrary.test.ts) cover every generated monster and treasure format.

## Phase 3 — Optional accounts and cloud saves

- [ ] Add one Supabase login across the apps. Preserve anonymous player joining and offline DM use.
- [ ] Save campaigns, characters, maps and encounter history across devices. Test migration from local saves, conflicting edits, offline recovery and export.
- [ ] Define campaign membership and player ownership. Verify access with separate DM, player and unrelated accounts. Update the privacy notice and tests as data collection changes.

## Phase 4 — Campaign features to evaluate

- [ ] Persistent character sheets, equipment, spellbooks, memorised spells and advancement.
- [ ] NPC records, monster reference, journals, session history, dungeon exploration and treasure distribution.

## Maintenance alongside feature work

- [ ] Extract character rules from the generator and separate player session handling from rendering as those areas change. Keep game logic independently testable.
- [ ] Document the extension in the root README and clarify that npm installs SheetJS from a pinned vendor tarball.
- [ ] Measure the production chunk over 500 kB. Check the initial page and first Excel export separately before deciding whether further splitting helps.

## Verification for each change

Add a regression test for each fix. Run the affected workspace tests, then `npm run typecheck`, `npm test` and `npm run build:site` at the repository root. For online changes, record which migration, browser and extension versions passed the multiplayer workflow. Mark items complete with the verification result.
