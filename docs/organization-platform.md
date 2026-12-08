# Organization Platform

## Product And Policy Boundary

EVE Space governs one configured corporation or alliance while delivering capabilities through
individually authorized characters. A corporation deployment manages that corporation. An alliance
deployment manages the corporations returned by the current alliance-corporations collection.

Organizations may require each member to disclose and attach every character. Compliance evaluates
every attached character, its required scopes, fresh affiliation, and any explicit audited exception.
This is a disclosure policy, not an account-discovery guarantee. EVE SSO authorizes one selected
character at a time and provides no supported complete account roster, so EVE Space cannot discover
all of a person's characters or prove that no undisclosed character exists.

Alliance roster coverage is corporation-scoped. Public alliance membership identifies corporation
IDs, but each corporation's private member roster requires an eligible token character from that
corporation with `esi-corporations.read_corporation_membership.v1`. Missing, stale, or unauthorized
corporation coverage remains explicit and is never presented as an empty or complete roster.

Managed-organization identity, versioned compliance, roles, groups, blocks, audit, and authorization
middleware are core because they protect every installed module. Organization activity collection,
snapshot storage, activity providers, and detail pages belong to an installed module. The local
deployment administrator controls deployment settings and module enablement but receives no private
organization permission from that authority.

### Authority Policy Planes

Core policy keeps five facts separate and composes them only for a declared operation:

1. Account registration evaluates every attached character for disclosure, scope, affiliation, and
   exception policy. Compliance grants membership access, never elevated authority.
2. Explicit application grants record an audited owner decision for HR or Director authority. They
   remain independent from EVE-derived evidence.
3. Derived Director sources evaluate every current character lifecycle independently. A qualifying
   character must satisfy the complete affiliation, authorization generation, required scope, role,
   organization-version, freshness, and block predicate; partial facts from different characters are
   never combined.
4. Organization-owner evidence is bound to one designated character lifecycle. Replacement is an
   explicit, audited remediation operation and never follows the display main automatically.
5. Corporation operation sources are selected per managed corporation and remain bound to that exact
   corporation, character lifecycle, authorization generation, and evidence revision. Collection work
   never substitutes another eligible character.

The selected main character is display and explicitly main-scoped feature state only. Changing it has
no effect on compliance, explicit grants, derived authority, owner evidence, or corporation sources.

In an alliance deployment, global owner and derived Director authority require a complete source in
the executor corporation. A Director in another member corporation may back only that corporation's
explicitly selected resource source; it does not gain alliance-wide Director authority.

Fresh evidence may authorize privilege-changing mutations. Degraded evidence is bounded by the
original successful observation and may support only declared read continuity and source remediation.
Invalid evidence grants nothing. A transient ESI, SSO, quota, or executor-discovery failure may enter
degraded state, but confirmed lifecycle, owner, authorization, scope, affiliation, role, block, or
organization-version failure invalidates immediately.

### Corporation-Role Evidence

The character subsystem owns one current PostgreSQL role observation per demanded source binding:
organization version, account, character lifecycle, affiliation period, authority corporation, and
authorization generation. The observation records the canonical `roles`, `roles_at_base`,
`roles_at_hq`, and `roles_at_other` sets in a private content table, an opaque random revision that
changes only for semantic or binding changes, and validated, fresh, degraded, next-refresh, and
last-applied sequence metadata. Owner, derived-Director, and corporation-source records store only
the opaque revision they were projected from; raw roles never reach modules, routes, jobs, events,
audits, telemetry, or logs, and the character dependency verifier rejects other references to the
content table.

- The affiliation period rotates in PostgreSQL whenever the observed corporation or alliance changes
  and stays stable across unchanged revalidation. Role cache identity includes it, so a warm response
  from a previous corporation can never become evidence for the current one.
- Every attempt that can persist a success or failure first allocates a database sequence. Outcomes
  apply only when newer than every sequence already applied for that character; lifecycle,
  authorization, and organization invalidations allocate their own sequence and leave a content-free
  tombstone.
