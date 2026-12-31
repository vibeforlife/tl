# Architecture — baseline and target
Baseline inspected at 989b7dc51a8229acb7237abb6bf3d3c83e0eff8c. React 19, TypeScript 5.8, Vite 7, Firebase SDK 12, Mapbox GL 3, jsPDF 4, Vitest 3. GitHub Pages /tl/; Firebase Auth/Firestore/Storage; PWA. Existing root handoff/UI plan contain historical design and implementation context; README V1 storage claim corrected in M0. Inspect actual source before changing.
Current Firestore journey membership boundary: journeys/{journeyId}/members/{uid}, entries under journeys, user People under users/{uid}/people. Storage paths Journey anchor and entry photos; membership checks. Target canonical Memory with stable identity, optional Journey and many Journal references; author-owned private records; separate authorization from membership. No schema choice yet. Evaluate compatibility adapter versus migration, queries/indexes, photo access, collaborator semantics, offline caching, deletion and export. No duplicate canonical records. Preserve legacy data and routes. Mapbox only.

## Read and write boundaries

In src/services/firebase, journeys.ts writes Journey, creator membership and user index atomically. The index drives discovery. entries.ts reads each Journey's entries ordered by date descending. validateEntryInput requires title, date and story, so photo-only and private-note-only capture need a future validation decision. The mapper reads peopleRefs and defaults to an empty list. It does not reconstruct legacy people[]. Preserve raw fields independently of typed reads. people.ts scans accessible Journeys and uses transactions for reference changes. A lost grant or partial failure can leave stale display names. Never join by name.

## M1 options for review

- Adapter first. Use the full legacy path as a stable key for old records, route edits to that single source and resolve collection links through an adapter. New standalone items would need an author-controlled source. This limits rewrite risk but increases fan-out. A private Memory cannot be placed inside today's member-readable entries. Resolve moves, Journey deletion and offline ID mapping before enabling links.
- Migrate once. Map each source path to a stable canonical ID, separate author data, grants and collection links, and retain old route resolution. This simplifies deduplication but requires grant parity, photo authorization, client version gating and a controlled write cutover. Rehearse with a frozen synthetic snapshot, resumable checkpoints and one writer per ID. Compare per-author and per-role access before switching reads. Roll back via the mapping and verified snapshot, reconciling intervening edits first.

For either option retain author, original dates/time, costs, rating, tags, raw People and refs, Mapbox/manual metadata, geography versions, cover/photo paths, captions and curated Relive ordering. Keep Journal links private. Count once by ID and restrict travel metrics to eligible Journeys. Decide orphan recovery, editor rights, revocation and conflict handling before selecting a schema.

Firestore rules are not filters. Existing per-Journey reads cannot simply become a collection-group scan. Prototype authorized per-user projections versus bounded per-grant queries. Page with date and stable ID cursors, measure fan-out, and test composite indexes for equality filters plus date. Firestore limits disjunctions to 30 in DNF and allows one array-contains per disjunction. Multi-person plus tag filtering may require different projections. Check rule document access budgets (10 per single operation, 20 per batch with per-operation limits). No index manifest in firebase.json. Validate real index requirements on staging because emulator success alone cannot prove them.

## Unified Memory discovery

**Recommendation for independent review — phased coexistence.** Start with a read-only adapter. A bare entry ID can collide across Journeys. Assign one opaque, immutable identity per original full path and retain that path as an alias even after a move. Never reassign a retired alias. Fail closed on ambiguity. Preserve legacy deep links, photo paths and curated Relive IDs. Adapter-only leaves permanent cross-source reads. Migrating everything first concentrates recovery risk. Phasing adds temporary routing complexity and requires an enforceable single writer.

One Memory may belong to at most one Journey and any number of Journals. Resolve access before combining results, deduplicate by identity and count only Journey items in travel metrics. Journal links stay private and confer no grants. Keep existing Journey roles intact. Do not put private content in a member-readable entry. Authorize Private Notes separately for each author and entity, excluding even existence indicators from shared search, exports and caches.

Follow the approved collection deletion policy in PRODUCT_DECISIONS.md. Recheck authorship and links at confirmation. Preserve uncertain cases and never expose private Journal links or other authors’ notes in the confirmation. Retained photos must remain accessible to their authors after Journey membership ends.

### Proposed sequence

1. Inventory synthetic legacy paths and collisions. Build a read-only identity map and compare old and proposed views for counts, dates, country provenance, People, photo paths, grants and curated Relive order. Do not infer authorship from current ownership.
2. In isolation, let legacy services remain the single writer for existing items. Route new standalone items to an author-controlled source only after policy approval. Resolve both through one identity map. A Journal link confers no access. Reject unresolved or ambiguous links and cross-account requests.
3. Rehearse per-Journey cutover. Freeze writes for one cohort, checkpoint links and object metadata, reconcile edits, then switch its writer once. Fence stale offline clients. Restore the checkpoint and replay verified later edits if reconciliation fails. Retire legacy reads only after route, permission, restore and rollback parity.

Compared with adapter-only operation, this can eventually remove fan-out. Compared with a single migration, it limits each cutover but prolongs mixed-version testing and requires reliable routing. No option or schema has been selected.

Owner decisions before design approval include who issues stable IDs and resolves collisions, grant/revocation semantics, and retention after account loss. Author-only Private Notes are fixed. Decide their recovery, deletion, encrypted backup handling and explicit personal export consent without exposing them to collaborators. Set restore objectives, migration cohorts, rollback window, audit criteria and authority to cut over separately.
