# Fetching compliance review: Market widgets

## Scope

Reviewed the `add-market-widget-dashboards` working tree on
`feat/market-intelligence-pipeline`, including the approved host configuration-audit
extension. Governing instructions are root and seam `AGENTS.md`, the fetching
checklist, and this change's proposal, design and delta specifications. Existing
Market Overview collection and quote flows are outside the dashboard assertions.

## Request inventory

All GraphQL requests mount at `/graphql` through `api/src/index.ts`. The Market
manifest declares each selected field's admission and named persistence grants;
the composed inventory applies that declaration before handler execution.

| Consumer / query definition                           | Key and result-changing inputs                                                                        | Trigger / SSR-capable?                                                             | Final method + route                                                    | Mounted authorization                                       | Resource / ESI operation                                          | Persistence eligibility           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------- |
| `MarketWidgetDashboard.vue`, `MarketWidgetLibrary`    | Public operation identity                                                                             | Client mount and explicit refresh; dashboard SSR shell makes no widget request     | POST `/graphql`: `widgetPresets`, `widgetDefaultDashboard`              | Public fields                                               | Named stored configuration reads                                  | `public-esi`                      |
| `useMarketWidgetData.ts`, `MarketWidgetResult`        | Public operation identity, preset ID/revision; result carries resolved generation/definition revision | Configured widget mount, uncached addition/reset/opening and explicit refresh      | POST `/graphql`: `widgetPresetResult`                                   | Public field                                                | Stored result lookup; no ranking, demand or scheduling capability | `public-esi`                      |
| `MarketWidgetItem`                                    | Configured profile/type within the widget key                                                         | Item widget load; client only                                                      | POST `/graphql`: `history`, `intelligenceItem`, `referencePrices`       | Public fields                                               | Existing stored Market history/intelligence/reference reads       | `public-esi`                      |
| `MarketWidgetBook`, `MarketWidgetOrders`              | Configured profile/type; both sides use the discovered exact observation and bounded row count        | Book widget load; client only                                                      | POST `/graphql`: `book`, `summary`, aliased `orders`                    | Public fields                                               | Stored observation/summary and bounded side-page reads            | `public-esi`                      |
| `MarketWidgetDefinitions`                             | Public operation identity                                                                             | Manager editor mount after its live permission gate                                | POST `/graphql`: `intelligenceMetricDefinitions`                        | Public field                                                | Static metric definitions                                         | `public-esi`                      |
| `useMarketWidgetManagement.ts`                        | Module organization key, current organization version, configuration/health resource                  | Client, verified session, organization admission and `market.manage`               | GET `/api/modules/market/widget-presets` and `/health`                  | Core organization-member authorization with `market.manage` | Named configuration, book/coverage and work-health reads          | `none`                            |
| `MarketWidgetPresetEditor.vue`, `MarketWidgetPreview` | Complete bounded ranking parameters, profile ID; no selected generation/cursor                        | Debounced client input; aborted on changes/unmount or permission loss              | POST `/graphql`: `intelligence`                                         | Organization-member field requiring `market.manage`         | Existing bounded ad-hoc ranking read                              | Memory only; no query persistence |
| `useMarketWidgetManagement.ts`, preset commands       | Preset ID, definition, expected revision                                                              | Explicit client event; verified owner/current organization and edit-start revision | PUT/DELETE `/api/modules/market/widget-presets/:presetId`               | Core organization-member authorization with `market.manage` | Exact named audited configuration write                           | `none`                            |
| `useMarketWidgetManagement.ts`, default command       | Ordered distinct preset IDs, expected revision                                                        | Explicit client event; verified owner/current organization and edit-start revision | PUT `/api/modules/market/widget-presets/default-dashboard`              | Same member permission gate                                 | Exact named audited default write                                 | `none`                            |
| `useMarketWidgetManagement.ts`, watch-list command    | Profile ID, watched type IDs, expected revision                                                       | Explicit client event; verified owner/current organization and edit-start revision | PUT `/api/modules/market/widget-presets/profiles/:profileId/watch-list` | Same member permission gate                                 | Narrow named audited write carrying existing other profile fields | `none`                            |