- Authorization, source eligibility, queued corporation execution, and materialization compare the
  source's lifecycle, affiliation period, organization version, corporation, authorization
  generation, scope, and revision with the current observation and evaluate its deadlines by clock.
  A mismatched projection fails closed before asynchronous repair runs.
- Scope-preserving access-token refresh carries the generation forward in place. Scope changes,
  revocation, reauthorization, detachment, and transfer invalidate the binding.
- Refresh demand is the union of claimed owner sources, registered corporation sources, and
  derived-Director candidates while that policy is enabled. Owner claims, owner-source replacement,
  and corporation-source registration or replacement observe roles under an explicit bootstrap
  intent and commit that evidence only together with the mutation.
- Normal revalidation is scheduled at the ESI freshness boundary, one hour by default. The planner
  admits work up to 20 minutes ahead as a delayed job that cannot run before the persisted due time.
  Transient failures retry no sooner than five minutes or any later provider cooldown.
- Fresh evidence ends at the earliest of the ESI boundary, affiliation freshness, executor freshness
  for owner and derived authority, and the configured authority-evidence duration. After that,
  transient failure degrades evidence until the fixed stale-evidence grace deadline, one hour by
  default. Degraded evidence supports only declared read continuity and source remediation; new
  authority, governance mutation, source registration or replacement, external synchronization,
  role-gated collection, and materialization require fresh evidence.
- A fresh successful response is the only input that confirms a gain or loss, and an empty response
  is valid negative evidence. Accepted changes append `character.corporation-roles-changed` or
  `character.corporation-role-loss-confirmed` in the same transaction with only identities, the
  affiliation period, and previous and current opaque revisions. Convergent handlers recompute from
  current evidence.
- `/api/status` reports only aggregate pending, fresh, degraded, invalid, legacy, and overdue counts.

### Rule-Managed Organization Groups

Core supports three separate group-management modes. Ordinary `manual` groups retain owner/reviewer
assignment rules; `compliance` groups follow only `core.registration`; `rule` groups are always
restricted and cannot be assigned or revoked by hand, even by an owner. Modules publish exact
permission identities and non-authoritative suggested profiles; they do not choose eligibility or
write group assignments.

A current, fresh organization owner may configure one condition per automatic group under
**Organization access > Rule-managed groups** or through `/api/organization/group-rules`. Supported
conditions are current registration compliance, the current Director audience, and one reviewed
global EVE role predicate: `Director`, `Accountant`, or `Factory_Manager` from `roles`. Base, HQ, and
other location roles are not selectable. The owner deliberately chooses existing permission bundles;
no EVE role automatically maps to a permission or elevated application role. The Director audience
accepts either an independently complete EVE-derived Director source or a current explicit Director
grant. An explicit grant remains independent if EVE evidence is lost; group permission alone never
bypasses a route's separate Director or reviewer requirement.

Preview a proposed rule against an in-scope account before enabling it. Preview reports a safe
eligibility outcome and paged permission identities without granting access. For an alliance, an
organization-wide EVE role must belong to the currently observed executor corporation. Core keeps
that public executor identity with an opaque revision and absolute freshness deadline; missing,
changed, stale, or unavailable executor evidence cannot grant the rule. Character scope, ownership
lifecycle, affiliation period, role revision, organization version, and deadlines are checked again
when permission is used. Stale or degraded role evidence grants no rule-backed continuity. Current
blocks override all retained assignments.

Rule creation, update, bundle change, and disablement advance the rule revision. Old assignments
stop authorizing immediately; affected accounts are reconverged transactionally for material source
changes, while broad changes backfill in bounded PostgreSQL-backed pages. The worker reconstructs
role, executor, and group work after queue loss. Audit records rule versions, content-free source
revisions and deadlines, and every resulting permission identity in normalized append-only rows.
Use the paged rule-audit permissions endpoint to inspect a large decision rather than treating the
legacy audit summary array as the complete result. Neither audit nor jobs contain raw EVE roles.

