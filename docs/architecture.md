# Architecture

This document describes EVE Space's technical architecture, security boundaries, persistence,
runtime operations, and recovery model.

## Overview

The application is a pnpm workspace with a Nuxt frontend, a Hono API, a separate Node worker,
PostgreSQL, and dedicated Redis roles for durable queues and disposable caching. Pinia Colada manages
typed in-memory frontend queries, Reka UI provides accessible interface behavior, and
`@evespace/esi-client` owns ESI access in the API and worker.

The browser calls the API directly for authenticated requests. Credentials, EVE tokens, encryption,
session handling, and character ownership checks stay in the API and worker and never move into
Nuxt. The sections below document the detailed architecture and security decisions. Related design
records and operational guides live in [this directory](./).

## Service Boundaries

```text
Browser ----> Nuxt :3000
   |
   +--------> Hono API :8788 --------> PostgreSQL :5432
                    |  \------------> EVE SSO and ESI
                    |  \------------> Queue Redis :6379
                    |                  (durable coordination)
                    \---------------> Cache Redis :6380
                                       (disposable ESI values)

Nuxt (public SSR only) ---------------> Hono API :8788
Worker (no HTTP) --------------------> PostgreSQL / ESI / both Redis roles
```

The browser calls Hono directly with credentials for session and character-owned requests. Nuxt may call public endpoints such as status during SSR, but it does not proxy authenticated traffic, hold EVE credentials, or call `@evespace/esi-client`. The API and worker share server-only ESI, OAuth, character ownership, token encryption, session, and persistence behavior. Protected character routes load resources for an explicit owned character ID.

Nuxt constructs EVE Image Server URLs locally and lets browsers fetch those public assets directly. Image requests do not consume Hono or ESI API capacity.

The API exports its chained Hono `AppType`. Nuxt uses `hono/client` to build URLs, send authenticated requests, and infer success response types directly from route handlers. HTTP path and query inputs are validated with Zod before handlers run.

`@evespace/esi-client`, `@hono/zod-validator`, and the API share Zod 4. The SDK validates ESI wire responses, while Hono schemas validate this application's HTTP inputs; API response DTOs remain an intentional boundary rather than exposing ESI payloads directly.

The ESI client's generated contract exposes natural TypeScript symbols through `@evespace/esi-client/types` and matching Zod schemas through `@evespace/esi-client/zod`. Exactly `@hey-api/openapi-ts@0.99.0` produces those artifacts as private build-time tooling, not as a packaged SDK or client runtime. The repository continues to own the request serializer, executor, domain facade, operation registry, and EVE-specific runtime behavior.

Ordinary source generation and drift checking are deterministic and offline. They read the committed corrected `packages/esi-client/openapi/generated/esi-openapi.json` snapshot and generate in temporary workspaces before replacement or comparison. `generate:source:refresh` is the only networked path; it validates the upstream OpenAPI document, applies repository corrections, canonicalizes it, and records provenance before generation. Changes to the pinned generator must pass complete generation, semantic, and package validation.

## API Routes

System and module discovery:

- `GET /health` checks API and PostgreSQL availability.
- `GET /api/status` returns replica-local API, PostgreSQL, committed SDE projection build, Tranquility, queue, worker, outbox, and safe ESI resilience telemetry.
- `GET /api/modules` returns enabled module identities and the resolved shared shell navigation order. Installed module routes also mount below this prefix.

Application authentication and owned characters:

- `GET /auth/config`, `GET /auth/eve/start`, `GET /auth/eve/attach`, `GET /auth/eve/reauthorize/:characterId`, and `GET /auth/eve/callback` implement login, attachment, and exact-character reauthorization.
- `GET /auth/session` returns the application session; `POST /auth/logout` revokes it.
- `GET /api/me/characters` lists the user's attached character roster.
- `GET /api/me/characters/:characterId` returns the owned character's profile, location, ship, and skill-point summary.
- `PATCH /api/me/characters/:characterId/main` selects the account main; `DELETE /api/me/characters/:characterId` removes a non-main character.
- `GET /api/me/characters/:characterId/skills` overlays live progress onto the full published SDE skill catalogue. Each API process loads that catalogue once; restart all API processes after ingesting an SDE build that changes it.
- `GET /api/me/characters/:characterId/wallet` and `/wallet/transactions` return protected wallet data.
- `GET /api/me/characters/:characterId/history` returns corporation employment history.

