# Roadmap

M0 closed. M1 discovery accepted. Review [the M1 contract](DATA_MODEL.md) before implementation. No blocking product decision remains for the private slice. No production work is authorized.

## Shortest path to Personal Journals and Quick Memory

1. **Private foundation.** After design approval, write emulator deny tests first. Add UID-scoped Personal Journal initialization, body, personal route, links, operation receipts and isolated notes. Prove clean startup for existing users and denial of cross-account access. Keep Journey entry services unchanged.
2. **First usable capture.** Ship together in development: Personal Journal timeline, All Memories access to personal items and a mobile-friendly Quick Memory form. Default to today and Personal Journal. Allow title or story, later photo alone or note alone, and never require travel fields. Keep note-only items private. Save a resumable UID-scoped draft and support edit, unlink, retry and offline conflict recovery. Require one item after double submit. Travel-created items remain Journey-only unless explicitly linked.
3. **Complete M2.** Add custom Journals, multiple links, optional mood, flags, tags, People, location and one private photo when its access tests pass. Preserve expanded capture and travel-only flows. Require authenticated account isolation before enabling durable offline persistence. Do not block online text capture on shared media or migration.
4. **Bridge independently.** Add read-only legacy resolution and bounded combined queries. Enable cross-linking or new Journey deletion only after trusted enforcement, author media continuity and recovery tests. Require revoked URL denial, valid roles and live membership before sharing. Require verified restore, interrupted deletion and post-edit rollback before any production migration. Both production and sharing need separate approval.

## Later milestones

M3 Navigation/home: R3 desktop/mobile and travel-only acceptance. M4 Discovery: R5 all views, scoped filters and dedup. M5 People/Places: R6, provenance and travel stats tests. M6 Engagement: R7, notification feasibility, dashboard and Postcards. M7 Books/ownership: R8 universal PDF, year review, backup/restore round trip. M8 Sharing/collaboration: R9 after policy approval, cross-user negative tests and revocation. M9 Travel enhancements: Relive bugs, music and MP4 feasibility; preserve existing features. M10 release readiness: full regression, security, migration/rollback, mobile, accessibility/performance, explicit release approval. Security and tests throughout. Each milestone requires reviewed PR and applicable docs updates; status tracked separately. No fixed dates or cost commitments.
