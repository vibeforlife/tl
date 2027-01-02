# Changelog
## Unreleased
- Check proposed aliases against other names and aliases on create and edit. Keep My Places responsive through delayed writes, retries and refreshes.
- Integrated M4 in #9. M5 adds combined People, relationship categories, birthdays and private named places in All Memories Map. Location requests are one-shot. Private media stays disabled.
- PR #9 corrections add collection filtering and sorting over associated Memories and recheck Journey grants after pagination.
- Integrate M3 via #8. Add M4 Discovery with Calendar, Timeline, Album, Map, global and scoped search, multi-select filters and sorting. Private uploads remain disabled.
- Integrate M2.3 via #7. Add five top-level destinations, persistent Quick Memory, personal Home previews and a combined Memory list in #8. Travel metrics continue to use Journey entries only.
- Integrate M2.1/M2.2 via #6. Add private Journal creation, settings and archive, multiple memberships, mood, flags, tags, People and place capture via #7. Photo access gate remains closed.
- Integrate M1 via #5. Add private Quick Memory, Journal and personal All Memories, online drafts, isolated notes, transactional saves and emulator/browser checks in #6.
- Accept phased coexistence for M1 and propose the Memory contract, deletion safeguards, rollback sequence and private capture plan. Documentation only.
- Record approved Journey deletion, Journal linking, ownership and sharing decisions for M1 discovery.
- Close M0 via #4 and begin M1 architecture discovery. Authenticated acceptance remains open.
- Document approved expansion to equal Journeys and Journals, GitHub-first development, roadmap and security requirements.
- Add synthetic PR checks and require a manual main-only Pages release with separate job permissions. No application, dependency, data or rules changes.
- Record baseline results, security gaps, recovery gates and isolated staging instructions.
- Add a release configuration guard and a separate PR job for synthetic Firestore and Storage permission checks.
- Pin direct workflow actions by commit and lock the isolated emulator toolchain. Run rules checks on the dispatched revision before the Pages build and require independent production project and bucket pins.
- Expand synthetic access and recovery checks, document the copied-URL risk, and add a phased Memory design option and separate PWA work.