Character mail:

- `GET|POST /api/me/characters/:characterId/mail` lists messages or sends mail.
- `GET|PUT|DELETE /api/me/characters/:characterId/mail/:mailId` reads, updates, or deletes a message.
- `/mail/labels` and `/mail/lists` expose label and mailing-list operations.
- `/mail/recipients/resolve`, `/mail/recipients/search`, and `/mail/cspa` support composition.

Authenticated public EVE records:

- `GET /api/characters/:characterId` returns a public EVE character profile.
- `GET /api/corporations/npc`, `GET /api/corporations/:corporationId`, and `GET /api/corporations/:corporationId/alliance-history` return public corporation data.

Deployment administration (an application session is also required):

- `/api/admin/setup`, `/login`, `/session`, and `/logout` manage the separate local administrator identity.
- Active deployment-administrator authority is bound through the installation singleton, independently of whether a managed EVE organization is currently configured.
- `PUT /api/admin/organization` changes the owning EVE corporation or alliance.
- `GET /api/admin/modules` and `PUT /api/admin/modules/:moduleId` read or change installed-module enablement.
- `GET|PUT /api/admin/shell-navigation-order` reads or rearranges deployment-wide shell navigation.

Organization membership and governance:

- `GET /api/organization/context` returns the caller's managed-organization, compliance, authority, and capability context.
- `GET /api/organization/compliance` returns only the caller's attached-character compliance details and remediation state.
- `GET /api/organization/roster-coverage` and `/exceptions` expose HR-scoped registration coverage and external-character exceptions.
- `/api/organization/roles`, `/registration-policy`, `/corporations/:corporationId/source`, `/groups`, and `/members/:userId/block` expose reasoned, audited organization-management operations to their required roles.
- `PUT /api/organization/owner-source` atomically replaces the designated owner character with a fresh complete source; it is a remediation operation and does not change the account main.
- `GET /api/organization/activities` aggregates enabled member-safe activity providers.
- `GET /auth/eve/claim-organization-owner/:characterId` starts the separate EVE-backed organization-owner verification flow.

Although character and corporation profile data originates from public ESI endpoints, the root Hono app requires an application session for `/api/characters/*` and `/api/corporations/*`. Every `/api/me/characters/:characterId/*` route additionally verifies character ownership before token or ESI access.

Installed module server packages run inside the existing API and worker processes; they are package
boundaries, not one service per module. Installation, runtime enablement, safe disablement, migration
failure, retained data, telemetry, and explicit removal are documented in
[`platform-module-foundation.md`](platform-module-foundation.md).

Module persistence is a generated operation seam rather than a SQL or transaction API. Each
contribution receives only its declared named methods. The host validates bounded JSON input and
output, constructs a fixed call to an attested module-schema SQL routine, and retains transaction,
timeout, cancellation, and failure ownership. Restricted runtime roles can execute only their exact
routines and have no direct relation privileges. API startup and worker readiness compare the same
whole-catalog fingerprint, operation attestations, live definitions, grants, and role authority
before admitting work.

## Core EVE Data Boundary

The machine-readable core-data coverage manifest inventories shared EVE capabilities independently
from executable module products. Existing core callers keep using focused character, universe, mail,
and other owning-domain interfaces; there is no internal generic data-product dispatcher. A product
exists only when the pure `@eve-space/core-data-contract` contract, one host-owned adapter, executable
catalog entry, coverage binding, and contribution-context policy agree.

Installed routes, resources, and activity providers declare products independently and receive only
their generated product-specific methods. The core-data subsystem points toward the pure contract and
canonical source interfaces, while platform capability construction points toward core data; core
data never imports platform orchestration or features. Mechanical verification also restricts reverse
imports to approved startup validation and platform capability construction.

`published-type-groups` is a bounded local public product. It validates and bounds requests before source
access, reads published rows and the committed SDE revision in one transaction, and performs no
network work. Coverage state alone grants no product access, ESI scope, scheduling, or storage.
Protected products are deferred until a separate accepted change defines a concrete consumer and
trusted target authorization. Product promotion and rollback requirements are documented in
[`platform-module-foundation.md`](platform-module-foundation.md).