Named layout operations own active-dashboard updates, validation and storage fallback.
The widget lifecycle owner coordinates refresh fanout and skips duplicate widget
reads when the library revision changes; it reconciles switched dashboard entries
against the accepted definition without fetching.

Layout, movement, resizing, removal, sorting, visible columns and loaded-row filters
are browser presentation state and are absent from request parameters. The versioned
layout store is bounded to eight dashboards and 24 distinct entries each; it stores
public preset identities and display choices, never authorization or private data.

## Results

| Check ID   | Result | Implementation evidence                                                                                                                      | Test or probe evidence / reason                                                                                        |
| ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| MOD-01     | PASS   | Platform API/GraphQL clients return intentional DTOs; widget worker reads module persistence                                                 | Server boundaries; GraphQL stored-read spies                                                                           |
| MOD-02     | N/A    | No SDK attempt or transport implementation changes                                                                                           | Materialization performs local persisted reads only                                                                    |
| MOD-03     | PASS   | Existing collection remains on platform ESI dispatch; widget reads have no ESI grants                                                        | Egress and Market server boundary verifiers                                                                            |
| MOD-04     | N/A    | No gateway representation or wire-cache changes                                                                                              | New representations are stored Market results                                                                          |
| MOD-05     | PASS   | Public query factory delegates persistence policy to the platform owner                                                                      | Persistence boundary/classification verifiers                                                                          |
| MOD-06     | PASS   | Platform owns admission; Market owns presentation/freshness helpers; UI owns interaction primitives                                          | Boundary checks and focused typechecks                                                                                 |
| AUTH-01    | PASS   | Exact manifest field strategies; protected composed member routes                                                                            | GraphQL anonymous/alias/revocation tests and route admission tests                                                     |
| AUTH-02    | PASS   | Protected queries and preview require browser/live identity; SSR dashboard is a reserved shell                                               | Production SSR and hydration browser tests                                                                             |
| AUTH-03    | PASS   | Refresh uses the same query; management event handlers and preview check permission                                                          | Denied editor/page tests; preview cancellation                                                                         |
| AUTH-04    | N/A    | No character-owned request or ESI token access added                                                                                         | Inventory contains public and organization-member operations only                                                      |
| AUTH-05    | PASS   | Core gate checks session, compliance, organization version and exact permission                                                              | Anonymous, member-without-permission, deployment-admin, revoked and stale-version tests                                |
| AUTH-06    | PASS   | Manager presentation gate checks live identity and configuration/health authorization errors; preview clears before changed input/permission | Retained-configuration denial and denied-preview tests                                                                 |
| AUTH-07    | PASS   | Credentialed platform client; host CORS/CSRF and secret ownership preserved                                                                  | API route tests use trusted Origin; safe audit-content assertions                                                      |
| QUERY-01   | PASS   | Public operation identity plus configured preset revision; private organization version key                                                  | Query-key/classification test; exact browser request inventory                                                         |
| QUERY-02   | PASS   | Management uses existing protected organization query owner with persistence disabled                                                        | Denied manager tests; core composition admission tests                                                                 |
| QUERY-03   | PASS   | Identity/version gate removes protected query access; editor clears/aborts local preview                                                     | Revoked link, changed version, retained denial and cancellation tests                                                  |
| QUERY-04   | PASS   | Hono DTOs inferred through `AppType`; generated GraphQL scalar mappings preserve strings                                                     | API/Nuxt types, GraphQL artifact check, values above 2^53                                                              |
| QUERY-05   | PASS   | Chained routes and platform validator; `marketField` handles executed field errors                                                           | Stale-write statuses; unauthorized aliased GraphQL field tests                                                         |
| QUERY-06   | PASS   | Management refreshes configuration and health after writes; work schedules transactionally                                                   | Preset/watch/default edit-start revision tests; each success refreshes reads once; prior PostgreSQL evidence unchanged |
| TIME-01    | N/A    | Widget reads do not request ESI; freshness is the stored generation/observation provenance                                                   | No new upstream cache policy                                                                                           |
| TIME-02    | N/A    | No conditional transport/cache changes                                                                                                       | Existing gateway validators remain owned there                                                                         |
| TIME-03    | PASS   | Public query persistence delegates timestamps to existing owner; local layout edits never rewrite query results                              | No-refetch presentation tests and persistence classification verifier                                                  |
| TIME-04    | PASS   | Stored metadata reports fallback; pending/failed replacements preserve the complete prior view                                               | Generation/revision/item-source replacement, first complete book and retained pending/failed book tests                |
| TIME-05    | N/A    | No new private server cache or stale gateway release                                                                                         | Protected ranking is an authorized module read                                                                         |
| TIME-06    | PASS   | Public results alone are persisted; manager configuration, health, preview and identity are excluded                                         | Manifest field/grant classification test and retained denial test                                                      |
| TIME-07    | PASS   | No widget focus/mount polling; the minute timer updates presentation only                                                                    | Browser request counts and persistence verifier                                                                        |
| PERSIST-01 | PASS   | Explicit `public-esi` factory; management declares `none`                                                                                    | Each persisted field is public and every installed grant is read-only                                                  |
| PERSIST-02 | PASS   | Existing official Colada persister and application persistence owner are reused                                                              | Persistence boundary verifier; no custom query serializer introduced                                                   |
| PERSIST-03 | PASS   | Existing public envelope policy retained; widget adapters and layout decoder enforce identities/bounds/version                               | Corrupt/oversized/version/duplicate layout and result-adapter tests                                                    |
| PERSIST-04 | PASS   | Layout restoration occurs after mount; stable SSR placeholder                                                                                | Production SSR and both browser hydration journeys                                                                     |
| PERSIST-05 | N/A    | No private widget snapshot is eligible                                                                                                       | Management/preview use `none` or component memory                                                                      |
| PERSIST-06 | PASS   | Existing private lifecycle retained; manager UI closes on live gate/denial and preview is discarded                                          | Denied page/editor and host authorization tests; no lifecycle-owner edits                                              |
| PERSIST-07 | PASS   | Async preview is aborted and release checks permission; widget observation acceptance is atomic                                              | Preview gate; mixed/removed observation, withdrawal during loading and pending replacement tests                       |
| PERSIST-08 | N/A    | No private snapshot or cross-tab protocol added                                                                                              | Existing persistence owner remains unchanged                                                                           |
| PERSIST-09 | PASS   | Failed layout read/write degrades to session-only edits without repeated writes                                                              | Blocked read/write and corrupt layout tests                                                                            |
| PERSIST-10 | N/A    | No new persisted private admission window                                                                                                    | Live platform identity supplies management admission                                                                   |
| ESI-01     | N/A    | No new ESI operation                                                                                                                         | Existing collection operation catalog retained                                                                         |
| ESI-02     | N/A    | No upstream header/validation change                                                                                                         | Egress verifier and absence of direct SDK imports                                                                      |
| ESI-03     | N/A    | No Redis ownership/coordination changes                                                                                                      | Durable widget obligations/attempts are PostgreSQL records                                                             |
| ESI-04     | N/A    | No shared gateway collapse change                                                                                                            | Publication and completion serialize on profile locks                                                                  |
| ESI-05     | PASS   | Resource abort/profile fences guard local computation and completion                                                                         | Cancellation before commit and revision change during execution tests                                                  |
| ESI-06     | N/A    | No upstream rate-limit policy change                                                                                                         | Materialization does not issue upstream attempts                                                                       |
| ESI-07     | PASS   | Browser reads retry zero; worker failure backoff is durable, 30 seconds to six hours                                                         | Healthy keys continue after failure; four-phase fair-selection tests                                                   |
| ESI-08     | PASS   | Configured ranked reads are at most 100 rows; book pages at most 25 each; exact observation binding                                          | Schema bounds, complete-book totals and mixed-observation tests                                                        |
| ESI-09     | N/A    | Existing stored name reads reused                                                                                                            | No name-resolution policy changes                                                                                      |
| ESI-10     | PASS   | Bounded failure class/retry metadata; audit excludes definitions/secrets                                                                     | PostgreSQL audit-content and failed-materialization tests                                                              |

