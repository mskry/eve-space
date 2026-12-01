---
title: Market mineral volume POC
type: feature
ticket: ''
created: '2026-10-05'
status: built
baseline_revision: 394e47ae741dcb6f4eef3fd28903af8636509d08
route: full
route_source: auto
risk: low
review: quick
review_source: auto
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - /Users/ms/code/eve-space/AGENTS.md
  - /Users/ms/code/eve-space/docs/agent-code-standards.md
  - /Users/ms/code/eve-space/docs/agent-frontend-standards.md
  - /Users/ms/code/eve-space/docs/agent-verification.md
  - /Users/ms/code/eve-space/docs/agent-fetching-review.md
  - /Users/ms/code/eve-space/layers/ui/AGENTS.md
  - /Users/ms/code/eve-space/.agents/skills/test-audit/SKILL.md
---

<frozen-after-approval reason="human-owned intent">

## Intent

The user wants a small POC component showing top-volume minerals as the second tab on `/market`. Add an accessible Minerals tab next to Items, using existing public market endpoints and preserving the current item browser.

Rank the eight standard minerals by summed recorded traded units over the last 30 completed UTC dates. Intelligence reports expose volume-spike ratios but no absolute-volume sort, so use the existing bounded `historyRange` reads. Label the date range and recorded-day coverage honestly. This is a read-only POC; collection remains explicitly configured.

## Boundaries & Constraints

Always use the generated Market GraphQL document, platform GraphQL transport, nonpersistent Market query options, selection release/presentation guards, UiTabs and semantic UI CSS. Profiles are regional, including watched profiles; global PLEX cannot supply mineral history. Keep arbitrary-size volumes exact with BigInt arithmetic and string results. Preserve source validation/expiry evidence and mark stale/legacy/partial history honestly.

Never change API/schema/migrations, schedule history demand, fabricate data, equate absent dates with zero-volume days, or add dependencies. Restrict the POC to Tritanium34, Pyerite35, Mexallon36, Isogen37, Nocxium38, Zydrine39, Megacyte40 and Morphite11399. Missing evidence is unranked, not zero. Recorded partial totals may rank with a prominent caveat about incomplete coverage. A supplied empty source may be described as no recorded trades separately from unavailable history.

## I/O & Edge-Case Matrix

| Scenario                  | Input/state                                               | Expected behavior                                                                | Recovery               |
| ------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------- |
| Recorded volumes          | Two minerals with different sums, including >safe integer | Descending exact units, visible date range and X/30 recorded dates, item links   | None                   |
| No public region          | Only PLEX or no profiles                                  | No mineral requests, clear no regional market state                              | Existing configuration |
| No stored history         | Empty/unretained or legacy source                         | Explain missing/legacy evidence, no fabricated ranking                           | Manual recheck         |
| Partial or expired source | Missing dates or elapsed freshUntil                       | Visible partial/stale indication, raw recorded totals clearly qualified          | Manual recheck         |
| Request failure           | Network or GraphQL field error                            | Clear error with retry; never display another profile's result                   | Retry                  |
| Selection race            | Profile changes while old requests finish                 | Old result cannot render for new profile                                         | New selection loads    |
| Items default             | `/market` opened or return from Minerals                  | Existing item browser works; mineral requests occur only while its tab is active | None                   |

</frozen-after-approval>

## Code Map

- `features/market/nuxt/src/runtime/app/pages/MarketPage.vue`: header, single RecordSectionNavigation entry, public profiles via useMarketOverview, local marketProfileLabel, existing item workspace. Use top-level UiTabs with Items/Minerals slots. Keep existing Browse/Quickbar and Order book/History tabs. URL `section=minerals` enables direct navigation; absence means Items. Parent owns existing profiles discovery and labels; pass regional profiles plus readable labels to new component, do not duplicate region-name helper.
- `useMarketReadQueries.ts`: existing useMarketProfiles shared discovery is unconditional and returns all profiles. No need to modify it. Gate overview typeId/history activity while Minerals is active to avoid background item/history demand. Guard parent profile-URL synchronization so hidden Items selection cannot override mineral selection.
- `market-query-options.ts`, `market-graphql-adapters.ts`, `market-graphql-values.ts`: reuse key/document identity, nonpersistent options, release checks, field error handling. Existing labels can stay page-owned and be supplied as props.
- `market-operations.graphql` is source; `market-graphql.ts` is GENERATED. Add one query with TWO aliased historyRange selections, variables profileId, firstTypeId, secondTypeId, from, through; select correlation IDs, retainedEvidence, source state/validation/expiry and date/volume. Invoke at most four mineral pairs. For watched profiles, request only supported watched mineral IDs; unsupported minerals must not cause field404 errors. For an odd pair, repeat the last ID and deduplicate results. No supported minerals means an explicit empty state and no range requests. Eight aliases in one request fail host limits: each days field counts365 rows, max1000 rows per operation. Two alias reads cost <5000 and730 rows. No API budget changes.
- `features/market/server/src/graphql.ts:85`, `features/market/manifest/manifest.json:1272,1311`, `api/src/graphql/execution-policy.ts:134`: existing public range and static budgets. Range is at most365 days and ends before today. Read has no collection capability.
- `features/market/nuxt/test/market-page.nuxt.test.ts`: existing real platform transport fetch intercept and mounted page fixtures. Add focused top-level tab regression; other tests exercise Items unchanged. New component mounted tests exercise genuine query/selection lifecycle.
- `docs/market-intelligence-fetching-review.md`: existing public read classification; append focused POC inventory/evidence or add small feature-owned report in docs.