## Security Decisions

- OAuth state is bound to an HttpOnly SameSite cookie, stored as a SHA-256 hash, consumed once, and bound server-side to login, attachment, exact-character reauthorization, organization-owner claim, or approved-transfer intent.
- Session bearer values are stored only as SHA-256 hashes.
- EVE access and refresh tokens are encrypted with AES-256-GCM.
- A successful refresh is first encrypted in a separate pending row bound to the character owner,
  lifecycle, and verified generation. The pending attempt blocks use of the predecessor and is
  promoted only after signed identity, owner, and scopes verify. Replacement authorization clears
  pending state under the same character lock; definitive rejection revokes without retrying the
  predecessor, while uncertain SSO failures leave pending credentials for recovery.
- Character-ID-scoped routes verify `(user_id, character_id)` ownership before reading or refreshing token material; unknown and non-owned IDs share the same response.
- Ordinary attachment rejects a character already attached to another EVE Space user without revealing the owning account. An explicit cross-user transfer instead requires an unexpired, unrevoked deployment-administrator approval bound to the source lifecycle and destination user, plus a destination-bound session and exact-character EVE SSO proof.
- JWT signature, expiration, issuer, and both required audiences are verified.
- EVE endpoints are discovered from the official OAuth metadata document.
- Refresh tokens never reach Nuxt or the browser.
- CORS allows credentials only from `WEB_ORIGIN`.
- Deployment-administrator authority grants no organization membership, HR, director, owner, or private organization-data access. It permits only the minimal source/destination identity and blocker preview needed for an explicit character transfer; this does not create a general character-lookup permission.
- Organization grants, compliance, groups, blocks, corporation sources, and roster observations are bound to the current organization version; changing the configured organization prevents old-version state from authorizing current access.
- Registration compliance, explicit application grants, EVE-derived Director sources, designated owner evidence, and designated corporation-operation sources remain separate policy planes. Compliance never grants elevated authority, and explicit grants are not represented as EVE evidence.
- Every character-backed authority fact is bound to its source character, ownership lifecycle, account, organization version, authorization generation, required scope, role-evidence revision, and absolute freshness deadline. Owner hashes remain server-only continuity inputs and never enter APIs, audits, telemetry, domain events, or queue payloads.
- Privilege-changing mutations require fresh authority. Degraded evidence permits only explicitly classified read continuity and source remediation; definitive lifecycle, owner, authorization, scope, affiliation, role, block, or organization-version failures invalidate without grace.
- Main-character selection is authority-neutral. Derived Director authority unions independently complete character sources, while owner and corporation sources require explicit replacement and queued work becomes obsolete when its immutable source identity no longer matches.
- Alliance-wide owner and derived Director authority is restricted to the executor corporation. A member-corporation Director can authorize only exact-corporation work through that corporation's designated source.
- Protected organization routes apply current compliance, role, group, and explicit-block decisions before module handlers or private data reads execute.
- Organization authority, exception, compliance, group, block, and entitlement decisions append immutable audit records without token or raw private ESI fields.
- Wallet responses use private browser caching and generation-bound server-side shared envelopes; token or scope generation changes invalidate warm private entries before they can be read.
- Expired wallet entries revalidate with ETag or Last-Modified and reuse data on `304`.
- Concurrent wallet requests are collapsed, and `429` plus low error-budget responses trigger cooldowns.

## Diagnostics And Process Lifecycle

Unexpected API, worker, command, readiness, and processing failures pass through the runtime diagnostic recorder. Each record has a fixed event name, a UUID correlation identifier, a bounded failure category, and only the context fields explicitly allowlisted for that event. Raw error messages, stacks, causes, arbitrary properties, headers, bodies, SQL, tokens, session bearers, encryption material, and private ESI values are never serialized. Known client outcomes retain their established response bodies and statuses; unexpected client responses remain generic.

API and worker shutdown are each coordinated by one memoized promise shared by signals, startup failures, and run-loop termination. The API stops HTTP admission and drains accepted requests, closes the ESI runtime after joining issued permit and cache-lease renewals and releases, then closes Cache Redis, coordination Redis, and PostgreSQL. The worker waits for startup settlement, stops BullMQ admission, drains or cancels active work through the worker platform, closes the ESI runtime, then closes both Redis roles and PostgreSQL. Every connection owner clears its retained shared reference after closure so repeated shutdown requests cannot close a resource twice.