The widget browser freshness is 30 seconds, public query residency/retention uses
the existing 24-hour policy, and neither replaces source validation timestamps.
Book warning age is three 60-second collection intervals. History warning uses
yesterday's UTC date. Work attempts lease for ten minutes; retries begin at 30
seconds and cap at six hours. These are separate clocks.

## Findings

Corrected during implementation: authorization-denied manager refreshes now hide
retained configuration; changing preview input or permission aborts and clears its
prior private result. Firefox native Enter submission from tag inputs is prevented
while the Reka tag-add behavior remains enabled.

## Policy conflicts and missing evidence

The checklist's older repository-wide command examples conflict with the current
root affected-scope verification policy. The root policy takes precedence: focused
suites and affected verifiers were run; unrelated suites, Redis transport tests,
Sonar and Compose deployment probes were not duplicated. No ESI operation or
container/startup behavior changed. Browser journeys use a production Nuxt build
with deterministic application API fixtures. Worker publication/failure behavior
uses the actual resource executor and named routines against ephemeral PostgreSQL;
this is not a live ESI or production deployment claim.

## Verification

Exact command groups and outcomes are recorded in the change's
`implementation-notes.md`; detailed local logs use `/tmp/eve-widget-*` and
`/tmp/eve-market-widget-*`. The focused evidence includes Market server/client
suites, API GraphQL/composition/organization tests, four PostgreSQL suites, UI/Nuxt
interaction tests, registry generation/checks, API/Nuxt typechecks, production build
and Chromium/Firefox role journeys. Local logs are not committed artifacts.

