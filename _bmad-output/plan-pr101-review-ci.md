---
title: Repair PR 101 review findings and failed CI
type: bugfix
ticket: ''
created: '2026-10-04'
status: built
baseline_revision: '1a0cb99835a61a6d9ab0b21e9e7d7520b5fd7cc5'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - /Users/ms/code/eve-space/AGENTS.md
  - /Users/ms/code/eve-space/docs/agent-code-standards.md
  - /Users/ms/code/eve-space/docs/agent-verification.md
  - /Users/ms/code/eve-space/docs/agent-code-intelligence.md
  - /Users/ms/code/eve-space/features/market/server/AGENTS.md
  - /Users/ms/code/eve-space/api/AGENTS.md
---

<frozen-after-approval reason="User authorized fixing review comments and CI, committing, and updating the PR">

## Intent

PR 101 incorrectly describes retained legacy history and drops retry deadlines from frozen coverage. Its CI also fails a Trading composition test through unnecessary whole-registry loading and races the asynchronous route focus assertion. Repair these issues, verify them, and update the existing branch and PR.

## Boundaries & Constraints

Preserve existing ordered migrations and routine identities. Add a migration and new routine identities when publication contracts change. Preserve snapshot immutability, eligibility guards, public DTO shape, current report cursor contracts, and existing data. Keep failures observable and assertions meaningful; do not skip tests or disable hooks. All workers share the checkout: do not revert others' changes. This implementer owns the repair source, manifest, generated artifacts, affected tests, and delivery documentation; parent owns version control, final verification coordination, and remote PR operations. Follow GitNexus impact checks before function edits, resolve UNKNOWN with source, and report HIGH risk. No commits or remote writes in implementation.

## I/O & Edge-Case Matrix

| Scenario                   | State                                                             | Expected behavior                                            |
| -------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| Legacy evidence            | Eligible type has legacy source and retained days                 | Range reports retainedEvidence true                          |
| Validated history          | Eligible type has a successful current source                     | Range reports retainedEvidence false                         |
| No retained days           | Legacy or empty source with no days in requested range            | Range reports retainedEvidence false                         |
| Deferred failed collection | Target failed, effective retry deadline after generation creation | Live and frozen oldestDueAt omit this target                 |
| Stale success with retry   | Expired successful source and future retry                        | Frozen coverage respects retry rather than expired freshness |
| Frozen stability           | Mutable retry/source changes after generation begins              | Published coverage retains original deadline                 |
| Due collection             | Effective deadline at or before snapshot creation                 | Frozen oldestDueAt includes that original deadline           |

</frozen-after-approval>

## Code Map

- `features/market/server/migrations/market-007-intelligence-reads.sql`: history-range reader only treats empty sources as retained; coverage frozen_rows derives due_at from freshness/creation while live_rows uses GREATEST(source freshness or profile activation/update, state.next_due_at).
- `features/market/server/migrations/market-006-intelligence-generations.sql`: begin generation inserts market_intelligence_inputs with immutable JSON input_row but no retry deadline; eligible and started CTEs and snapshot source/state joins should be reused. Existing routine must remain available.
- `features/market/server/src/intelligence-generation-persistence.ts`, `intelligence-read-persistence.ts`, and `features/market/manifest/manifest.json`: operation revision and declared routine/migration bindings. Add ordered migration and update only affected operations; regenerate bindings. Additional frozen metadata should remain internal, without changing report HistorySource strict schema. Consider a nullable internal input column for effective due_at, populated atomically with frozen input. Older generations lack this historical value: do not infer it from current mutable state.
- `api/tests/integration/postgres/market-intelligence-generations.test.ts` and `market-intelligence-persistence.test.ts`: use real PostgreSQL harness and existing fixtures/readers to cover actual reader behavior. Read linked OpenSpec collection artifacts. Delivery docs enumerate migration prerequisites.
- `tests/platform/graphql-contributions.test.ts:738`: Trading composition true case calls loadInstalledModuleManifests on repository, filtering only after SQL canonicalization for all modules. Use a bounded existing release/SQL canonicalization fixture for Member Audit, preserving optional provider composition validation; inspect generator helpers before choosing.
- `scripts/module-registry/generator.ts:91`: owner loader currently accepts root only; changing production loader API is unnecessary if fixture can load required routines directly.
- `tests/assets/character-assets.e2e.test.ts:194`: focus assertion is immediate. `app/plugins/route-focus.client.ts` and `app/utils/main-content-focus.ts` deliberately schedule after page:finish with setTimeout 0. Await actual main-content focus with bounded expect.poll. No frontend product change is needed absent contrary evidence.

SQL impact queries returned target-not-found; TS operation impact returned UNKNOWN because const references lack edges. Source confirms generation operation is exported in the contribution array and package root, then dispatched through manifest bindings. Continue appropriate impact checks for further edited symbols.

## Tasks & Acceptance

- [x] Add migration after 007; preserve applied files, capture effective collection due timestamp at snapshot creation, and fix range retained evidence for legacy sources.
- [x] Update operation revisions, manifest migration/routine bindings, generated registry artifacts, and affected migration documentation.
- [x] Add meaningful PostgreSQL regressions covering matrix rows, including mutation after snapshot and compatibility with existing generations.
- [x] Narrow Trading composition routine loading and await browser focus without loosening their behavioral assertions.
- [x] Run affected checks and record concise verification evidence. Coordinate writers before consumers; do not start full repository matrices manually.