Deploy ordered migrations `010_rule_managed_organization_groups.sql` through
`014_sensitive_access_audit_context.sql` with the matching API and worker; installation creates no
automatic rules. Enable one reviewed group first, verify preview, freshness, block override,
backfill, and audits, then expand. To roll back the feature, disable rules through current owner
authority and allow bounded reconciliation to revoke their assignments. Preserve the rule and audit
tables and their historical organization versions. A previous binary that does not understand the
`rule` assignment and audit source cannot safely consume the newer schema; do not revert that binary
over pending rule work or reverse applied migrations.

## Local Organization Fixture

The organization fixture is a one-shot development aid for exercising member, HR, director, owner,
corporation-source, compliance-group, and organization-activity behavior through production services.
It creates synthetic identities and encrypted synthetic EVE tokens; it does not call ESI or bypass
authorization. The deployment administrator login is `fixture-admin@example.test` with password
`eve-space-fixture`, and the attached character is `Fixture Director` (`90000001`).

Use a new disposable PostgreSQL database whose name is `eve_space_fixture` or starts with
`eve_space_fixture_`. Stop every API and worker process that points at that database before seeding,
and keep the worker disabled until seeding completes. Create the database with the same local role as
the normal development database, then run from the repository root:

```bash
NODE_ENV=development \
DATABASE_URL='postgres://eve_space:<local-password>@127.0.0.1:5432/eve_space_fixture' \
pnpm dev:fixture:organization -- \
  --confirm-database=eve_space_fixture \
  --session-handoff=/tmp/eve-space-fixture-session.html
```

Replace `<local-password>` locally; do not place it in documentation, shell output, or source control.
The command rebuilds server-module dependencies, verifies `NODE_ENV=development`, requires a loopback
PostgreSQL host, compares the connected database with the exact confirmation argument, applies startup
migrations, and refuses any database containing application or fixture state. It prints only the
synthetic organization IDs, resource count, and handoff-file path. The mode-`0600` handoff file holds
the application session bearer without printing it or placing it in a request URL.

After seeding, point a development-only API at the fixture database, open the handoff file in a browser,
and select **Sign in as Fixture Director**. The form posts the bearer in the request body to the
development-only session-cookie exchange and redirects to the UI with the normal HttpOnly session
cookie. Delete the handoff file immediately after signing in. Start the worker only if queue-backed
behavior is required. Never change the normal shared `.env` to the fixture URL while other processes
are running. Drop the entire fixture database when testing is complete; fixtures are not updated,
reset, or reused.

## ESI Operation Review

The [November compatibility review](esi-compatibility-2026-11-19.md) rechecked the operations below against the `2026-11-19` contract. The retained operation paths, request and response schemas, scopes, role predicates, cache declarations, and rate groups agree with the previously reviewed contract.

Re-reviewed against the EVE API Explorer and its official OpenAPI document on 2026-09-07 using requested and resolved
`X-Compatibility-Date: 2026-08-18`, `X-Tenant: tranquility`, and `@evespace/esi-client` 3.0.1. Every
listed operation supports `ETag`/`If-None-Match` and `Last-Modified`/`If-Modified-Since`. Runtime
`Expires` and `Cache-Control` remain authoritative over the documented fallback. Event-based entries
without a client TTL use runtime metadata only.

