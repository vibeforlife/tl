# Known issues
Historical observed Relive first Memory camera overshoots despite correct target; opening overview works. Container width changed ~1042 to 479, height ~778; resize hypothesis unproven. Diagnostic instrumentation in baseline; inspect RELIVE-DIAG camera.fitStopFrame/Overview, camera.plan, scene.transition, map.moveend/resize/resizeObserver. Prior attempted fixes 3c4a533 and 96ec521; do not repeat without evidence. Reproduce in staging. Historical service worker Cache.put rejects partial HTTP 206; proposed skip Range/cache only 200/catch errors/version bump; verify current code before patch. Link to camera not established. Existing docs stale, deployment lacks explicit lint/test gate, staging absent/unverified. No fresh browser reproduction in M0 docs audit.

## M0 verification

- ReliveMapRenderer.tsx already disables world copies and logs RELIVE-DIAG. Capture container sizes, camera targets and move/resize order on the same synthetic route before changing framing. The hook dependency warning at line 559 is unresolved.
- public/sw.js still permits response.ok (including 206) into cache.put without a Range guard or rejection handler. Reproduce with seeking, check full-response fallback and isolate any fix from camera work.
- Soundtrack playback assets are public. Resolve the AtlasAudio source mismatch in relive-soundtrack-sources.md and licensing before release review.
- Track large bundle size, deprecated ESLint, missing emulator evidence, incomplete invitation flow, potentially orphaned data and token revocation separately. No production incidents inferred.
