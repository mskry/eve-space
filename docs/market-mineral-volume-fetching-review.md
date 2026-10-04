# Market mineral volume POC fetching review

## Scope

Reviewed the Minerals tab changes against `394e47ae741dcb6f4eef3fd28903af8636509d08` on
2026-10-05. This review covers the new consumer of existing public stored-history reads and its selection
lifecycle. API, collection policy, schema, migrations, gateway and private persistence are unchanged.

## Request inventory

| Consumer / selected field                                                                                 | Key and result-changing inputs                                                                                      | Trigger / SSR                                                                           | Final route and admission                                                                                                                                      | Resource                                                                                                           | Browser persistence                                                                                    |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `useMarketMineralVolumes.ts`; generated `MarketMineralHistoryPair`, two `MarketRead.historyRange` aliases | Generated schema/document identity, operation, profile ID/revision, completed date bounds and supported mineral IDs | Active Minerals panel; public SSR prefetch; manual recheck and existing Colada recovery | `POST /graphql`, mounted by `api/src/index.ts`; Market manifest `intelligence-history-range` declares `public`; existing profile/source eligibility validation | Read-only `read-market-intelligence-history-range-retained` persistence operation; no ESI or scheduling capability | Explicit `esiPersistence: { kind: 'none' }` through `marketQueryOptions`; five-minute memory residency |
| Existing `MarketProfiles` discovery                                                                       | Existing generated identity and operation key                                                                       | Page mount/SSR; discovery retry; shared with Items                                      | Same `/graphql` endpoint; existing public Market profile admission                                                                                             | Stored public profile configuration                                                                                | Existing nonpersistent Market options unchanged                                                        |

Each operation selects only two history ranges: static day-field accounting is 730 rows,
below the host's 1,000-row operation limit. The owner issues at most four operations
sequentially and checks selection between pairs. Watched profiles read only supported watched
mineral IDs; an odd last pair repeats its ID and the owner deduplicates it. Zero supported IDs
and absence of a regional profile produce no history requests. Global PLEX is excluded by the
page before profiles reach the component. The existing backend range limit remains 365 dates;
this consumer requests exactly 30 completed UTC dates and no collection intent.

## Results

| Check IDs                          | Result | Implementation evidence                                                                                                                                                                                                                         | Behavioral evidence                                                                                                     |
| ---------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| MOD-01, MOD-06                     | PASS   | Generated operation, platform GraphQL transport and existing Market query/release/error helpers; page supplies its existing region labels                                                                                                       | Mounted owner tests intercept genuine serialized documents and variables                                                |
| AUTH-01, AUTH-03, AUTH-07          | PASS   | Final `/graphql` composition and public manifest admission; SSR/retry use the same transport; no secrets or credential state in selectors/results                                                                                               | GraphQL generation and contract check pass; mounted transport tests exercise retry                                      |
| AUTH-02, AUTH-04–06, QUERY-02      | N/A    | Only public stored regional market history; no owned character or organization request                                                                                                                                                          | No private admission changes                                                                                            |
| QUERY-01, QUERY-03                 | PASS   | Keys include profile/revision/window/supported IDs; before-release correlation checks cover profile, revision, region, type and dates; presentation matches current selection                                                                   | `never presents an old profile result after a selection change`; correlation failure/retry case                         |
| QUERY-04, QUERY-05                 | PASS   | Generated lossless scalar types; `marketField` checks aliased GraphQL errors; decimal integer strings are validated and summed/sorted with local BigInt; payloads remain strings                                                                | Exact adjacent totals above Number.MAX_SAFE_INTEGER; field, network and correlation failures; GraphQL drift/type checks |
| QUERY-06                           | N/A    | Read-only POC; no mutation or collection request                                                                                                                                                                                                | Items history demand is gated while Minerals is active                                                                  |
| TIME-01, TIME-03, TIME-04, TIME-06 | PASS   | Original source state/validation/expiry and retained evidence remain visible; browser stale time is capped at 60 seconds and source expiry; payload window/clock is SSR state; source expiry is evaluated at mount, successful read and recheck | Partial/stale/legacy/unavailable/empty source cases; `reevaluates source expiry when stored history is rechecked later` |
| TIME-02, TIME-05                   | N/A    | No upstream cache/validator or private stale policy change                                                                                                                                                                                      | Existing server behavior remains the source contract                                                                    |
| TIME-07                            | PASS   | No timer, polling or automatic collection loop; normal shared query behavior                                                                                                                                                                    | Lazy execution assertion on Items; bounded watched requests                                                             |
| PERSIST-01                         | PASS   | Explicit nonpersistent query options; no browser storage writes added                                                                                                                                                                           | Runtime Market type check and generated operation check                                                                 |
| PERSIST-02–10                      | N/A    | No persistence/restoration or private lifecycle changes                                                                                                                                                                                         | Outside changed scope                                                                                                   |
| ESI-01–09                          | N/A    | POC reads stored rows; no SDK, transport, retry, pagination or ESI execution changes                                                                                                                                                            | No upstream integration suite required                                                                                  |
| ESI-10                             | PASS   | Errors become a retry state; obsolete or mismatched results cannot render                                                                                                                                                                       | Network/field/correlation error cases and profile race                                                                  |

