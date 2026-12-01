# Market widget dashboards

Open **Market → Dashboards** (`/market?section=dashboards`) to use published presets.
The existing Market shell entry reaches this section; no additional shell entry is
needed. Anonymous visitors and members can read it. **Manage presets and data
health** appears only for admitted members with `market.manage`.

## Personal layouts

Each browser stores up to eight named dashboards, with at most 24 distinct widgets
per dashboard. New browsers start with the published default dashboard. Storage
is versioned and validated; unavailable storage or a failed write leaves subsequent
edits in memory for the session. Reset replaces the active entries with the current
published default. Withdrawn presets become removable placeholders.

Choose **Edit layout** to add presets by kind, remove widgets, choose visible
columns, move them by the grip, or resize to one of four spans. Alt + arrow moves
the focused grip; Alt + Shift + Left/Right resizes. Escape cancels a resize before
release. Phones use a single column with **move earlier/later** controls. Layout,
column, sort, group and text-filter edits operate on loaded data and issue no data
requests. Revision changes reconcile columns, sorting and group selections against
the resolved published definition.

Opening dashboards, uncached additions, reset and **Refresh published data** may
read only the configured preset/profile/type data. These reads never collect
quotes or history or run ranking. Display choices are never sent as read parameters.
Definition revisions and changed item sources stay behind **Replace all rows**
until accepted, then replace the matching definition and complete data together. Failed or pending replacements retain the last complete
view. A fallback shows its matching prior definition, including its thresholds.

## Widgets and freshness

Ranked reports load up to the preset's configured 100 rows in pages of 25, pinned
to one published generation and resolved definition. All pages must agree before
the complete result is displayed. The library loads summary metadata; each result
carries its own matching full definition. Ranked reports display exact metric
strings and explicit null reasons. Sorting, direct market-group filtering and
text filtering apply only to the loaded rows; an empty filtered view says
**No loaded rows match these display filters**. Counts distinguish loaded rows
from all matching items.

Item watch displays baselines, public reference prices and daily average history.
Missing dates remain chart gaps; tooltips use the original strings. History ending
before yesterday's UTC date shows **The daily price history is older than
yesterday**. Chart colors come from semantic UI tokens and rebuild with the runtime
theme. Item watch does not show collection state.

Order book shows complete-observation best prices, spread and units within 5%.
Summary totals include all eligible orders, even when only the first 25 offers are
shown. Both side pages and summary must match the same observation and profile
revision before a replacement can be presented. After three collection intervals
(currently 3 × 60 seconds), **Prices may have moved since this book was checked**
appears. Place names are shortened; details show the full name, expiry and buy range
in plain language. Exact prices and volumes remain strings; chart coordinates and
meter percentages alone use numeric display values.

## Managers

`/market/widgets` requires a verified member session, current organization admission
and `market.manage`. Deployment-administrator authority grants no management access.
Managers publish or disable presets, edit parameters, preview ranked reports using
the permission-protected ad-hoc query, and select the default dashboard in selection
order. Saving and deleting use the expected revision; stale writes ask the manager
to reload and begin a new edit. Refreshing configuration preserves an open edit
and its original expected revision. Starting Edit again deliberately starts a new
edit from the latest configuration. Preset kind and profile cannot change under
an existing ID.

Data health shows book freshness/replacement state, history coverage and attention
counts, watched items and preset usage, plus published, pending or failed widget
work. It includes first pending, last attempt, failure count/class, next retry and
oldest pending work. Failed replacements describe the prior result visitors retain.
The watch-list editor changes only watched type IDs with the expected profile
revision captured when editing starts. Default-dashboard selections likewise keep
their edit-start revision through refresh; **Discard default edits** restores the
latest published selections. A successful save clears its submitted draft; edits
made while it was pending remain local. Commands report success, stale edits, or denied
access. An admitted manager can use **Recheck management access** after a denial;
management data stays hidden during that recheck, and access recovers only after
configuration and health are successfully checked.
Changing owner or organization, logging out, or losing permission invalidates
open edits. Profile region, stations, enablement and deployment policy remain in their
existing deployment management surfaces.

See [materialization](widget-materialization.md) for durable triggers, retry bounds,
source fencing, fallback and retention, and [GraphQL reads](intelligence-graphql.md)
for the public/protected operation split.
