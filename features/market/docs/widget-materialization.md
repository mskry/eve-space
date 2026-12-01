# Widget materialization

Public widget reads return stored results. They never rank rows, request history,
collect quotes, dispatch ESI, or enqueue work. Manager previews use the separately
protected ad-hoc intelligence query. All prices, volumes, thresholds and metric
values remain exact decimal strings in application responses.

## Sources and triggers

A ranked key is `(preset ID, immutable preset revision, retained generation ID)`.
`persist_publish_market_widget_generation` publishes the generation and records
its publication obligations in the same transaction. Preset creation, edit and
re-enablement schedule the current generation through
`persist_save_market_widget_preset` and
`persist_schedule_market_widget_materializations`. Creating a preset before any
published generation leaves it pending until publication. A generation's profile,
policy, catalogue and formula revisions continue to describe its frozen data after
profile replanning; execution is fenced by the current profile revision.

A book key is `(profile ID, type ID, complete observation ID)`.
`persist_publish_market_widget_observation` records configured summary work when a
complete book becomes current. Relevant item/book preset writes schedule the
current observation. Editing displayed row count shares the same summary key.
`persist_read_market_widget_book_input` aggregates every eligible order in that
observation, including profile station/type filtering. Best prices, spread and
within-5% totals never come from a displayed 25-row page.

Profile locks serialize publication and configuration. The host executes each
configuration mutation and its bounded organization audit append atomically;
see [the host audit contract](../../../docs/module-configuration-audit.md).

## Worker execution and retries

`persist_list_due_market_preset_materializations` finds eligible profiles across
retained sources. `persist_select_market_widget_work` durably rotates eligible
reconciliation, history, derivation and materialization phases. Each execution
materializes at most one key. `persist_begin_market_widget_materialization` records
a random attempt ID, first-pending age, last-attempt time and a ten-minute recovery
lease. Queue loss does not remove PostgreSQL work or attempt history.

Ranked work reads `persist_read_market_widget_ranking_page` with the immutable
selectors and exact generation. It carries all supported metrics, null reasons
and group evidence. `persist_complete_market_widget_materialization` atomically
inserts the result and completes the matching attempt. Replays converge to the
same stored result. Cancellation, removed sources, disabled/deleted presets and
changed execution revisions cannot resurrect a late result.

`persist_fail_market_widget_materialization` retains pending age and records a
bounded mapping or persistence failure class. Exponential retry starts at 30
seconds and caps at six hours. Backoff excludes the failed key from due selection
while other keys and phases continue. Public reads cannot bypass backoff.

## Reads, fallback and retention

`persist_read_market_widget_preset_result` prefers the current definition in the
current retained generation. Otherwise it returns the newest successful retained
generation and highest successful revision within it, together with that revision's
immutable definition. Explicit generation reads never cross into another generation.
Responses distinguish `ready`, `pending`, `unavailable` and
`generation-unavailable`; disabled or deleted preset IDs return `unavailable` even
when old results exist. `persist_read_market_widget_book_summary` returns only the
requested complete observation's stored summary.

`persist_prune_market_widget_revisions` removes superseded edit-only keys, retaining
at most three revision keys per preset/generation: the publication obligation,
latest successful replacement and current replacement. Publication obligations
remain until their source is removed. Completion also prunes in its transaction.
`persist_cleanup_market_widget_materializations` removes expired/removed source
work, unreferenced book summaries and unused immutable snapshots. Source foreign
keys cascade without permitting cleanup to revive a source.

## Configuration and health routines

Presets are bounded to 24 including disabled entries. Default dashboards contain at
most 24 distinct preset IDs. The remaining configuration routines are
`persist_list_market_widget_presets`, `persist_delete_market_widget_preset`,
`persist_read_market_widget_default_dashboard`,
`persist_save_market_widget_default_dashboard` and
`persist_replace_market_widget_watch_list`. Writes use `expectedRevision`; kind and
profile stay immutable for a preset ID. Watch-list updates accept only published
watched type IDs and the expected profile revision, carrying other profile fields
through the established save contract.

`persist_read_market_widget_health` returns bounded stored work identities, source
IDs, completion, pending/attempt timestamps, failure classes/counts and retries.
The manager route combines this with profile-owned book and history coverage reads.
Full-region profiles have a representative book state even with no watched IDs;
configured item/book presets add their type states. Global PLEX uses its own type.
Health reads perform no collection or materialization.
