---
title: 'Deepen market dashboard browser modules'
type: 'refactor'
ticket: ''
created: '2026-10-05'
status: 'built'
baseline_revision: 'c164f46e66406ce3ffd9bbe5c443eb35d1d28551'
route: 'full'
route_source: 'auto'
risk: 'medium'
review: 'quick'
review_source: 'pinned'
lenses_ran: ['quick']
review_loop_iteration: 0
context:
  - /Users/ms/code/eve-space/AGENTS.md
  - /Users/ms/code/eve-space/docs/agent-code-standards.md
  - /Users/ms/code/eve-space/docs/agent-frontend-standards.md
  - /Users/ms/code/eve-space/docs/agent-verification.md
  - /Users/ms/code/eve-space/docs/agent-code-intelligence.md
  - /Users/ms/code/eve-space/.agents/skills/codebase-design/SKILL.md
  - /Users/ms/code/eve-space/.agents/skills/test-audit/SKILL.md
  - /Users/ms/code/eve-space/docs/agent-fetching-review.md
  - /Users/ms/code/eve-space/docs/fetching-layer-compliance-checklist.md
  - /Users/ms/code/eve-space/packages/platform-module-nuxt/AGENTS.md
---

<frozen-after-approval reason="user authorized fixing all three design findings">

## Intent

**Problem:** Market dashboard callers coordinate widget replacement lifetime, whole-layout reconstruction, and mutation transport. Revision-keyed remounts discard retained widget data, and item-watch replacement identity omits changed sources.

**Approach:** Deepen the existing browser modules for widget lifecycle, layout operations, and management commands. Keep presentation callers small while preserving intentional stored reads, local edits, authorization and optimistic revision fences.

## Boundaries & Constraints

**Always:** Preserve all existing working-tree changes. Browser-only layout edits make no requests. Ready views couple complete data with the matching resolved definition. Failed/pending replacements retain the complete view; withdrawal invalidates it. Management requests remain client/admission gated and excluded from public persistence. Expected revisions bind to the snapshot when editing starts. Accept dependencies at existing seams, with no test-only production interfaces.

**Never:** Change SQL, worker, host audit, public route/schema contracts, or permission policy. Do not commit, push, stage the user's index, or overwrite unrelated work. Do not rerun the full repository verification matrix.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                                                | Expected behavior                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Revision replacement      | Displayed ready view; library revision advances                              | Old complete view persists until acceptance; new definition and data replace together                                   |
| Item refresh              | Same preset revision; item sources change                                    | Replacement is offered rather than silently replacing the view                                                          |
| Incomplete refresh        | Existing complete book; inconsistent/missing sides or failed/pending refresh | Existing view retained; no partial replacement                                                                          |
| Withdrawal/disposal       | Unavailable preset or obsolete async completion                              | Withdrawn/obsolete data cannot reappear                                                                                 |
| Local layout operations   | Add, move, resize, display edit, reset, named-dashboard changes              | Valid bounded state persists locally; no data requests from display-only edits                                          |
| Storage failure           | Invalid/read-blocked/write-blocked storage                                   | Default or session state remains editable within limits                                                                 |
| Stale management edit     | Refreshed configuration while edit remains open                              | Mutation uses edit-start revision; conflict reported without silently adopting a newer revision                         |
| Management success/denial | Named command with permitted/denied admission                                | Permitted success refreshes affected reads; denied commands make no mutation request or expose retained management data |

</frozen-after-approval>

## Code Map

Paths below are under `features/market/nuxt/src/runtime/app/`:

- `useMarketWidgetData.ts`, `components/MarketDashboardWidget.vue`, `components/MarketWidgetDashboard.vue`: loading, exposed query, refresh token and revision remount. Include all changed item sources in replacement identity.
- `market-widget-layout.ts`: reuse validation/migration/fallback; own named operations and active-dashboard state.
- `useMarketWidgetManagement.ts`, `pages/MarketWidgetManagementPage.vue`, `components/MarketWidgetPresetEditor.vue`, `components/MarketWidgetHealth.vue`: own mutations, outcomes, edit-start revisions, admission and refresh. Keep editor fields/preview presentation. Share duplicated ID parsing.
- Tests: `features/market/nuxt/test/market-widget-*.test.ts`; extend owning tests. Requirements: `openspec/changes/add-market-widget-dashboards/`; docs: `features/market/docs/widget-dashboards.md`.

## Tasks & Acceptance

**Execution:**

- [x] Deepen lifecycle and simplify its callers; reproduce revision and item-source bugs before repair.
- [x] Deepen layout operations; migrate callers/tests to named operations while preserving serialization compatibility.
- [x] Centralize management mutations; capture edit snapshots and expose meaningful outcomes without duplicate refreshes.
- [x] Extend owner-level regression coverage and run focused tests, runtime typecheck, affected format/lint/verifiers.

**Acceptance Criteria:**

- Given a loaded dashboard, when local display/layout edits occur, then requests remain unchanged and reload restores valid edits.
- Given changed definitions or sources, when refreshed, then only accepting a complete replacement changes the displayed definition/data together.
- Given a management edit and intervening refresh, when submitted, then its original revision is sent and stale/denied outcomes are visible.
- Given unchanged server contracts, when browser tests and runtime typecheck run, then they pass without server changes.

## Implementation Notes

Parent owns `.oxfmtrc.json` repair; implementer owns Market Nuxt and its tests/docs. You are not alone: preserve others' edits. `/tmp/eve-market-design-baseline` captures the starting files, many untracked. GitNexus `eve-space` is at HEAD, isolated index `/tmp/eve-widget-verification-index`; entry impacts LOW, UI callers above, no indexed processes. Run further impacts before edits; confirm UNKNOWN/Vue results in source. Codebase-memory MCP is unavailable. Linear widget search found no issue. Explicit user authorization covers all fixes despite the dirty tree; no repeated approval required. Choose the smallest correction preserving intent if source differs.

## Plan Change Log

- Corrected the pure-test command to the owning Market Nuxt runner: root Vitest excludes feature-owned tests. The originally listed command exited 1 with no test files; no test scope was broadened.

## Review Triage Log

| Finding                                                               | Disposition      | Evidence and correction                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local group filters cleared for an unrestricted ranked preset         | Medium; resolved | Verified: the new entry watcher calls reconciliation for every local edit; an empty selector becomes `[]`, although the view offers groups from loaded rows. Preserved unrestricted local group selections. `switching named dashboards reconciles the reused widget locally against its displayed definition` asserts retained group IDs in storage and unchanged request count.          |
| Publication discards a newer default draft                            | Medium; resolved | Verified: checkboxes remain editable during `run()`; `selectDefault()` replaces the draft, but publication discarded it unconditionally after success. Clears only the exact submitted draft. `publishing a default dashboard preserves selections edited while the submitted command is pending` asserts later selections and their original expected revision survive success.           |
| Read denial releases retained data before both recovery reads succeed | High; resolved   | Verified: query error supplied denial without a durable latch; refetch can clear one error while another read is pending or failed. Read denials are latched until both fresh reads succeed. The retained-configuration denial test resolves configuration before health and keeps all management forms/data hidden; the owner-context test covers failed recheck and successful recovery. |

| Overlapping access rechecks release the denial latch from an aborted retained result | High; resolved | Verified: independent refetch pairs let Colada return an aborted retained health result while replacement reads remain pending. `refresh()` now joins one active promise until it settles. The deferred overlapping-recheck test failed before repair by exposing retained data; it now keeps all management forms/data hidden until health succeeds and asserts one configuration/health request pair. |

## Verification