| Use                                  | ESI operation and route                                                                                                                | Authorization                                                                                  | Minimum compatibility | Cache fallback            | Rate group                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------- | ------------------------- | --------------------------------- |
| Alliance corporations                | `GetAlliancesAllianceIdCorporations`, `GET /alliances/{alliance_id}/corporations`                                                      | Public                                                                                         | `2020-01-01`          | 3600 seconds              | Legacy only; no declared group    |
| Corporation roster                   | `GetCorporationsCorporationIdMembers`, `GET /corporations/{corporation_id}/members`                                                    | `esi-corporations.read_corporation_membership.v1`; token character belongs to that corporation | `2020-01-01`          | 3600 seconds              | `corp-member`, 300/15m            |
| Character corporation roles          | `GetCharactersCharacterIdRoles`, `GET /characters/{character_id}/roles`                                                                | `esi-characters.read_corporation_roles.v1`                                                     | `2020-01-01`          | 3600 seconds              | `char-detail`, 600/15m            |
| Corporation project list             | `GetCorporationsProjectsListing`, `GET /corporations/{corporation_id}/projects`                                                        | `esi-corporations.read_projects.v1`                                                            | `2025-08-26`          | Event-based, runtime only | `corp-project`, 600/15m           |
| Corporation project detail           | `GetCorporationsProjectsDetail`, `GET /corporations/{corporation_id}/projects/{project_id}`                                            | `esi-corporations.read_projects.v1`                                                            | `2025-08-26`          | Event-based, 60 seconds   | `corp-project`, 600/15m           |
| Project contributors                 | `GetCorporationsProjectsContributors`, `GET /corporations/{corporation_id}/projects/{project_id}/contributors`                         | `esi-corporations.read_projects.v1`; `Project_Manager` role                                    | `2025-08-26`          | Event-based, runtime only | `corp-project`, 600/15m           |
| Exact-character project contribution | `GetCorporationsProjectsContribution`, `GET /corporations/{corporation_id}/projects/{project_id}/contribution/{character_id}`          | `esi-corporations.read_projects.v1`; exact eligible character                                  | `2025-08-26`          | Event-based, 60 seconds   | `corp-project`, 600/15m           |
| Public freelance jobs                | `GetFreelanceJobsListing`, `GET /freelance-jobs`                                                                                       | Public                                                                                         | `2025-12-16`          | Event-based, runtime only | `freelance-job`, 12000/15m        |
| Freelance job detail                 | `GetFreelanceJobsDetail`, `GET /freelance-jobs/{job_id}`                                                                               | Public unless the job ACL requires a participant or owning-corporation manager                 | `2025-12-16`          | Event-based, 60 seconds   | `freelance-job`, 12000/15m        |
| Corporation freelance jobs           | `GetCorporationsFreelanceJobsListing`, `GET /corporations/{corporation_id}/freelance-jobs`                                             | `esi-corporations.read_freelance_jobs.v1`; `Project_Manager` role                              | `2025-12-16`          | Event-based, runtime only | `corp-freelance-job`, 300/15m     |
| Corporation freelance participants   | `GetCorporationsFreelanceJobsParticipants`, `GET /corporations/{corporation_id}/freelance-jobs/{job_id}/participants`                  | `esi-corporations.read_freelance_jobs.v1`; `Project_Manager` role                              | `2025-12-16`          | Event-based, runtime only | `corp-freelance-job`, 300/15m     |
| Character freelance jobs             | `GetCharactersFreelanceJobsListing`, `GET /characters/{character_id}/freelance-jobs`                                                   | `esi-characters.read_freelance_jobs.v1`                                                        | `2025-12-16`          | Event-based, 60 seconds   | `char-freelance-job`, 300/15m     |
| Character freelance participation    | `GetCharactersFreelanceJobsParticipation`, `GET /characters/{character_id}/freelance-jobs/{job_id}/participation`                      | `esi-characters.read_freelance_jobs.v1`                                                        | `2025-12-16`          | Event-based, 60 seconds   | `char-freelance-job`, 300/15m     |
| Military campaigns                   | `GetMilitaryCampaignsListing`, `GET /military-campaigns`                                                                               | Public                                                                                         | `2026-08-04`          | Event-based, 60 seconds   | `military-campaign`, 300/15m      |
| Military campaign detail             | `GetMilitaryCampaignsDetail`, `GET /military-campaigns/{campaign_id}`                                                                  | Public                                                                                         | `2026-08-04`          | Event-based, 60 seconds   | `military-campaign`, 300/15m      |
| Campaign objectives                  | `GetMilitaryCampaignsObjectivesListing`, `GET /military-campaigns/{campaign_id}/objectives`                                            | Public                                                                                         | `2026-08-04`          | Event-based, 60 seconds   | `military-campaign`, 300/15m      |
| Campaign objective detail            | `GetMilitaryCampaignsObjectivesDetail`, `GET /military-campaigns/{campaign_id}/objectives/{objective_id}`                              | Public                                                                                         | `2026-08-04`          | Event-based, 60 seconds   | `military-campaign`, 300/15m      |
| Character campaign objectives        | `GetCharactersMilitaryCampaignsObjectivesListing`, `GET /characters/{character_id}/military-campaigns/objectives`                      | `esi.activity.char:read`                                                                       | `2026-08-04`          | Event-based, 60 seconds   | `char-military-campaign`, 150/15m |
| Character objective participation    | `GetCharactersMilitaryCampaignsObjectivesParticipation`, `GET /characters/{character_id}/military-campaigns/objectives/{objective_id}` | `esi.activity.char:read`                                                                       | `2026-08-04`          | Event-based, 60 seconds   | `char-military-campaign`, 150/15m |