## Tasks & Acceptance

**Ownership:** Implementation worker owns Market Nuxt runtime source, generated operation output, feature tests and scoped fetching report. You are not alone in the codebase; preserve others' edits and untracked local tooling. Parent owns version control, plan lifecycle and review. Do not commit/push. Run GitNexus upstream impact before modifying existing functions; cached CLI is `/Users/ms/.npm/_npx/5e786f48223a616c/node_modules/gitnexus/dist/cli/index.js`. MCP transport and repo runner fail. Current code index matches baseline; plan-only staleness is irrelevant. useMarketProfiles impact LOW, one direct caller useMarketOverview then MarketPage. MarketPage and marketProfileLabel UNKNOWN: template/dynamic mounting verified by source, not unused. Resolve other UNKNOWN results with exact source searches and report risk before edit.

- [x] Add bounded generated history-pair operation and regenerate sequentially.
- [x] Add a compact Mineral volume component/query owner with region selector, loading/empty/error/retry states, exact ranking, source evidence and linked mineral rows. Freeze the completed UTC date range through SSR payload state so hydration uses the same window. Cache identity includes profile/revision/date range; retry and late requests obey selection guards. Avoid BigInt in SSR payloads.
- [x] Add top-level Items/Minerals tabs and direct-link state to MarketPage, preserve item workflows and lazy mineral execution.
- [x] Exercise the matrix using meaningful mounted tests with real query options/transport; no implementation-only exports. Consolidate fixture setup. Document applicable public/nonpersistent fetching evidence.

**Acceptance:** Given `/market`, when Minerals is selected with a configured regional profile, then a descending table of recorded mineral volumes appears with coverage and dates. Given a mineral link, when activated, then its existing item view opens for the selected profile. Given keyboard navigation, when the second tab is selected, then its named panel and selector are accessible.

## Implementation Notes

The real profile has five retained legacy mineral histories with 30 recorded dates each.
Recorded legacy totals now rank only when retainedEvidence is explicit and dated rows exist;
legacy/stale source labels remain visible. Empty/uncollected/missing histories stay unranked.
This implements the original recorded-volume POC using genuine retained evidence without
claiming canonical source validation or changing collection policy.

Both review findings were repaired with failing-before/passing-after regressions. Local
ssrCatchError also contains GraphQL failures during automatic Colada SSR prefetch; the redundant
custom prefetch hook was removed. Chrome MCP verified live ranking, public HTTP200, keyboard
navigation, clean console and 390px layout after the stale local API image was rebuilt.

## Plan Change Log

## Review Triage Log

Quick review: 0 high, 2 medium, 0 low, 0 false, 0 maybe-false. Both route to patch; no intent change or deferred findings.

| Verdict | Route | Finding and evidence                                                                                                                                                                                                                                                     |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| medium  | patch | Completed UTC bounds remain in once-initialized useState for the whole session. Mount/retry update only evaluatedAt, so a midnight recheck uses old bounds. Refresh bounds at those existing lifecycle boundaries and verify requests.                                   |
| medium  | patch | Colada does not necessarily abort success-status rechecks when last subscriber unmounts. The loop guards profile/date only, so later pairs can continue while Items is active. Abort/guard owner disposal and prove delayed cached recheck cannot issue remaining pairs. |

Additional live findings were resolved as medium patches: SSR refresh rejection escaped as a
Nuxt error page (contained with the existing Colada ssrCatchError option), and supplied-only
ranking hid genuine retained legacy rows (rank exact retained totals while keeping labels).
No deferred findings remain.

## Verification

Finish artifact generation before checks. Never edit while Vitest runs. Store verbose logs in `/tmp/eve-space-minerals-*`. Run `corepack pnpm graphql:generate`, then `corepack pnpm graphql:check`, `corepack pnpm typecheck:market:runtime`, focused `corepack pnpm exec vitest run --config vitest.ui.config.ts` on added mounted tests and existing market-page tests, plus relevant pure tests if added. Run scoped oxfmt/oxlint and diff check. Parent runs complete graph change analysis before any commit and relies on configured hooks for broader checks. Report browser/SSR evidence limitations honestly. Keep this plan and `_bmad/` untracked but format the plan because workspace formatting sees it.

Final checks: GraphQL drift/types, Market runtime typecheck, 28 mounted tests, production success/error probes, Chrome MCP live ranking/keyboard/390px checks and complete staged graph analysis passed. Existing 9 Market browser journeys also passed after tab integration. No findings deferred.