- `corepack pnpm --filter @eve-space/market-nuxt test test/market-widget-layout.test.ts test/market-widget-presentation.test.ts`
- `corepack pnpm exec vitest run --config vitest.ui.config.ts features/market/nuxt/test/market-widget-dashboard.nuxt.test.ts features/market/nuxt/test/market-widget-management.nuxt.test.ts features/market/nuxt/test/market-widget-views.nuxt.test.ts`
- `corepack pnpm typecheck:market:runtime`; complete artifact writers before tests consuming them.
- Scoped `oxfmt`, `oxlint`, `git diff --check`, applicable module/query-persistence verifiers; logs in `/tmp/eve-market-depth-*`.
- Production dashboard browser journey if changed lifecycle needs it: rebuild fixture before the focused existing journey, serialize build/tests.

Append exact results and limitations. No unrelated integrations or Sonar runs.

### Implementer evidence

The revision remount and same-revision item-source regressions failed before repair
(`/tmp/eve-market-depth-reproduction.log`). Replaying watch/default edits against
the preserved baseline showed watch revision 8 replacing edit-start 7 and refreshed
default selections being erased (`/tmp/eve-market-depth-management-reproduction.log`).
Review regressions also failed before correction: unrestricted local group IDs were
cleared, and a pending default save discarded newer selections
(`/tmp/eve-market-depth-review-reproduction.log`). Removing the read-denial latch
exposed retained configuration after only configuration completed, while health was
pending (`/tmp/eve-market-depth-denial-reproduction.log`); the final correction passes.

| Exact command                                                                                                                                                                                                                                          | Result                                                            | Log                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| `corepack pnpm --filter @eve-space/market-nuxt test test/market-widget-layout.test.ts test/market-widget-presentation.test.ts`                                                                                                                         | 9 passed before quick-review corrections                          | `/tmp/eve-market-depth-pure.log`                                |
| `corepack pnpm exec vitest run --config vitest.ui.config.ts features/market/nuxt/test/market-widget-dashboard.nuxt.test.ts features/market/nuxt/test/market-widget-management.nuxt.test.ts features/market/nuxt/test/market-widget-views.nuxt.test.ts` | 23 passed before quick-review corrections                         | `/tmp/eve-market-depth-ui.log`                                  |
| `corepack pnpm typecheck:market:runtime`                                                                                                                                                                                                               | Exit 0 after the source corrections                               | `/tmp/eve-market-depth-runtime-types.log`                       |
| `corepack pnpm --filter @eve-space/market-nuxt test test/market-widget-layout.test.ts`                                                                                                                                                                 | 4 passed after quick-review corrections                           | `/tmp/eve-market-depth-review-pure.log`                         |
| `corepack pnpm exec vitest run --config vitest.ui.config.ts features/market/nuxt/test/market-widget-dashboard.nuxt.test.ts features/market/nuxt/test/market-widget-management.nuxt.test.ts`                                                            | 21 passed after quick-review corrections                          | `/tmp/eve-market-depth-review-ui.log`                           |
| `corepack pnpm exec tsx scripts/verify-nuxt-module-boundaries.ts`                                                                                                                                                                                      | Exit 0 before quick-review corrections                            | `/tmp/eve-market-depth-verify-nuxt-module-boundaries.log`       |
| `corepack pnpm exec tsx scripts/verify-module-boundaries.ts`                                                                                                                                                                                           | Exit 0 before quick-review corrections                            | `/tmp/eve-market-depth-verify-module-boundaries.log`            |
| `corepack pnpm exec tsx scripts/verify-query-persistence-boundaries.ts`                                                                                                                                                                                | Exit 0 before quick-review corrections                            | `/tmp/eve-market-depth-verify-query-persistence-boundaries.log` |
| `corepack pnpm exec tsx scripts/verify-esi-query-persistence.ts`                                                                                                                                                                                       | Exit 0 before quick-review corrections                            | `/tmp/eve-market-depth-verify-esi-query-persistence.log`        |
| `corepack pnpm test:e2e:build`                                                                                                                                                                                                                         | Exit 0 before quick-review corrections                            | `/tmp/eve-market-depth-browser-build.log`                       |
| `corepack pnpm test:e2e:built features/market/nuxt/test/market-widget-dashboard.e2e.test.ts`                                                                                                                                                           | 3 passed: SSR, Chromium, Firefox; before quick-review corrections | `/tmp/eve-market-depth-browser-tests.log`                       |