Given a fresh database or one already migrated through 007, when migrations and current operations run, then correct immutable coverage and retained history are returned while previous rows and routine identities remain valid.

Given CI's slower environment, when the composition and browser tests run, then they still verify optional provider availability and accessible route focus within bounded expected time.

## Implementation Notes

- Added `market-008-intelligence-evidence.sql`; migrations 001–007 remain byte-for-byte unchanged. New generation inputs freeze the same effective deadline used by live coverage in a nullable internal `effective_due_at` column. Existing generation deadlines stay unknown/null.
- The platform derives routine names from operation IDs, so current methods now bind to three new revision-2 snapshot/retained IDs. Original routine declarations and revision-1 SQL contracts remain installed under explicit legacy method/export names without capability grants.
- Range reads label legacy or empty retained history only when dates actually exist in the requested range. Public DTOs and report cursor contracts remain unchanged.
- Trading composition canonicalizes only Member Audit's declared migration routines, preserving the actual provider contract while avoiding unrelated installed modules. Browser focus uses bounded `expect.poll` with the original active-main-content predicate.
- Added PostgreSQL cases for future-only versus overdue snapshots, stale success with future retry, retry/source mutation after capture, older routine generations, and seeded pre-upgrade legacy history.
- PostgreSQL attestation requires canonical SQL matching database deparsing. The new routines were deparsed in an ephemeral PostgreSQL 17 container and retain explicit migration-policy volatility/parallel declarations; no local application data was touched.

## Plan Change Log

## Review Triage Log

- Independent quick review completed with no findings; no work deferred.
- Medium, patch: the commit hook rejected conditional assertions in the new retry test. Unconditional nullable timestamp comparisons preserve the same outcomes; the affected five PostgreSQL tests passed after correction.
- Low, patch: the composition fixture used spreading inside map. Object.assign composes each owned canonical routine without the lint warning; all 106 contribution tests passed.
- Medium, patch: the full feature boundary verifier rejected operation-definition spreading in the legacy declarations. Legacy contracts must use independent declarative schema definitions accepted by that owner verifier.
- Explicit legacy operation fields and shared schema constants pass the owner boundary check, registry freshness check, and all 10 affected PostgreSQL tests. Final graph analysis is complete: 82 changed indexed symbols, 530 affected flows, 14 files, partial false, truncated false.
- Medium, patch: the full API hook found a stale fixture deriving method names from old operation IDs and a stale literal fingerprint. Updated the fixture to installed descriptor methods and current IDs; updated the literal guard. All 26 focused API tests and the full 3,071-test API suite pass.
- The mandated incremental index refresh exposed a corrupt checkpoint in the existing local graph index. Preserved that index under `/tmp/eve-space-pr101-gitnexus-index-backup`, rebuilt successfully, and refreshed through commit `394e47ae741dcb6f4eef3fd28903af8636509d08`. Complete CLI backend comparison of all repairs observed 138 indexed symbols across 16 files, partial false, truncated false. Unmapped fixture hunks were verified against the Vitest runner, generated descriptors, and source; zero mapped flows is not treated as proof of no callers.
- Complete graph analysis found 79 changed indexed symbols and 528 affected flows, with critical risk through shared generated persistence bindings. SQL routines are outside graph coverage; their diff, manifest bindings, and real PostgreSQL regression behavior were verified directly.

## Verification

Implementation checks on 2026-10-04:

- Commits `fc7a7038140202be591782925618631506d4bd41` and `394e47ae741dcb6f4eef3fd28903af8636509d08` pushed to PR 101. Both addressed review threads resolved and PR description updated.
- All configured commit/push hooks passed; final push gate took 399.73 seconds. GitHub CI run `37234928154` completed successfully on `394e47ae741dcb6f4eef3fd28903af8636509d08`; all 10 jobs passed, including Registry and E2E. CodeQL also passed. Both addressed review threads are resolved; no work remains outstanding.

- Focused PostgreSQL suites: **2 files, 10 tests passed** (7.43 seconds); `/tmp/pr101-postgres.log`.
- GraphQL contribution/composition suite: **106 tests passed** (2.44 seconds); `/tmp/pr101-composition.log`.
- `pnpm registry:generate` and `pnpm registry:check`: **18 registries generated/verified**; `/tmp/pr101-registry-generate.log`, `/tmp/pr101-registry-check.log`.
- Market server build/typecheck, Market server boundary check, affected-file formatting, and `git diff --check` passed; `/tmp/pr101-market-build.log`, `/tmp/pr101-market-typecheck.log`, `/tmp/pr101-market-boundaries.log`, `/tmp/pr101-format-check.log`.
- Parent reports production E2E fixture build and focused Assets suite **6 tests passed**. Parent retains graph change analysis, hooks, commit, PR update, and new-CI monitoring.

Planned commands:

- `pnpm --filter @eve-space/api test:postgres tests/integration/postgres/market-intelligence-generations.test.ts tests/integration/postgres/market-intelligence-persistence.test.ts`: relevant PostgreSQL cases pass.
- `pnpm exec vitest run --config vitest.registry.config.ts tests/platform/graphql-contributions.test.ts`: composition assertions pass within default budget.
- `pnpm test:e2e:build`, then `pnpm test:e2e:built tests/assets/character-assets.e2e.test.ts`: focus/privacy assertions pass. Parent may run build/browser verification after implementation.
- Affected formatting, module generation/check scripts, graph change analysis, and configured commit/push hooks pass before remote update. Parent monitors new CI on PR 101.