`API_SHUTDOWN_TIMEOUT_MS` and `WORKER_SHUTDOWN_TIMEOUT_MS` bound the complete cleanup sequence and default to 30 seconds. A deadline records only the corresponding secret-safe timeout event, force-closes remaining HTTP or worker work, continues dependency cleanup, and sets an unsuccessful process exit status. Deployment termination grace must remain longer than these application deadlines.

## Frontend Accessibility

The application root owns the first-tab-stop skip link. Every layout exposes exactly one `main#main-content[tabindex='-1']`, and client navigation focuses it only when the represented route path changes; query-only and fragment-only changes preserve the initiating focus. `NuxtRouteAnnouncer` remains mounted at the root, and parent record pages combine loaded character or corporation identity with distinct child-route titles.

Shared focus styles use semantic theme tokens and respect reduced motion. Theme text and focus-ring token pairs are browser-tested against their rendered canvas, control, solid-surface, and raised-surface backgrounds. Informative images require contextual alternatives, decorative images use empty alternatives, and EVE images continue through `UiEveImage` with explicit intrinsic dimensions and caller-selected loading priority.

## Repository Quality Gates

Trusted CI runs formatting, lint and architecture verifiers, Knip, workspace typechecks, JavaScript and TypeScript suites, package validation, production builds, and integration coverage. Rust is pinned by `rust-toolchain.toml`; CI caches the `sde-ingest` workspace and requires `cargo fmt --check`, Clippy with warnings denied, and all ingester tests. Fork pull requests run non-secret quality checks but skip Sonar analysis. Trusted root and ESI analysis events fail explicitly when their separate Sonar token is absent.

## Database

`001_baseline.sql` creates the complete current core schema: users, one-to-many attached characters, encrypted per-character EVE tokens, intent-bound OAuth states, application and administrator sessions, deployment and module settings, transactional domain events, and SDE reference tables. Organization-owned tables include immutable organization epochs, managed corporations, corporation data sources and roster observations, account compliance and issues, character exceptions, role grants and authority evidence, custom groups, explicit member blocks, and a separately retained audit ledger. The migration runner maintains migration history, and a partial unique index prevents more than one main character per user. Migrations run automatically when the API container starts.

`001_baseline.sql` is the frozen root of core migration history. Core migrations run in the explicit manifest order declared by `api/src/db/migration-manifest.ts`; filesystem sorting is not an execution contract. Every file has one reviewed SHA-256 identity, and `.gitattributes` forces migration files to LF on every checkout. Each future migration must use a unique sequence greater than the current maximum and append its exact LF-byte identity at the manifest tail. Never insert, reorder, reuse a sequence, or edit an applied migration. `pnpm lint` rejects missing, extra, reordered, duplicate, non-tail, unfrozen, or modified migration files.

The migration runner supports a fresh database and an exact checksummed prefix of the current manifest only. Because the reset manifest contains only its root, prefix-resume tests append uniquely sequenced synthetic migrations to a test manifest; those test-only identities prove generic interrupted-prefix behavior without defining supported production history. Core content identities are part of the runner-created ledger from its first row; missing identity storage or a missing row identity is unsupported. A startup identity error reports only its category and migration name and runs no pending SQL. For a disk-content mismatch, restore the reviewed migration file rather than changing its manifest identity. A database created from a retired migration line, or carrying any unsupported, missing, or changed identity, has no compatibility path; preserve required diagnostic evidence and never fabricate a ledger row or checksum.

The approved destructive reset is permitted only for explicitly disposable database state. Stop the API and worker processes, then recreate PostgreSQL and durable Queue Redis from empty storage in the same maintenance window so no job from the retired database can execute against the baseline. Local Compose retains them in `postgres_data` and `queue_redis_data`; perform the approved reset with:

```bash
docker compose down --volumes
```

This command deletes both volumes. Do not use it for a database or queue that must be retained.

## Queue Redis Operations

Queue Redis is durable BullMQ storage, not a cache. Compose runs `redis:7.4.7-alpine` with AOF and `appendfsync always`, a `noeviction` policy, `QUEUE_REDIS_MAXMEMORY`, and the `queue_redis_data` volume. The healthcheck fails when usage reaches 90% of the configured limit, so alert on an unhealthy queue Redis service before writes are rejected.