Project lists/contributors, public and corporation freelance lists/participants, public objective lists,
and character objective lists use opaque `before`/`after` cursors with limits from 10 to 100. Initial
collection pages backward with `before` and retains the initial `after` cursor for incremental work.
Do not infer ordering or construct cursor values.

The corporation-source `Project_Manager` requirements above are additional EVE authorization
conditions, not EVE Space organization roles. Each private character or corporation request uses the
exact registered data-source or selected owned character; another attached character's token or scope
must never be substituted.

Installed operations preserve generated request subjects and exact OAuth scope separately from
credential binding. The shared corporation project-list operation therefore uses an owned character's
current corporation for character projects and the exact managed source for corporation projects.
Corporation freelance jobs additionally require fresh source-bound `Project_Manager` evidence;
stale/degraded evidence is unavailable rather than proof of role loss. Source, affiliation, token,
scope, requirement, and semantic role-revision changes obsolete in-flight work. Queue entries remain
reconciliation requests with stable identities only. Managed-corporation checkpoints persist a
versioned opaque authority binding, retain a positive storage revision across mismatches, and use an
incomplete no-ESI reset to prune old-authority snapshots before fresh collection. Reset-only empty
retention sets are removed before new snapshots are promoted under the transactional fence.

## Pre-Release Rollout

1. Back up PostgreSQL and the dedicated Queue Redis AOF, verify restore procedures, and record the
   current application image. Do not treat Cache Redis as authoritative data.
2. Deploy the new API and worker so core and installed-module migrations complete, but leave the
   organization-activity module disabled and do not tighten registration policy yet.
3. Confirm the configured corporation or alliance and its current organization version. A correction
   creates a new version; grants, compliance, sources, and observations from the previous version
   cannot authorize the corrected organization.
4. Attach or reauthorize an eligible character with
   `esi-characters.read_corporation_roles.v1`, then complete the separate EVE-backed owner claim.
   Deployment-administrator access is not a substitute for this claim.
5. For a corporation deployment, register one eligible corporation source. For an alliance, register
   a separate eligible source in every managed corporation whose private roster or corporation
   resources must be covered.
6. Wait for fresh managed-corporation, source, and roster collection state. Treat missing, pending,
   stale, or unauthorized coverage as incomplete; never infer an empty corporation roster.
7. Grant HR/director access and configure groups only after owner authority is current. Review the
   resulting immutable audit entries before broadening access.
8. Apply the intended registration scopes and remediation windows. Verify existing accounts converge
   to the expected pending, compliant, review-required, or suspended state before enabling dependent
   services.
9. Enable organization activity, verify member-safe activity and exact-character participation, then
   monitor `/api/status`, queue age, collection freshness, compliance transitions, and provider
   degradation through the rollout window.

### Corporation-Role Evidence Rollout

Deploy migration `009_corporation_role_observations.sql` with the matching API and worker together.
The migration creates no synthetic role content. It marks each owner, derived-Director, or
corporation source that was fresh at migration with its original deadline and captured binding. Such
a source keeps exactly its prior behavior only while no observation has been accepted for that
binding, the binding and role outcome are unchanged, and that deadline is in the future. The first
accepted observation, a strict failure, any binding change, or the deadline ends the exception; a
trigger rejects creating, extending, or copying it. Every demanded binding without evidence is due
immediately, and new claims or source mutations always require a current observation.