Supplied sources with recorded dates and legacy sources with explicit retained evidence
receive exact recorded-volume ranks. Legacy rows keep their legacy, stale and retained labels
and never claim a validated current source. Empty, uncollected and unavailable evidence stays unranked; an explicit empty source has a separate no-recorded-trades
message. Supplied recorded zero-volume dates can produce a real zero total. Missing dates do
not become zeros. The date range, X/30 coverage, incomplete-coverage caveat and source timestamps
remain visible alongside exact raw recorded totals.

## Verification

| Command                                                                                                                                                                       | Result         | Log                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------ |
| `corepack pnpm graphql:generate`                                                                                                                                              | PASS           | `/tmp/eve-space-minerals-generate.log`                                         |
| `corepack pnpm graphql:check`                                                                                                                                                 | PASS           | `/tmp/eve-space-minerals-final-graphql-check.log`                              |
| `corepack pnpm typecheck:market:runtime`                                                                                                                                      | PASS           | `/tmp/eve-space-minerals-final-typecheck.log`                                  |
| `corepack pnpm exec vitest run --config vitest.ui.config.ts features/market/nuxt/test/market-mineral-volumes.nuxt.test.ts features/market/nuxt/test/market-page.nuxt.test.ts` | PASS, 28 tests | `/tmp/eve-space-minerals-final-tests.log`                                      |
| Scoped `corepack pnpm exec oxlint` and `corepack pnpm exec oxfmt --check` on changed Market source/tests/report                                                               | PASS           | `/tmp/eve-space-minerals-lint.log`, `/tmp/eve-space-minerals-format-check.log` |
| `git diff --check`                                                                                                                                                            | PASS           | `/tmp/eve-space-minerals-diff-check.log`                                       |

Additional parent verification:

| Command / probe                                                                     | Result                              | Evidence                                                                         |
| ----------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------- |
| `corepack pnpm test:e2e:build`                                                      | PASS, final source production build | `/tmp/eve-space-minerals-complete-build.log`                                     |
| Production SSR/browser probe with actual GraphQL host policies                      | PASS                                | `/tmp/eve-space-minerals-probe.log`, `/tmp/eve-space-minerals-probe/result.json` |
| `corepack pnpm test:e2e:built features/market/nuxt/test/market-graphql.e2e.test.ts` | PASS, 9 existing Market journeys    | `/tmp/eve-space-minerals-items-e2e.log`                                          |

## Policy conflicts and missing evidence

No unresolved conflict was found. Mounted tests exercise genuine query options and platform
transport with deterministic HTTP fixtures, including keyboard ArrowRight/ArrowLeft selection,
a named tab panel, preservation of Items, and a direct Minerals link retaining its regional
selection despite a hidden PLEX item.

A separate production-build probe used the actual generated schema, Market field policies and
GraphQL host adapter with deterministic stored-history fixtures. It confirmed anonymous SSR
renders mineral rows, all four two-range operations pass host budget admission, hydration
issues no duplicate mineral reads, adjacent integer volumes above the safe-number limit rank
correctly, keyboard navigation works, and the 390-pixel mobile viewport has no page overflow.
Desktop/mobile screenshots and request evidence are retained under
`/tmp/eve-space-minerals-probe/`; the probe log is `/tmp/eve-space-minerals-probe.log`.
This verifies the consumer and transport with fixtures, not live collection coverage.
The fixture checks did not require integration containers; the requested live-site check
required the API rebuild described below.

Final review corrections are covered by regressions that failed before the owner repairs:
UTC-midnight rechecks/remounts use new completed-date bounds, and leaving the panel aborts
cached-success rechecks before remaining pairs execute. Local `ssrCatchError` contains field
failures during automatic Colada prefetch. A controlled production SSR GraphQL failure returns
HTTP 200 with the retry panel (`/tmp/eve-space-minerals-ssr-error-probe.log`).

Complete precommit graph analysis covers all eight changed files: 67 changed symbols, no
affected processes, low graph risk, and no partial or truncated results
(`/tmp/eve-space-minerals-graph.json`).

## Live Chrome MCP verification

Opened the user-provided `localhost:3000/market` Minerals URL with Chrome MCP after rebuilding
the existing Compose API from the current branch. The prior API image lacked `historyRange`;
the updated container is healthy and exposes the current schema. Existing database data was
preserved. The page returns HTTP 200, hydrates without repeated mineral reads, and has no
console errors. The provided The Forge profile shows five ranked retained legacy histories
with 30/30 dates and three unavailable histories. Tritanium leads with 170000046007 recorded
units. Exact descending order was checked in the live DOM. Keyboard ArrowRight returns from
Items to Minerals, and a 390-pixel emulated mobile viewport has no page overflow.

A read-only request using today's UTC date is rejected with GraphQL code
`INVALID_MARKET_HISTORY_RANGE`, preserving the completed-date bound. No collection policy was
changed and no missing histories were represented as zero volumes.

## Conclusion

Compliant within the POC consumer's reviewed scope and mounted evidence. Coverage caveats are
part of the visible product contract; manual recheck reads stored history without scheduling it.