Compose publishes Queue Redis to the local host at `QUEUE_REDIS_PORT` so a host-run worker can use the default `redis://localhost:6379` URL. Do not publish this port in production; use an authenticated private endpoint instead.

For production, pin the validated Redis image to an immutable digest, configure authentication, and require TLS whenever Redis traffic leaves a private host network. Set `QUEUE_REDIS_URL` to a `rediss://` URL for that topology; never put credentials in job payloads, logs, or source control.

Back up the AOF and Redis data volume on a schedule aligned with the recovery objective, test restores, and retain backups independently of container lifecycle. Queue retention and admission settings are documented in `.env.example`; tune the memory limit and high-water mark from measured load before production deployment.

The database migration generates and persists a random planner offset for each installation, so replicas share one value and independent installations do not converge on a constant default. Set `QUEUE_PLANNER_SCHEDULE_OFFSET_MS` only to override that persisted value, and give every worker replica in one deployment the same override. Planner-produced jobs also receive a random delay up to `QUEUE_PLANNER_INITIAL_DELAY_MAX_MS`; the worker rejects a configuration whose offset plus maximum delay reaches the next planner occurrence. This first-dispatch staggering is separate from retry backoff jitter.

Inspect only aggregate queue state through `GET /api/status`; it reports reachability, worker heartbeat, depth, lag, active/retrying/failed counts, planner and outbox pause states, scheduler state, and the latest sanitized relay outcome without Redis endpoints, keys, or payloads. The separate `eventRelay` section reports pending PostgreSQL event count and oldest age. The BullMQ job keyspace is versioned under `eve-space:v1`; change the version only with an explicit migration/recovery plan.

To retry failed derived diagnostics after addressing a dependency, use a private operator shell with BullMQ's `queue.retryJobs({ state: 'failed' })`. To cancel pending derived work, use `queue.remove(jobId)` for a specific waiting or delayed job, or `queue.drain(true)` only after stopping workers and producers. Do not use `obliterate` on a running queue.

For queue disaster recovery, stop API producers and workers, restore the Redis AOF/data volume, start queue Redis, then start workers and API. Derived jobs are reconstructed by their planners. Authoritative event jobs are reconstructed from retained PostgreSQL `domain_events` only through the guarded re-drive command below; restarting the worker automatically relays events that were never marked published but does not assume already-published work was lost. PostgreSQL remains authoritative; do not place EVE tokens, credentials, session bearers, encryption material, event payloads, or secrets in queue payloads, names, logs, or Redis keys.

## Cache Redis Operations

Cache Redis holds disposable ESI response envelopes and best-effort aggregate ESI telemetry. Compose runs `redis:7.4.7-alpine` with `CACHE_REDIS_MAXMEMORY`, `allkeys-lfu`, no AOF, no RDB snapshot, and no data volume. Eviction and complete loss are expected cache misses or telemetry gaps; they must never affect BullMQ jobs, cooldowns, leases, or PostgreSQL state. Alert when the cache Redis healthcheck reports memory use above 90% of the configured limit, then adjust capacity from observed hit rate and eviction pressure.

The 2026-09-06 private-envelope sizing sample warmed all 17 implemented read flows available to two fully scoped local-development characters. It produced a peak of 40 simultaneous private envelopes: serialized sizes were 400 B minimum, 539 B median, 195,369 B p95, and 196,287 B maximum; Redis `MEMORY USAGE` totaled 839,360 B. Asset pages and name batches accounted for the large upper tail. Scaling the measured aggregate to the four-character near-term traffic baseline, multiplying by 24 as a conservative hourly identity-churn allowance for the 24-hour retention window, and doubling for keys, allocator overhead, telemetry, and growth yields 80,578,560 B. Round that to a 128 MiB minimum and retain the 256 MiB `CACHE_REDIS_MAXMEMORY` operational target. Re-run the measurement after material attached-character or asset-page growth; do not infer payload contents from cache keys or export private envelope data.

