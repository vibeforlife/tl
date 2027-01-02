# M5 People and Places

## PR #10 targeted re-review

M5-01 tests exercise normalized alias collisions with names and aliases on both create and edit, a conflict appearing between preflight and transaction, and retaining the edited profile's own alias. The emulator races two different names with the same normalized alias. Exactly one creation must succeed.

M5-02 uses a test-only queued map marker callback while a place deletion is pending. The authenticated desktop and mobile runs inject a failed delete, verify that retry is enabled, replay the marker during retry and confirm the successful delete refreshes the list and restores controls. No live map requests are needed.

Use the isolated PR workflow below. The M5 Vitest cases cover stable owner/profile keys, removed grants, duplicate links, combined pins, country attribution, coordinate validation and travel-only metrics. The emulator suite exercises concurrent profile creation, owner-only profile extensions and pins, bounded lists, malformed writes, other accounts and unauthenticated access.

Authenticated Chromium at 1440×940 and 390×844 links the same person to a Journey and two Journals. Check the popup, two unique Memories, private profile edits, desktop split/mobile replacement and original Memory navigation. The test substitutes a synthetic one-shot location, checks the unconfigured search state, saves and renames a pin, switches accounts and saves/removes a Memory location. See the people and places images in journal-screens. No real location, live Mapbox service or physical device is used.

# M4 Discovery

## Targeted corrections for PR #9

M4-01 uses Journey end date or Journal creation time for newest and oldest, and collection update time for recently edited. Date filters apply to associated Memories. A header match can satisfy the text search, but one Memory must satisfy all selected attributes. Empty collections remain discoverable by header. Journal lists read active headers and verified link pages in groups of up to four Journals. A Memory linked to multiple Journals can require repeated reads. Home previews retain their three-item limit.

Run npm test for same-name People with distinct owners, combined attributes on separate Memories, country provenance, sorting and late matches. The authenticated browser suite exercises both collection lists, reset and a second-page Journal containing a second-page Memory at both viewport sizes.

M4-02 starts membership listeners before reading entries and rechecks grants after all streams finish. The emulator removes a grant after reading 26 entries and verifies only the authorized peer survives. Unit tests cover permission denial on a page or final read and a revocation arriving while another grant is being checked. These checks do not change server rules or remove existing revocation gates.

Run the PR workflow on the candidate. Local application regression includes five Discovery tests for canonical versus full-path identity, combined filters, manual country precedence, optional fields, note exclusion and sort order. The authenticated SDK suite traverses over 25 bodies and Journal links and checks cancellation and cross-account denial. The authenticated browser script exercises all views at 1440×940 and 390×844, combined filters, global entity searches, a delayed response across logout and account switching, and a page-two match in both scoped and global search alongside an unpublished draft. See the workflow's journal-screens artifact. External access is blocked and no real Mapbox tiles are requested. Live map rendering requires separate authorized verification.

Server reads use 25-document snapshot cursors and up to four parallel Journey streams. Search is local substring matching after pagination completes. Read cost and memory scale with the authorized library. No persisted search cache or new index. Verify the existing M3 Journal index before rollout. Private photos and managed Journey/Journal links remain gated. Albums show existing travel photos only. Both requires actual dual membership. Unlinked personal bodies remain in the Journal source family.

# M3 Navigation and Home

Use the same isolated workflow as M2. The Home unit tests check UID-scoped section restoration, title-only search and canonical versus legacy identity. The SDK suite checks author ownership, active Journals, bounded previews and exclusion of note text. The authenticated browser suite covers Journal-only, mixed and travel-only Home, keyboard navigation, Journey creation and capture, search, reload and Back, sign-out, second-account privacy and travel counts. See journal-screens for desktop and mobile viewport captures.

Existing Journey view and scroll restoration remain UID scoped. Only the section name persists in session storage for the new lists. People returns to the originating view. No new browser URL routes. No live Mapbox, physical-device or production acceptance.

# M2 private capture

B1 recovery checks use 25 stale routes ahead of a recoverable record. One pass processes at most 25 records, with a per-session cursor for the next retry. Tests verify blocked acknowledgement, partial timeline availability, retained intent, cursor wraparound and one link per target after restoring revisions. Browser tests hold recovery open, reject it and retry while Personal Journal remains accessible.

PR #7 adds synthetic multi-Journal create, rename, archive, unlink, resumption, date ordering, maximum transaction, metadata, People, country attribution and denial cases. Browser checks use two viewport sizes and the existing isolated harness. Inspect the details and custom Journal images in journal-screens. Mapbox network access stays blocked. Synthetic location fixtures and existing regression tests cover provenance. Authenticated live Mapbox, physical devices, production indexes and full Journey browser acceptance are outside this run.

