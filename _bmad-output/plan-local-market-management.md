---
title: Local Market widget management
type: feature
ticket: ''
created: '2026-10-05'
status: built
baseline_revision: c164f46e66406ce3ffd9bbe5c443eb35d1d28551
route: oneshot
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - /Users/ms/code/eve-space/docs/agent-code-standards.md
  - /Users/ms/code/eve-space/docs/agent-verification.md
---

<frozen-after-approval reason="human-owned intent">

## Intent

The user explicitly requested a local development override after owner-granted access could not admit their suspended account. Enable the exact signed-in user to manage public Market widget configuration without changing organization compliance, role grants, private data admission, or EVE evidence. Then create and publish PLEX watch through the existing authenticated audited routes and show it in the user's running Chrome.

Only an explicit UUID setting in development with loopback web/callback URLs may activate the override. Retain login, member blocks, installed module enablement, current organization version, live session rechecks, input validation, optimistic revisions, and atomic configuration audit. Mark overridden writes as development overrides. Keep the normal production path and all other module permissions intact. Expose a separate live metadata flag so the frontend can admit this management screen without presenting the account as compliant.

</frozen-after-approval>

## Implementation Notes

The direct route needs approximately 100 production lines across existing admission, identity and audit seams plus one focused helper. Use the oneshot route. Existing staged feature changes are the user's authorized ongoing work; preserve them and do not commit or stage unrelated work. User authorization covers implementing, enabling and using the override. Compose activation must bind the API host port to loopback and leave worker configuration unchanged.

Implemented the explicit UUID setting, startup development/loopback validation, focused organization-owned admission helper, separate live metadata flag, Market-only UI gate, and configuration audit provenance. No membership, role grant, EVE evidence or application session was fabricated. Compose configuration resolves to development API on `127.0.0.1:8788`, with the worker in production and its override empty.

Focused API checks passed (195 tests), management UI checks passed (15 tests), PostgreSQL atomic audit checks passed (6 tests), API/Nuxt local typechecks and affected lint passed. Organization, platform and Nuxt boundary checks passed. Two new test assertions were corrected to use the existing nested admission-error DTO and the real persisted revision.

The rebuilt API is healthy on loopback; the existing worker is healthy. Live Chrome probes confirm authenticated management 200, anonymous management 401, memberAccess false with no general module permissions, and protected organization activity 403. PLEX watch was saved at revision 1 using profile 59009f02-5790-46ce-b139-37ba03187876 and type 44992; preset ID is 36fe0a3f-6985-4297-8ce7-ebaeed6ab916. Default dashboard revision 1 includes it. Both live PostgreSQL audit rows have the real actor and developmentOverride true. Anonymous public GraphQL confirms publication. Chrome shows the populated daily price chart and its accurate stale-history warning with no console errors. Screenshot: .output-e2e/plex-watch-live.png (ignored build output).

## Verification

- Focused environment, shared module read admission, organization context and Market management tests cover disabled settings, wrong user/module/audience/permission, blocked accounts, revoked sessions and organization changes.
- PostgreSQL configuration audit checks prove override attribution in real persisted audit rows.
- API and Nuxt local typechecks, affected-file formatting, lint and seam boundary checks must pass.
- Rebuild and probe the local API because deployment configuration changed. Verify an anonymous denial and unchanged suspended organization access, then create/publish PLEX watch through Chrome MCP and confirm the public dashboard.

## Plan Change Log

## Review Triage Log

Independent quick review: no findings. Reviewed the isolated override delta against the preserved pre-existing feature edits. Broader feature review was already completed in the parent implementation; existing unrelated staged work was not included or committed.