For production, pin the validated Redis image to an immutable digest, require authentication, and require TLS whenever traffic leaves a private host network. Set `CACHE_REDIS_URL` to the authenticated `rediss://` endpoint; never log or commit its credentials. Do not back up the cache role. Cache-key namespace changes intentionally create a cold cache. Invalidate ESI values by rotating only the coordination sentinel, never by deleting BullMQ, cooldown, lease, or fence keys.

### Affiliation Capacity Fixture

The affiliation benchmark uses a disposable PostgreSQL database with 10,000 synthetic users, characters, and token rows. Half have unexpired sessions, half have expired sessions, and the fixture includes representative corporation and alliance IDs. No credentials or production character data are used. On 2026-08-24, PostgreSQL 17 selected a representative 1,000-ID due batch from 5,000 due characters in 0.165 ms and a worst-case 1,000-ID batch from 10,000 due characters in 0.463 ms using `characters_due_affiliation_check_idx`; the all-due run produces ten 1,000-ID batches.

Record the Compose image versions, cache capacity, queue capacity, active/inactive intervals, and query plans whenever this fixture is rerun. Real near-term due sets are smaller than this worst case because only SSO-authorized characters exist in `characters`; unsynchronized alliance members are not present yet.

ESI envelopes are namespaced by an envelope format version and a random coordination-controlled namespace epoch. Replicas revalidate that epoch on a bounded one-second interval and atomically converge on one replacement after coordination loss; Cache Redis eviction cannot roll it backward. Rotate the sentinel to invalidate all cached ESI values after a DTO or envelope change, but do not flush Queue Redis because it also owns BullMQ jobs, cooldowns, leases, and fencing identities. If Queue Redis is reset while Cache Redis survives, the missing sentinel creates a new epoch automatically. Expect a cold-cache period after that recovery: requests refill values under normal ESI concurrency and cooldown policies.

Envelope v3 stores the canonical representation version, validated application DTO, independent absolute `freshUntil`, `staleUntil`, and `retainUntil` deadlines, conditional validators, fence, and optional character principal plus token generation. Redis expiry follows retention only. Retained values may provide ETag or Last-Modified after their stale deadline, but their data is not normally servable; generation-bound private values are released only during an ESI outage or cooldown. Representation cache keys use envelope v3 and cache identity v4. The identity includes representation name, operation, normalized inputs, compatibility date, DTO version and applicable resource revision, but excludes credentials. Lease and fence keys retain their v2 coordination namespace. Durable cooldown and concurrency keys intentionally retain their v1 operational namespace so active windows survive this representation migration.

Review `api/src/esi-gateway/internal/operation-metadata.ts` against the EVE API Explorer before enabling or changing an operation. Record the review and resolved compatibility dates, operation ID, scope, cache behavior, and declared route group. Runtime `Expires` takes precedence over `Cache-Control: max-age`, followed by the recorded relative, exact daily-UTC, runtime-only, or no-value fallback. Do not add jitter to fixed daily boundaries or change `ESI_COMPATIBILITY_DATE` without advancing affected representation versions.

Queue Redis coordinates deployment-global legacy error-budget cooldowns, catalog-declared route-group `Retry-After` cooldowns, groupless operation/principal cooldowns, concurrency, leases, fences, resource revisions and mutation intents. Revision-sensitive mutations acknowledge durable intent before dispatch and finalize it independently of later caller cancellation. Pending intents disable affected cache reuse and publication across runtimes; settled intents can be repaired locally, while orphaned intents require [quiescent recovery](esi-gateway-invalidation.md). Cache Redis failure produces controlled misses and telemetry gaps; coordination failure disables shared reads and writes and falls back to conservative process-local concurrency and cooldown state. Neither failure permits bypassing PostgreSQL ownership, scope, or token-generation checks. Invalidate disposable values by rotating the cache namespace sentinel, never by flushing Queue Redis.