Watch `corporationRoleEvidence` in `/api/status` until `legacy` reaches zero, `pending` drains, and
`overdue` stays at zero. A legacy source that has not observed by its original deadline fails closed;
reauthorize or replace it rather than extending it.

### Authority Operations

- Inspect the administration source ledger before changing policy or delegated access. Confirm the
  source type, character, lifecycle, freshness deadline, degraded deadline, and safe failure class.
- Reauthorize the exact designated character when its authorization generation or required scope is
  obsolete. Do not attach or select another character as an implicit replacement.
- Use owner-source replacement only with a fresh, complete replacement character owned by the same
  user. The operation atomically makes the old source historical and records the new source; changing
  display main is unrelated.
- Replace a corporation source explicitly for the exact managed corporation. In alliance deployments,
  repeat this independently for each corporation that needs private roster or resource coverage.
- Treat `ORGANIZATION_AUTHORITY_DEGRADED` as a read-continuity/remediation condition and
  `ORGANIZATION_AUTHORITY_SOURCE_INVALID` as a hard denial. Do not retry privilege expansion until a
  fresh source exists.
- Queued source work carries organization version, lifecycle, authorization generation, and evidence
  revision. A superseded result is expected after replacement or reauthorization and must not be
  replayed under a newer source.
- Corporation-role work is one derived `corporation-role-observation` job per lifecycle, affiliation
  period, and expected revision. Losing the queue is harmless because the planner reconstructs due
  work from PostgreSQL on its next pass.

## Rollback

- Disable organization activity through module settings first. This removes its routes, providers,
  pages, and collection eligibility without deleting its schema, snapshots, checkpoints, or migration
  ledger.
- If registration enforcement must be relaxed, use a currently verified organization owner to restore
  the previous required scopes and remediation windows. The suspended-owner recovery path may repair a
  policy the verified owner can satisfy; deployment administration still cannot bypass organization
  authority.
- Revoke or pause dependent service gates independently when their entitlement is withdrawn. Do not
  delete attached characters or EVE tokens to roll back an organization policy.
- Preserve organization audit history, domain events, compliance history, roster observations,
  corporation-source history, module storage, and character authorization generations. Do not run
  `docker compose down --volumes` or reverse applied migrations.
- Rolling back to a prior application image is valid only when that image accepts the current additive
  schema and domain-event versions. Otherwise keep the current API/worker and disable the affected
  feature or policy gate.
- To roll back corporation-role evidence, first stop new API mutations and the role planner, leave the
  additive observation tables intact, and let the current worker drain pending
  `character.corporation-role*` events. Only then restore the previous API and worker; their source
  rows and deadlines remain readable. After the legacy window has passed, affected authority may need
  EVE revalidation because raw roles are never reconstructed from provenance.
- Changing back to a previous corporation or alliance creates another organization version. Re-claim
  owner authority and register fresh corporation sources; never reactivate grants or observations from
  an older version.

## Rollout Verification

Record the application revision, organization version, UTC timestamp, and operator for each
deployment verification. The 2026-09-08 local Compose verification rebuilt all five services and
confirmed healthy API, worker, PostgreSQL, Cache Redis, and Queue Redis dependencies. Representative
live probes returned `200` for `/api/status`, canonical `400` validation for a malformed public type
identifier, and `401` before protected organization and character handlers.

The matching focused PostgreSQL and route suites verify owner claim, managed-corporation convergence,
corporation-source coverage, compliant member access, fresh-violation suspension, bounded stale-ESI
grace and recovery, organization-version invalidation, non-owned character isolation, HR/director
authorization, deployment-only administrator refusal, missing-scope responses, and disabled-module
behavior. Run the authoritative full suites before release:

```bash
pnpm --filter @eve-space/api test:coverage
pnpm --filter @eve-space/api test:redis
pnpm test:postgres
pnpm test:modules:coverage
pnpm test:module-conformance
```

Runtime sampling must report only counts or classifications rather than dumping payloads. Check API
and worker logs, Queue Redis job fields, PostgreSQL domain-event payloads and organization audit text,
browser private-query cleanup, and status telemetry for credential markers. Investigate any match in a
restricted environment without copying the value into tickets, logs, or chat.
