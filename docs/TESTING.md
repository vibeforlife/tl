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

## Remaining acceptance

1. For local reproduction, Cloud denied official Firestore 1.19.8 and Storage rules runtime 1.1.3 downloads (403 from storage.googleapis.com). Allow the official downloads and verify with Firebase CLI. Use Java 21 and a demo project, with a disposable config pointing to the checked rules and non-reserved loopback ports. Use rules-unit-testing with explicit emulator hosts and fail closed if absent. No client emulator wiring exists. Never point tests at production.
2. Seed synthetic owner, editor, viewer, outsider and anonymous contexts. Assert direct document, list, write, delete and file outcomes from SECURITY_AND_PRIVACY, then remove membership and repeat. Verify People isolation, role changes, Relive owner checks, legacy refs, invalid country metadata, interrupted deletion and recovery. Record known gaps separately from expected denials.
3. On isolated staging run desktop and mobile sign-in/out, Journey and entry CRUD, cover/photo replacement, tests/PEOPLE-MANUAL-ACCEPTANCE.md, country precedence, map reset, filters, reload, PDF modes, Relive automatic/curated playback, audio seeking, offline and account switching. Record SHA, browser, viewport, fixtures and results. No authenticated or production acceptance claimed.

## PR follow-up

The release step runs .github/scripts/check-release.mjs before Vite. The PR job tests all seven missing and blank settings, a populated fixture and the synthetic environment. This checks presence and common placeholders only. It cannot verify a real project, token restrictions or service access.

Run `bash .github/scripts/test-rules.sh` from the root with Node 22.24.0, Java 21 and npm registry and official emulator download access. The separate Firebase rules job uses the same command. It installs test tooling in a temporary directory, copies the checked rules and runs a demo-tl project on loopback ports 8180 and 9199. The suite refuses unexpected endpoints. It seeds synthetic fixtures with rules disabled, then uses client contexts for all assertions. Require both successful completion messages and a green job. Storage tests check SDK metadata and writes, not copied token URLs. No production services or application SDK wiring are needed.

[Hosted run 51897338599](https://github.com/vibeforlife/tl/actions/runs/51897338599) at f184869 passed both jobs including Firebase emulators. The checks cover entry editing, preserved People fields, denial of viewer mutation and author changes, invalid manual attribution, owner-only People and Relive reads, denied invitation reads, role escalation denial, image metadata access, MIME rejection, UID restrictions and post-revocation denials. They leave malformed reference contents, oversized uploads, token reuse and deletion recovery open. Subsequent CI requires both completion messages and a successful CLI exit. Check the latest run on each revision.

Local Chromium at 390×844 and 1440×900 showed both signed-out forms without horizontal overflow. The warmed shell returned to login on offline reload at both sizes. This does not exercise authenticated caches or physical devices.