Low `X-Ratelimit-Remaining` activates a separate, expiring pacing slot for the catalog-declared group and ESI bucket identity (public source-IP traffic or the authenticated character). An observed group mismatch is counted as policy drift and its remaining value is ignored; the wire limit does not override the reviewed catalog maximum/window. The low-watermark safety margin is the lesser of the maximum and the greater of 10% rounded up or five tokens per configured operation-concurrency permit. Below five remaining tokens, probes are spaced by 60 seconds; otherwise the interval is five times the window divided by maximum tokens, clamped to 1–60 seconds. This leaves headroom for in-flight 4xx costs and other traffic sharing a public IP without claiming an exact floating-window reset. The atomic Queue Redis admission uses Redis time to check cooldown, pacing, and concurrency together. Pacing expires within the declared window of the last low observation. Repeated quota and planner probes read the next available slot without moving it. During coordination failure, bounded process-local state and reduced concurrency preserve observed deadlines; an overflowed local identity set defers unknown buckets until its latest omitted observation expires. A recovered shared read cannot discard a stricter unexpired local deadline.

A legacy error-budget `420` starts a global cooldown even without preceding low-budget headers: a positive reset of at most one hour supplies its duration, otherwise the 60-second fallback applies. A low `X-ESI-Error-Limit-Remain` on any response also starts that global cooldown; the originating non-420 outcome keeps its normal error classification. A route-group `429` instead uses its `Retry-After` for the declared group and principal (or the operation when groupless), ahead of proactive pacing. Quota responses (`420` and `429`) do not create a new pacing slot from their remaining-token headers. The originating 420 and subsequent denied attempts surface a typed quota outcome and retry time, rather than entering transient retry. Local cooldown state is updated before a shared write so failed coordination cannot immediately repeat an exhausted attempt. Neither pacing nor a low-remaining observation invents a token-reset deadline; `429` remains authoritative.

Each allowed ESI upstream attempt runs inside an API-internal Effect scope. Transport admission acquires one distributed or conservative local permit, supervised renewal runs serially at half the permit TTL, and ownership remains held until both response-body consumption and SDK metadata/cooldown observation settle. Caller cancellation or permit loss reaches the active fetch/body, while a renewal already issued to Redis is awaited before exactly-once local release. Cache hits and pre-egress rejection create no scope. Core reads, core mutations, and installed-module platform dispatch keep their Promise contracts and existing retry, stale, timeout, mutation-revision, and post-dispatch cancellation policies; Effect is not exposed to Nuxt, feature modules, or public declarations. Runtime close stops admission and drains these finalizers before process-owned Redis connections are closed.

`GET /api/status` exposes only aggregate cache and coordination reachability, global/public cooldown windows, cache-source counts, declared versus observed route groups, and per-operation upstream outcomes with resolved authorization and cache policy. Cooldown status is read from coordination Redis while lossy upstream outcomes are read from Cache Redis, so either side can remain observable when the other is unavailable. It never exposes Redis URLs, keys, principals, cached payloads, or credentials. A first failed dependency probe is `degraded`; three consecutive failed probes are `unavailable`. These states degrade status telemetry but do not make the API container healthcheck fail, because `/health` remains a local PostgreSQL probe.

### ESI Route-Group Baseline

`pnpm --filter @eve-space/api esi:rates` reports the most recently completed 15-minute measurement window. The best-effort measurement lives only in disposable Cache Redis. It stores aggregate request and weighted-token counters for every declared group plus non-enumerable HyperLogLog cardinality fed with locally hashed principals for character-scoped groups. Reports compare per-character averages for private groups and total deployment use for public groups against documented capacity. It is not admission state and cache loss may discard it.

The 2026-08-25 06:00-06:15 UTC local-development sample covered four distinct characters. Average weighted use per character was 6.25 of 150 tokens for `char-wallet` (4.1667%), 7.5 of 600 for `char-detail` (1.25%), and 14.5 of 1,200 for `char-location` (1.2083%). Operation averages were 5 wallet-balance requests, 6.25 skills requests, 6 location requests, and 6 ship requests per character; wallet transactions made no upstream request during the sample. No active call site approached its documented route-group limit. Low-remaining pacing protects against bursts and shared public-IP traffic without maintaining a predictive token ledger; repeat the measurement after material traffic, polling, or attached-character growth.

Affiliation refresh is derived work. Inspect `services.queue.depth`, `oldestWaitingAgeSeconds`, `plannerPaused`, and `latestAffiliationPlannerOutcome` in `/api/status` to distinguish a normal idle planner from cooldown, admission, coalescing, or failed planning. The planner reconstructs due batches from PostgreSQL after queue loss, so do not manually recreate jobs or put character credentials in a queue payload.

## Transactional Domain Events