| Exact command / probe                                                                        | Result                           | Log / evidence                                                  |
| -------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------- |
| `corepack pnpm --filter @eve-space/market-server test`                                       | 133 passed                       | `/tmp/eve-widget-final-server.log`                              |
| `corepack pnpm --filter @eve-space/market-nuxt test`                                         | 43 passed                        | `/tmp/eve-widget-final-pure.log`                                |
| `corepack pnpm --filter @eve-space/api typecheck:local`                                      | Exit 0                           | `/tmp/eve-widget-final-api-types.log`                           |
| `corepack pnpm typecheck:nuxt:local`                                                         | Exit 0                           | `/tmp/eve-widget-final-nuxt-types.log`                          |
| `corepack pnpm graphql:check`                                                                | Exit 0                           | `/tmp/eve-widget-final-graphql-check.log`                       |
| `corepack pnpm registry:check`                                                               | Exit 0                           | `/tmp/eve-widget-final-registry-check.log`                      |
| `corepack pnpm exec tsx scripts/verify-esi-query-persistence.ts`                             | Exit 0                           | `/tmp/eve-widget-final-verify-esi-query-persistence.log`        |
| `corepack pnpm exec tsx scripts/verify-query-persistence-boundaries.ts`                      | Exit 0                           | `/tmp/eve-widget-final-verify-query-persistence-boundaries.log` |
| `corepack pnpm exec tsx scripts/verify-esi-gateway-boundaries.ts`                            | Exit 0                           | `/tmp/eve-widget-final-verify-esi-gateway-boundaries.log`       |
| `corepack pnpm exec node scripts/verify-esi-egress.mjs`                                      | Exit 0                           | `/tmp/eve-widget-final-esi-egress.log`                          |
| `corepack pnpm test:e2e:build`                                                               | Exit 0                           | `/tmp/eve-widget-final-browser-build.log`                       |
| `corepack pnpm test:e2e:built features/market/nuxt/test/market-widget-dashboard.e2e.test.ts` | SSR, Chromium and Firefox passed | `/tmp/eve-widget-final-browser-tests.log`                       |

## Browser module depth follow-up (2026-10-05)

