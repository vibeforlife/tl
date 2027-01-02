# Security and privacy

## M2.3 private capture

Only the author can read details, draft, note, membership, route and personal body. No search, export or Journey integration was added. An emulator-only privileged fixture at the proposed private Storage path reproduced anonymous token replay while ordinary SDK access was denied. Do not enable uploads, replacement or covers until token-free delivery, immutable generations, independent author access and interrupted replacement/restore pass. No Storage rules changed.

Private Notes on Memory/Journey/Journal are never shared. Store separately from readable shared documents; Firestore rules cannot redact fields on read. Enforce author-only access at data layer, including direct SDK requests; exclude from shared payloads, exports, search, caches, Relive, metadata and counts. Owner-only private backup; opt-in personal PDF. Existing Journey member roles owner/editor/viewer and Storage membership rules are baseline, not proof deployed rules match. Audit direct reads/writes, cross-account access, photo download URLs, revocation, membership changes, orphan cleanup, offline cache/logout, PWA and draft storage. No real personal data in GitHub/Codex. Synthetic fixtures only. Do not broaden rules for convenience. New private default and sharing details require confirmation before implementation; preserve existing permissions. E2EE/PIN/biometrics not assumed. Test unauthorized reads and writes for every entity and export path. Staging isolated from production.

## Repository rule review

| Boundary | What the checked files permit | Risk and test |
| --- | --- | --- |
| Journey | Member document existence grants reads including roster and entries. Owner/editor can edit any entry. Creator deletes Journey and members. Owner can change role without a role enum check. Only creator can bootstrap self as owner. | A role change alone need not revoke reads. Deny outsiders even with a forged user index. Test invalid roles, demotion and stale members. |
| Shared fields | peopleRefs list length capped at 100 without validating elements. Entry update keeps createdBy but lacks a full field allowlist or create-equivalent photo checks. User People docs are UID-bound. | A displayName snapshot travels with the shared entry. Test forged references, extra fields, spoofed paths and assignedBy. Never place private data in this document. |
| Presentation and invites | Journey owners can read Relive configs. Writes also check ownerId. Invitation creation is owner-only with editor/viewer roles. Client read/update/delete denied. | Check owner transfer, unredeemable links, stale invitations and unauthorized configuration changes. |
| Storage | Members read anchor and entry objects. Editors/owners can replace anchors. Entry writes and deletes require the caller's UID segment. Upload checks MIME allowlist and at most 20 MiB. | No corresponding entry existence check. Another editor can delete an entry yet lack file cleanup rights. Test oversized files, false MIME, cross-user paths and stale membership. |

storage.ts stores getDownloadURL results alongside paths. Treat token URLs as bearer access that can outlive sign-out or membership removal. Test copied URLs after revocation on disposable fixtures. Plan rotation or authenticated delivery and audit PDF, logs, browser caches and shared links. Existing downloads cannot be recalled.

firestore.ts uses getFirestore without explicit persistent Firestore caching. Firebase Auth state may persist. navigationState.ts keys localStorage by UID and scroll by Journey. public/sw.js caches same-origin GETs across sessions, skips foreign origins, and activation deletes all other origin caches. Audit navigation queries including invitation tokens, origin sharing and stale assets. Exercise offline reload after logout and account switch. Require user separation and purge for future drafts, search and private records. Keep Private Notes in separate author-only records for each entity, including direct list/query denial to collaborators. No private markers in shared projections.

## Recovery gate

deleteJourney removes user indexes, entries, members and parent in separate steps. It does not enumerate relives, invitations or Storage objects. Parent deletion alone does not cascade. Test interruption after each step, retained membership and path reuse. Before any migration require owner-approved backups of documents, grants, rules, indexes and original object bytes/metadata. Restore to isolation, compare counts, checksums, IDs, cross-links and role access, test retry twice and document rollback ownership and retention. Never infer a backup from an exported book.

## Separate PWA security regression

In a dedicated change, restrict cache admission to explicit public shell URLs under /tl/. Exclude token-bearing queries, dynamic responses and account content. Only remove caches owned by this app. Bypass cache lookup and write on Range requests, admit only full 200 responses, handle failed writes without breaking playback and rotate the shell cache version. Test that an unrelated same-origin cache survives upgrade and a partial audio response never replaces a full asset.

On disposable staging, sign in as A, view a photo and invitation, disconnect, sign out, reconnect as B, then reload offline and inspect history, back navigation, Cache Storage, IndexedDB and localStorage. Repeat after worker upgrade and membership revocation. Require zero prior-account content, URLs or search results. If offline sign-out cannot complete, fail closed until identity is confirmed. The signed-out shell check does not cover this scenario.

## Journal sharing gate

The isolated Storage test copies a viewer download URL without logging it. It fetches the same three synthetic bytes over loopback without authentication before and after removal of that member, while a fresh viewer SDK metadata read fails after removal. This is evidence of bearer access in the emulator only. No production data, deployed rules, CDN caches or real token lifecycle were tested.

Block Journal photo sharing until an isolated staging test demonstrates revocable delivery. Prefer authenticated reads against current grants or short-lived, scoped URLs with documented expiry. Inventory old bearer URLs and references, rehearse rotation without breaking existing Journey photos, and obtain approval before any changes. Verify direct URL replay, metadata, thumbnails, exports, offline and cached clients after revocation. Treat copies already saved by recipients as unrecoverable. Keep Private Notes and their existence out of shared documents and derived artifacts.

## Synthetic interruption and recovery evidence

- After dropping the owner's discovery index, the parent, entry and membership were still readable. Replaying the same synthetic index snapshot twice restored discovery metadata. This simulates a failed first stage, not a process crash or complete restore.
- Running the unchanged deleteJourney against the recovered fixture removed the parent, indexed owner row, entry and current members. The object, Relive configuration, invitation and an outsider index absent from the member list survived. The editor lost SDK object access. A deliberately reintroduced stale member and entry under the missing parent allowed both entry reads and file metadata reads. Normal completion did not strand that membership.
- Emulator-only cleanup removed remaining fixture documents and the file. For real recovery first suspend conflicting writes, inventory parent and descendants, user indexes, invitations, grants and objects against an approved checkpoint, then choose restoration or cleanup with owner approval. Reconcile access before exposing restored links. Verify bytes and counts, rerun safely and audit denials. Do not restore grants from an untrusted index. No production recovery tool or complete backup rehearsal is claimed.

Invalid-role membership still permits entry reads and malformed People list elements are accepted. These are existing rule gaps. An outsider could change their seeded index role but gained no Journey access. Resolve membership validation, parent existence and reference integrity before expanding permissions. Preserve the current Journey rules pending separate review.

## M5 private profile and place data

The proposed Firestore rules allow optional relationship and birthday fields on the owner's People documents. Only ID and display snapshots participate in shared references. Personal stories use the note-free Discovery reader. The client serializes competing profile names using a merged peopleUpdatedAt timestamp on the private user document and checks existing names and aliases on retry. This protects cooperating clients, not direct writes from obsolete clients. Deletion is blocked in the directory while personal links are present or uncertain. Existing Journey cleanup and recovery constraints remain.

Only the authenticated owner may manage users/{uid}/places/{id}. Lists are limited to 25 per cursor page. Each saved pin contains a name, latitude, longitude and server update time. Saving a pin explicitly copies coordinates independently of the source. Removing a pin does not alter Memories. Selecting current location requests a single position and requires a separate save. No watch or background collection. Mapbox search requires the existing token. There is no new index, Storage change or deployed rule change. The new rules need separate approval before use outside emulators. Private media, migration, sharing and recovery gates remain unchanged.