Material changes to EVE Space's local EVE SSO projection append a versioned event in the same PostgreSQL transaction. Version 1 currently covers character attachment, character detachment, main-character change, and material ESI scope-set change. Login sessions, logout, unchanged reauthorization, routine token rotation, and transient ESI authorization errors do not create domain events.

The worker runs a skip-overlap outbox relay every five seconds by default. It claims bounded PostgreSQL batches without holding a transaction across Redis I/O, validates each row independently, publishes only `{ eventId }` with a deterministic BullMQ job ID, and acknowledges publication by claim token. An incompatible stored event records a sanitized `invalid-event` failure without blocking valid companions. A crash before enqueue leaves an expiring claim; a crash after enqueue but before acknowledgement retries the same logical job identity. This is at-least-once transport, not exactly-once external delivery. Consumers must persist effects by event ID or recompute a convergent result from current authoritative state.

Unpublished and claimed rows are never removed by age-based retention. Published rows remain available for queue-loss recovery for `DOMAIN_EVENT_PUBLISHED_RETENTION_DAYS`, which defaults to 30 days. Keep every parser for a payload version until all rows using it have left that horizon. Queue completed/failed history is a separate operational retention policy.

Inspect a recovery range without changing it:

```bash
pnpm --filter @eve-space/api outbox:redrive -- \
  --from 2026-08-01T00:00:00Z \
  --to 2026-08-02T00:00:00Z \
  --time-field publication \
  --limit 1000 \
  --dry-run
```

After operators have stopped producers and workers and confirmed that queue data was intentionally lost or discarded, remove `--dry-run` and add `--confirm-queue-discard`. Before changing PostgreSQL, the command verifies that BullMQ has no retained job under any selected event's deterministic ID; unrelated scheduled jobs do not block recovery. The command reopens the original event IDs and starts their pending-age clock at re-drive; it does not create new event occurrences or bypass consumer idempotency. Repeat bounded ranges until the dry-run count reaches zero, then start the worker.

### Outbox operator exercise

Run this only against disposable local Compose queue data. It preserves PostgreSQL but deliberately exercises queue-loss handling.

1. Start the API and queue, but stop the worker with `docker compose stop worker`.
2. Through the normal UI or authenticated API, attach a character, detach a non-main character, change main character, or materially change scopes.
3. Call `curl --silent http://localhost:8788/api/status` and verify `services.eventRelay.pendingCount` increased without any event payload appearing.
4. Start the worker with `docker compose up -d --no-build worker`; within the configured lag window, verify the pending count drains and the relay outcome is successful.
5. Exercise the enqueue-success/acknowledgement-failure boundary against real Redis with `pnpm --filter @eve-space/api exec vitest run --config vitest.redis.config.ts tests/integration/redis/worker-platform.test.ts -t "deduplicates concurrent event relay and retries enqueue-success acknowledgement failure"`.
6. With a genuine previous API image and at least one retained event, run the guarded rollback exercise below. It snapshots PostgreSQL recovery, clears only Queue Redis, reopens published events under their original IDs, and verifies worker/API health.

After any interrupted test run, confirm no orphaned Vitest forks or Testcontainers remain before repeating the exercise.

### Rollback verification

`scripts/verify-worker-rollback.sh` is a guarded local-Compose rollback exercise. It requires an already available, previously deployed API image and at least one retained PostgreSQL event. Before deliberately flushing the dedicated queue Redis database, it verifies every authoritative job declares outbox recovery and snapshots the event recovery rows. It confirms that snapshot survives queue discard, verifies selected BullMQ identities are absent, reopens retained published events under their original IDs, restores the current API and worker, waits for the PostgreSQL backlog to drain, and checks worker/API health.

Run it only against disposable local Compose data:

```bash
EVE_SPACE_PREVIOUS_API_IMAGE=registry.example/eve-space-api:previous \
EVE_SPACE_CONFIRM_QUEUE_DISCARD=1 \
./scripts/verify-worker-rollback.sh
```

Do not run it without a real previous image. It intentionally refuses to infer or fabricate one.

## Static Universe data

The API and worker default to ESI `2026-11-19`. Character views combine authorized live ESI observations with labels and static facts from the committed PostgreSQL SDE projection. See the [compatibility review and rollout](esi-compatibility-2026-11-19.md).
