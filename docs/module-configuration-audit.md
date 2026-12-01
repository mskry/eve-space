# Named module configuration writes

An installed write operation may declare `configurationAudit` with a bounded `targetKind`,
an input field `targetInput` (or `null` for the fixed default target), and an optional
`watchedTypesInput` field. The manifest and executable definition must agree. This
metadata participates in the installed persistence fingerprint.

Audited writes require exact grants to authenticated member caller routes. Background
resources, activity providers, public routes, reviewer targets, and organization commands
cannot receive these writes. Features retain named, schema-validated persistence methods;
they receive neither a database connection nor a general audit writer.

The host route composer binds a request-local actor and organization version after core
admission. The persistence adapter checks live session, module enablement, compliance,
permission, and the original organization binding before and after asynchronous work.
The request binding expires when the handler exits, including for detached continuations.

The host locks the current organization, invokes the exact module routine under its
restricted runtime role, restores the host role, and appends the core audit event in the
same PostgreSQL transaction. Any routine, output validation, admission, or audit failure
rolls back both records. The audit contains the host actor, organization and policy
versions, module/target identity, operation, outcome, resulting revision, and optional
watched-type count. It never retains configuration bodies or raw ESI fields.

Audited outputs contain `outcome` (`saved`, `deleted`, `stale`, `not-found`, `full`, or
`unchanged`) and a nonnegative `revision` or `null`. Successful saves/deletions record a
transition; other committed outcomes record denial without changing configuration.
Core migration `022_module_configuration_audit.sql` extends the existing append-only
audit vocabulary and preserves prior history.

## Installation and rollback

The API migration runner applies core migration 022 before installed Market migration 009. Deploy the matching generated manifest, routine contracts and server artifacts
together. Existing core and Market migrations remain immutable. The API migrates
before opening HTTP; the worker verifies migration readiness without running migrations.

This change adds stored configuration and results. Rolling back application artifacts
does not require deleting PostgreSQL data or rewriting migration history. Older code
does not expose the new member management capability; retained audit rows remain
append-only. Restore a matching release to resume widget publication and reads.