The follow-up changes only browser owners and their tests. Lifecycle loading,
complete-view retention/acceptance, refresh coordination and local reconciliation
now belong to `useMarketWidgetData.ts`; named layout operations own bounded local
updates. Management mutations belong to `useMarketWidgetManagement.ts`, with
edit-start revisions, owner/organization binding, typed outcomes and one refresh of
each affected read on success. Read denials stay latched while recovery is partial;
only successful configuration and health reads reopen access. A newer default draft
survives completion of an older submitted draft.

Before quick-review corrections, the focused pure suites passed 9 tests, the three
Nuxt suites passed 23 tests, and the matching production SSR/Chromium/Firefox journey
passed 3 tests. After the review corrections, the affected layout suite passed 4
and dashboard/management Nuxt suites passed 21 tests; Market runtime typechecking
passed. These are new results, separate from the original server, PostgreSQL and
browser evidence above. Exact commands, regression failures, logs and the remaining
parent-owned matching verification are recorded in
`_bmad-output/plan-market-dashboard-depth.md`. Source tests prove unrestricted group
filter persistence without requests, newer-draft retention, and management data
remaining hidden after only one recovery verdict.

## Optional design opportunities

None required for this change.

## Selection-policy regression correction

The full API run exposed stale migration/fingerprint expectations, missing required
operation variables, and incorrect public classification for manager ranking and
preview operations. It also found two real selection-budget failures: fetching full
definitions for every library preset and selecting all metrics plus ancestry for
100 ranked rows in one operation.

The library now selects summary definitions. Each ranked result includes its full
matching definition and stored row count, with projections bounded to 25 rows per
request and offsets 0–99. Remaining pages use the first page's generation; the
browser checks resolved revision, definition, generation, counts and row uniqueness
before publishing a complete result. Direct market-group filtering uses the loaded
`groupId`. No display parameters enter these reads, and the 5,000-cost / 1,000-row
global selection limits remain unchanged.

| Checklist                      | Result | Evidence                                                                                                                                                                             |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUTH-01 / AUTH-02 / AUTH-03    | PASS   | Configured reads remain public and client-gated; ranking and preview operation tests expect protected admission.                                                                     |
| QUERY-01 / QUERY-04 / QUERY-05 | PASS   | Generation and offset identify transport pages; only complete matching snapshots enter the preset query cache. Generated contracts and actual composed-schema selection checks pass. |
| MOD-03 / MOD-05                | PASS   | Page projections receive no ranking, collection, ESI or scheduling capabilities. Four-page server regression asserts stored reads only.                                              |
| QUERY-03                       | PASS   | Browser regressions retain the previous complete view on changed generation/revision, truncated pages or transport failure.                                                          |

Verification: all 3,095 API tests, 30 affected Nuxt component tests, 9 pure widget
tests, 119 registry tests, and 3 matching production SSR/Chromium/Firefox journeys
pass. The final paging implementation passes the 13-test dashboard suite again.
GraphQL artifact drift checks, API/Nuxt types, affected lint and module boundaries
pass. Logs are `/tmp/eve-widget-followup-*`. No additional SQL or ESI changes were
needed for this correction.

## Conclusion

Compliant within the reviewed widget and management paths. Existing Overview,
gateway transport and unrelated private persistence flows are outside this review.

## Final browser module review evidence

The module-deepening follow-up completed its quick review with no remaining findings.
The final source passes 25 focused Nuxt/UI tests, 9 pure layout/presentation tests,
Market runtime typechecking and the four affected module/persistence boundary
checks. A matching production fixture build passes the SSR, Chromium and Firefox
widget journeys. Concurrent management rechecks share one pending request pair;
retained data stays hidden until both recovery reads succeed. Default publication
preserves edits made while its command is pending, and unrestricted local group
filters remain in stored layouts without additional requests.

Exact commands and outcomes are recorded in
`_bmad-output/plan-market-dashboard-depth.md`; final local logs use
`/tmp/eve-market-depth-final-*`. This follow-up changed browser modules only and
required no new ESI operation, server contract, SQL, worker or deployment checks.