Final scoped formatting/lint/whitespace checks are recorded by
`zsh /tmp/eve-market-depth-static-checks.sh` in `/tmp/eve-market-depth-static.log`.
That script records the exact affected paths and also checks untracked files against
the preserved baseline without touching the user's index.

Final handoff verification is complete below. Production-browser evidence uses
deterministic application API fixtures and is not a live ESI/deployment claim. No server contracts, SQL, worker or
host audit code changed; no commit, staging, push or unrelated integration suite ran.

The final overlapping-recheck correction changes only the management refresh owner
and its owning UI test. Pre-repair reproduction failed with retained management data
visible while the replacement health read was pending
(`/tmp/eve-market-depth-overlap-reproduction.log`).
`corepack pnpm exec vitest run --config vitest.ui.config.ts features/market/nuxt/test/market-widget-management.nuxt.test.ts`
passed all 14 tests after repair (`/tmp/eve-market-depth-overlap-ui.log`). Scoped
formatting, lint and whitespace evidence is in
`/tmp/eve-market-depth-overlap-static.log`. Parent-owned passing verification before
this last delta remains valid for unchanged areas; parent owns its final matching
verification. GitNexus marked the indexed `refresh` impact CRITICAL (59 impacted,
23 direct, eight processes); scoped source callers are management refresh controls
and successful command completion. Existing admission, owner and revision gates
remain in place.

### Final reviewed verification

Quick review found four defects; each was corrected and regression-tested. The
independent reviewer checked the final corrections and reported no remaining
findings. No required work was deferred. Broader optional review lenses and the
unrelated repository-wide test matrix were skipped under the affected-scope policy.

| Final command / check                                                                                                                                                                    | Result                                                               | Evidence                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Focused UI command listed above                                                                                                                                                          | 25 passed                                                            | `/tmp/eve-market-depth-final-ui.log`                                                                                         |
| Owning pure-test command listed above                                                                                                                                                    | 9 passed; unchanged by the final management-only patch               | `/tmp/eve-market-depth-final-pure.log`                                                                                       |
| `corepack pnpm typecheck:market:runtime`                                                                                                                                                 | Exit 0 after the final patch                                         | `/tmp/eve-market-depth-final-runtime-types.log`                                                                              |
| `corepack pnpm test:e2e:build`                                                                                                                                                           | Exit 0 after the final patch                                         | `/tmp/eve-market-depth-final-browser-build.log`                                                                              |
| `corepack pnpm test:e2e:built features/market/nuxt/test/market-widget-dashboard.e2e.test.ts`                                                                                             | 3 passed: SSR, Chromium, Firefox against the matching build          | `/tmp/eve-market-depth-final-browser-tests.log`                                                                              |
| `verify-module-boundaries.ts`, `verify-nuxt-module-boundaries.ts`, `verify-query-persistence-boundaries.ts`, `verify-esi-query-persistence.ts` through `corepack pnpm exec tsx scripts/` | All exit 0 after the final patch                                     | `/tmp/eve-market-depth-final-verify-*.log`                                                                                   |
| Scoped formatting, lint and whitespace                                                                                                                                                   | Exit 0; final documentation formatting checked after evidence update | `/tmp/eve-market-depth-final-format.log`, `/tmp/eve-market-depth-final-lint.log`, `/tmp/eve-market-depth-overlap-static.log` |

The BMad build/review render caches were regenerated from source after preserving
the corrupted generations in `/tmp`. All 21 cached outputs match their manifests.
`.oxfmtrc.json` excludes `_bmad/render/**` so formatting cannot corrupt those caches
again. The exclusion is inherited by the quality formatter configuration. No
renderer validation was weakened. Existing working-tree edits were preserved;
no local commit, index staging or push was performed.
