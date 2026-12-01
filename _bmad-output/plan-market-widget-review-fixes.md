---
title: Market widget review fixes
type: bugfix
ticket: ''
created: '2026-10-10'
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
  - /Users/ms/code/eve-space/docs/agent-frontend-standards.md
---

<frozen-after-approval reason="User authorized fixing all supplied review findings">
## Intent
Fix the audited configuration transaction lock cycle without weakening authorization; let managers remove deleted or disabled default-dashboard entries; retain configured metric ordering even when that metric is not displayed. Existing staged implementation is the authorized baseline.
</frozen-after-approval>
## Implementation Notes
Use optional transaction propagation through the existing authorization owner, including compliance recomputation and expiry. Keep ordinary callers compatible. Render withdrawn selections explicitly. Use row metrics independently of available columns. Approximately 100 lines of production changes; direct implementation is appropriate for these bounded corrections. Existing graph risk is HIGH/CRITICAL in shared authorization, LOW in widget rows, UNKNOWN in dynamic route/page registration; verified dynamic registrations in source. Connected codebase-memory tools are unavailable; local GitNexus rebuilt and queried. No linked Linear widget issue was found.
## Plan Change Log
## Review Triage Log
Independent quick review: no findings. Original findings: transaction lock cycle (high), withdrawn default selections (medium), configured metric sorting (medium), all patched and verified.

## Verification

Run focused PostgreSQL audit integration, organization/platform authorization unit tests, widget presentation and management suites, affected boundaries, formatting, and typechecks. Preserve existing staged work and leave fixes uncommitted for review.

Final verification: 142 distinct focused tests pass across authorization/inventory, PostgreSQL audit and ordinary organization storage, widget management/views, and presentation. API and Market runtime typechecks, affected oxlint, organization/platform boundaries, and diff checks pass. Regression negative controls fail on original source for the reported lock timeout, hidden selections, and alphabetic ranking. GitNexus unstaged change analysis returned all 48 observed symbols for 18 files without partial/truncated output; reported process absence is not used to infer no impact because the index has bounded flow coverage. Existing staged implementation remains intact; fixes are uncommitted.
