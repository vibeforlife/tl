# Consolidated backlog
**M5 targeted review.** Verify M5-01 concurrent alias handling and M5-02 delayed place writes on PR #10. M4 integrated in #9. Verify Discovery with three account scenarios and assess read volume on large libraries. Both-source records require the managed cross-link gate. Private Albums remain empty until the photo gate passes. Verify the Journal state and updatedAt index before release. Keep Memory photos and Journal covers disabled until access, replacement, continuity and recovery pass. Before durable offline storage, prove authenticated account switching, cache isolation and correct HTTP 206 handling. Keep sharing blocked on revocation, live membership and valid roles. Require deletion recovery, backup/restore and post-edit rollback before migration.

Verify M5 profile and place rules before any authorized environment rollout. Keep profile photos gated. Check Mapbox search, device permission denial and physical-device layouts in isolated acceptance. Include Journals with many shared Memory references in the read-volume assessment.
- The three-People cap is temporary. Evaluate more references with bounded Firestore authorization reads and emulator tests at maximum Journal and tag counts. Keep four custom Journals and eight tags.
- Separate Storage investigation using existing Firebase capabilities and synthetic emulator objects only. Compare authenticated getBytes/getBlob with direct unauthenticated URL replay, including previously issued tokens. Verify UID and cross-account denial, immutable replacement, interrupted object recovery, sign-out, account switching, HTTP caching and service worker caches. Require evidence that no persistent bearer token grants access. Keep Memory and cover uploads disabled. Exclude sharing, legacy migration and paid services.
New scope R1–R10 in PRODUCT_REQUIREMENTS; roadmap maps delivery. Existing items below retained pending source verification, not assumed incomplete or complete.
- TL-040 cross-Journey search/filter (superseded by R5); TL-041 Journey sort newest/oldest; TL-042 map return to world view (verify implementation).
- People directory/dashboard polish, inline creation, country recent five expandable, searchable People selector, mobile split/replacement, popup, spacing: historical UI plan; verify current implementation and regressions.
- Photobook polish: preserve A4 portrait vintage, two-column metadata/photo, oldest first, multiple entries per page, map texture, cover fallback, summary/comprehensive and no-photo layout; verify current implementation.
- Relive first-stop camera overshoot, duplicated world copies/final framing verify, mobile polish, music UI/licensing and MP4 export; see KNOWN_ISSUES and existing soundtrack sources.
- PWA/offline/cache, navigation persistence, sharing/collaboration, backup, accessibility, performance and visual polish: audit existing state.
- Deferred: saved searches, templates, external journal import, legacy contact, physical printing, optional AI Journey narration. PIN/biometrics/E2EE/granular sharing pending separate decision.
Historical completed items must be reconciled against code/tests and previous handoffs; no fabricated completion status.

## Source reconciliation at the M0 baseline

| Area | Code present | Still to verify or design |
| --- | --- | --- |
| Auth and Journeys | App and firebase/auth support email registration, login and logout. journeys.ts batches creation, lists by joinedAt descending, updates cover and deletes in chunks. JourneyDetail filters and sorts entries, with separate album order. | TL-041 Journey list ordering is distinct from Memory sort. Test destructive paths on fixtures only. |
| Discovery | Cards, album, JourneyMap, per-Journey filtering, country collections and user-keyed navigation/scroll state exist. CountryVisitsMap has an explicit world reset (TL-042). | Verify reset after resize and back navigation. R5 global search and Calendar remain future scope. |
| People and countries | CreateEntryForm creates profiles inline. Directory uses ownerId plus personId. TravelDashboard collapses countries and Journeys to five. countryVisitCalculations chooses valid Mapbox context before manual fallback. | Test aliases, keyboard/chips, dashboard popup, desktop split/mobile replacement and stale snapshots. Preserve manual assignments and provenance. Confirm conflicts before any precedence change. |
| PDF | generateJourneyPdf sorts by date/time ascending, uses A4 portrait and anchor then first available entry photo. Summary and comprehensive exist. | Inspect multi-entry pagination, texture, captions, photo failures and no-photo spacing on devices. PDF is not a restore format. |
| Relive | Owner configuration, automatic/curated selection, duration, chapter logic, camera diagnostics and six soundtrack definitions exist. | Verify camera, audio controls, rights and mobile playback. MP4 remains pending. |
| Sharing | sharing.ts creates invitation links. | Recipient redemption is absent from the checked rules. Review grants before adding flows. |

Prioritize remaining emulator coverage, orphan recovery, cache isolation and the release settings before feature work. See KNOWN_ISSUES for existing warnings.

## Focused follow-ups

- Before sharing, validate recipient revocation for SDK access and previously issued URLs, stale membership and invalid roles. Validate each People reference and preserve legacy arrays. Review compatibility with the owner before any rule change.
- Before deletion or migration changes, rehearse resumable cleanup, object recovery and restore verification. Keep an inventory of dangling invitations, membership, indexes and Relive IDs.
- Separate PWA correction only. Limit caching to versioned public shell assets, scope eviction to Travel Lore, skip Range and 206 responses, catch cache failures and verify authenticated offline account switching. Keep this separate from Relive camera work.