[Foundation checks](https://github.com/vibeforlife/tl/actions/runs/53031471158) passed before UI work. For the combined run use the PR workflow on Node 22 with Java 21, Chrome and npm ci. Set M2_SHOTS to an empty absolute directory and run `bash .github/scripts/test-rules.sh` from the root. Omitting M2_SHOTS runs the SDK suite alone. Use only demo-tl. The harness connects to loopback emulators and restricts browser requests to local ports.

- personal.mjs exercises direct SDK denials, concurrent retries, draft conflicts, changed dates, account boundaries and unlinking. Interruption is simulated by resuming a persisted draft and replaying a commit.
- personal-browser.mjs signs up synthetic accounts at 1440×940 and 390×844 in Chrome, checks defaults, reload/resume, cancel with a changed note, date edits, unlink and sign-out/account isolation. Review journal-screens on the PR run.
- The isolated Vite harness injects draft and save failures and pauses a write during rapid edits and Back. It verifies recovery, second-tab Resume/Discard, committed note preservation and fresh timelines after reopening. Direct SDK tests reject route author changes alone and alongside body changes, source changes and epoch changes.
- This covers online capture only. Physical devices, production index readiness, broad authenticated Journey regression and offline account switching remain separate checks. No durable persistence or production verification.

# M0 verification

Clean main 989b7dc51a8229acb7237abb6bf3d3c83e0eff8c on Linux x64, Node 22.24.0 and npm 10.9.4. Lockfile resolutions include React 19.2.8, TypeScript 5.8.3, Firebase 12.18.0, Mapbox GL 3.30.0, jsPDF 4.2.1, Vite 7.3.6 (supports Node >=22.12), Vitest 3.2.7 and ESLint 9.39.5.

From repository root in a clean Bash shell without production env files, use these nonfunctional placeholders. They satisfy configuration imports. They do not redirect SDK calls to emulators.

```bash
export VITE_FIREBASE_API_KEY=synthetic-only VITE_FIREBASE_AUTH_DOMAIN=demo-tl.invalid VITE_FIREBASE_PROJECT_ID=demo-tl VITE_FIREBASE_STORAGE_BUCKET=demo-tl.invalid VITE_FIREBASE_MESSAGING_SENDER_ID=100000000000 VITE_FIREBASE_APP_ID=1:100000000000:web:0000000000000000000000 VITE_MAPBOX_ACCESS_TOKEN=pk.synthetic
npm ci
npm test
npm run lint
npm run build
```

| Command | Result |
| --- | --- |
| npm ci | Exit 0, 325 packages added. ESLint deprecation warning. |
| npm test | Exit 0, 235 passed across 36 files, zero failed or skipped. |
| npm run lint | Exit 0, zero errors, one react-hooks/exhaustive-deps warning for snapshot.scene.id in ReliveMapRenderer.tsx:559. |
| npm run build | Exit 0, tsc -b and Vite transformed 370 modules. Over 500 kB minified warning for Mapbox GL (1,860.49 kB) and index (2,197.79 kB). |

Without exports, npm test failed during entries, journeys and storage suite collection (missing VITE_FIREBASE_API_KEY, 212 tests ran and passed). Rerunning with release test step placeholders passed all 235. Vite compilation alone cannot check runtime configuration. PR checks also inspect the emitted synthetic domain, asset prefix and manifest. Local YAML assertions checked event, ref guard, permissions, environment and job dependencies without dispatching. See the follow-up for hosted evidence.

Vitest runs in Node. tests/ and colocated Relive tests exercise validation, mocked mutations, source/layout contracts, People, navigation, geography, dashboards, storage, routes, camera math, playback and soundtracks. They do not establish deployed access or visual behavior. npm run dev served /tl/ and transformed main.tsx. Chromium with external traffic blocked against npm run preview showed Welcome back, switched to Begin your story and reported a ready /tl/ service worker. No form submitted.

## Corrected candidate

Run the commands above on the candidate. With those synthetic exports, run `node .github/scripts/test-release.mjs`. Missing and blank values, demo settings, absent or mismatched target pins, staging names and mismatched auth domain or sender must fail validation. A populated fixture passes. No production inputs or dispatch are used. Both workflows pin direct actions by SHA. The release runs the rules job before build on the dispatched revision. The required PR check alone would not enforce this.

Run `bash .github/scripts/test-rules.sh` from the root with Node 22.24.0, Java 21 and access to official downloads. The temporary project uses npm ci from .github/emulators/package-lock.json, Firebase CLI 14.27.0, Firebase 12.18.0 and rules-unit-testing 5.0.2. It copies unchanged entries.ts and journeys.ts and substitutes only their database binding. The demo-tl suite refuses endpoints outside the fixed loopback configuration (8180 and 9199). Administrative contexts seed, inspect and recover fixtures. Client operations use synthetic identities. The Cloud proxy blocked local JAR downloads, so use the hosted **Firebase rules** result. Both completion markers and zero exit are mandatory.

[Corrected emulator run](https://github.com/vibeforlife/tl/actions/runs/51900251567) exercised the following cases. Use the PR's latest check links for final SHA evidence.

| Area | Result |
| --- | --- |
| Entries and People | updateEntry preserved legacy people and stable refs. Editor edit passed. Viewer mutation, changed author, inferred country source, spoofed manual attribution and 101 refs denied. |
| Authorization | Non-owner profile and Relive reads, editor Relive update, viewer and outsider deletes, invitation read, role escalation and forged index creation denied. Editing an existing outsider index did not grant access. |
| Storage | Viewer metadata allowed before revocation. Wrong MIME, 20 MiB plus one byte, cross-UID upload and delete denied. Removed viewer lost direct reads and list access. |
| Copied URL | Anonymous HTTP 200 with identical bytes before and after revocation. After object deletion, HTTP 403 and authorized SDK object-not-found. Initial run 51900136778 expected anonymous 404 incorrectly. Emulator authorization runs before existence checks. This was a test assumption, not an application regression. |
| Characterization warnings | Invalid roles retained reads, malformed People elements persisted, stale membership granted reads without a parent, and deletion left related records and bytes. See SECURITY_AND_PRIVACY for recovery evidence. These expectations deliberately fail if baseline behavior changes. Review fixes explicitly. |

## Remaining acceptance

On isolated staging run desktop and mobile sign-in/out, Journey and entry CRUD, cover/photo replacement, tests/PEOPLE-MANUAL-ACCEPTANCE.md, country precedence, map reset, filters, reload, PDF modes, Relive automatic/curated playback, audio seeking, offline and account switching. Record SHA, browser, viewport, fixtures and results. No authenticated or production acceptance claimed.

Local Chromium at 390×844 and 1440×900 showed both signed-out forms without horizontal overflow. The warmed shell returned to login on offline reload at both sizes. This does not exercise authenticated caches or physical devices.

## M1 discovery exercise

An in-memory synthetic check passed with two Journey entries sharing local ID 7, two Journals referencing one of them and a Journal-only item. The author saw two distinct Memories and one travel item. Removing a Journal preserved the Memory. Revoking the viewer grant removed access despite a remaining link. The sample shared result omitted Private Notes. An interrupted copy retried twice preserved both identities, legacy People, references, manual country and photo path. A mismatched photo path triggered a pre-switch abort with source intact.

These are design assertions only. They do not establish SDK authorization, object recovery, offline safety or rollback after new edits. Before sharing require revocation evidence for copied URLs and stale grants. Before production migration require restore and rollback rehearsal including orphaned files, memberships, indexes, invitations, Relive records and intervening edits.

M1 retention case (synthetic exercise passed, application test pending). With 20 owner-authored Journey Memories including eight linked to Journals, default deletion preserves all 20. Explicit confirmed deletion of the 12 Journey-only Memories preserves eight. Repeat with a collaborator and a late Journal link to verify neither becomes eligible for deletion.

## Detailed design acceptance

Standalone synthetic assertions covered 64 combinations of selection, confirmation, authorship, Journal association, changed eligibility and certainty. An interrupted replay retained an edit, replacement object reference, revoked grant and tombstone. It rejected sequence gaps, stale epochs, stale revisions and changed retries. This models decisions in memory only. PR CI exercises the existing Journey implementation and rules. It does not verify the proposed schema.

| Enablement gate | Required evidence before enabling |
| --- | --- |
| Private capture | Race two default Journal initializations and retry a double save. Require one body and one link. Deny foreign document, query, draft, photo and note access. Test empty, text-only, note-only and photo-only validation as fields become available. |
| Personal privacy | Remove last link, delete a custom Journal, paginate equal dates, retry stale links and verify All Memories deduplication. Verify zero note signals in shared reads, search, caches and PDFs. Round-trip own backup with original bytes and separate personal PDF consent. |
| Offline persistence | Interrupt sync, switch accounts offline, reconnect with old tokens and reject stale drafts. Verify cache isolation, Range handling and no prior-account content. |
| Journey compatibility | Reuse an entry ID in two Journeys, preserve creator, legacy People, refs, manual and Mapbox metadata, dates, photos, grants, navigation, PDF and curated Relive order. Exercise denied alias lookups, invalid roles, missing parents and old-client writes on both stores. |
| Detachment and sharing | Recheck late links, changing grants and collaborators at confirmation. No hidden counts or private metadata. Verify author's retained bytes, prior collaborator denial and copied-URL replay denial before sharing. |
| Migration | Interrupt each checkpoint, replay twice and roll back after edits, deletes and media replacements. Verify original bytes, permissions, references, no orphans and no lost acknowledged writes. Fail closed on missing event, collision, unexpected alias reuse or ambiguous authorship. |
