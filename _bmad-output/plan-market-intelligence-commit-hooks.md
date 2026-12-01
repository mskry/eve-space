---
title: 'Repair market intelligence commit hooks and publish PR'
type: 'bugfix'
ticket: ''
created: '2026-10-04'
status: 'built'
baseline_revision: '9d6b3c3b113e1863efe58002e8e77392383e3f9f'
route: 'oneshot'
route_source: 'auto'
risk: 'low'
review: 'quick'
review_source: 'pinned'
lenses_ran: ['quick']
review_loop_iteration: 0
context:
  ['{project-root}/docs/agent-code-standards.md', '{project-root}/docs/agent-verification.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The existing staged market intelligence implementation cannot be committed because the pre-commit quality lint gate reports seventeen differences. Formatting already passes. The user has explicitly authorized fixing the failures, committing the staged implementation with their supplied message, and creating a pull request.

**Approach:** Repair newly introduced type annotations and assertions without weakening lint rules or adding baseline allowances. Keep runtime input validation, report cursor bindings, malformed-input test scenarios, and collection failure handling intact. Run focused verification and the configured hooks, commit the staged implementation plus repairs, push its feature branch, and create a PR against main. Leave unrelated untracked local BMad files outside the commit.

</frozen-after-approval>

## Implementation Notes

- This is a bounded repair of commit-time findings; source edits should remain near one hundred lines. Existing session authorization covers the dirty staged working tree and branch.
- GitNexus confirms low production impact: cursor helpers feed shared readers; shared readers feed GraphQL adapters; policy validation feeds profile routes. No execution processes were resolved for these symbols. Test helpers have unknown graph coverage and require source-confirmed local callers.
- Read current source, Market and queue instructions, verification and code standards, and market intelligence OpenSpec change artifacts. No linked Linear collection issue was found in the change artifacts; read-only issue discovery found adjacent completed GraphQL and ingestion foundation issues.
- Integration helper repair owns two PostgreSQL tests; assertion repair owns Redis, planner, scheduler, and policy test files. Preserve all existing scenarios.
- Repaired inputs using the existing generic schema-parser convention; cursor values use concrete owner-derived types. Boolean validation uses Zod with the same TypeError behavior. Exception classifier uses the lint rule's supported opaque cause parameter.
- Formatted newly rendered local workflow snapshots because workspace formatting sees untracked Markdown. They remain outside the commit.
- Market reader/policy and queue scheduler/planner suites: 30 tests passed. Market/contract builds and API plus server/test typechecks passed. Independent quick review: no findings.
- Complete graph listing obtained via a disposable linked worktree in two disjoint staged batches: 491 core symbols and 661 Market symbols. Neither result was partial or truncated. The existing full feature spans ten profile-execution processes and is high risk in aggregate; targeted repairs have low impact.

## Plan Change Log

## Review Triage Log

## Verification

- Run quality lint and the configured pre-commit hook; expect no new baseline differences and successful formatting, generated inventory, contract, and boundary checks.
- Run affected Market reader/policy tests and API queue tests after edits finish; expect existing validation, cursor, policy, and scheduling scenarios to pass.
- Run appropriate typechecks to include the changed callback contracts and test helpers.
- Complete GitNexus graph change analysis before committing. Run configured push hooks through a normal push, then create the PR with concrete behavior and verification details.
