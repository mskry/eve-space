# Local Market management

For local development, `LOCAL_MARKET_MANAGEMENT_USER_ID` admits one authenticated application
user to the public Market configuration permission `market.manage`. It does not change the user's
organization compliance, owner/director roles, character registration, or access to private data.
Blocked accounts remain denied. The setting is disabled by default; startup rejects it outside
development mode or with non-loopback web/callback URLs. Configuration writes retain live session
and organization-version checks and the atomic audit. Their audit reason includes
`developmentOverride: true`.

With Nuxt running on the host, activate the optional Compose configuration:

```sh
LOCAL_MARKET_MANAGEMENT_USER_ID=<application-user-uuid> \
  docker compose -f compose.yml -f compose.market-local.yml up -d --build api
```

This binds the API port to `127.0.0.1`, uses development mode only for the API, and leaves the
worker's production authorization path intact. Open `/market/widgets` with that user's existing
EVE Space session. The management flag is separate from organization membership and is not
persisted in browser query storage.

To remove access, recreate the API using the ordinary configuration with the override unset:

```sh
LOCAL_MARKET_MANAGEMENT_USER_ID= docker compose -f compose.yml up -d --force-recreate api
```

If the UUID was also set in `.env`, remove it there first. Never commit `.env`.

## Fetching compliance review

Scope: local override delta on `c164f46e66406ce3ffd9bbe5c443eb35d1d28551`, preserving the
pre-existing staged widget implementation. The user explicitly authorized this exception to
organization admission. This review covers the added metadata flag and Market management gate.

| Consumer / key                                                          | Trigger / SSR                                                    | Final route                                         | Admission                                                             | Persistence                        |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------- |
| `usePlatformHostIdentity`, organization context                         | Verified browser session and organization readiness; client only | `GET /api/organization/context`                     | Existing live member session; separate local flag                     | None (`esiPersistence.kind: none`) |
| `useMarketWidgetManagement`, configuration/health, organization version | Browser query and manual refresh; client only                    | `GET /api/modules/market/widget-presets`, `/health` | Installed enablement, session, exact local user or ordinary admission | None                               |
| Preset/default/watch-list commands                                      | Browser events                                                   | `PUT/DELETE /api/modules/market/widget-presets/...` | Same admission, live session/version guard, named audited persistence | None                               |

| Check                                          | Result                         | Evidence                                                                                                                                                                                                                                   |
| ---------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUTH-01/02/03/07                               | PASS                           | Existing client gates, credentialed client, mounted session/module admission, private no-store policy and CORS retained; live anonymous management denied 401.                                                                             |
| AUTH-05                                        | PASS with authorized exception | Only exact Market member/manage declaration admits the configured development user; blocks still deny. Context retains memberAccess false and empty general permissions. Live organization activity still denies 403.                      |
| AUTH-06, QUERY-02/03                           | PASS                           | Verified private identity and current organization version remain required. Management UI test rejects retained edits when the local flag is removed; shared read guard tests reject lost sessions, changed versions and removed override. |
| QUERY-04/05/06                                 | PASS                           | AppType infers the extra metadata flag; API and Nuxt types pass. Existing chained handlers, revision checks, refresh and invalidation remain in use.                                                                                       |
| PERSIST-01/05                                  | PASS                           | Authorization metadata and management results remain explicitly excluded from browser persistence; the override creates no persisted identity or compliance grant.                                                                         |
| MOD-03, ESI-01 through ESI-10, upstream clocks | N/A                            | Override adds no ESI operation, gateway, cache, pagination or collection behavior. Published widget freshness semantics remain unchanged.                                                                                                  |

Verification: focused API checks (195 tests), management UI (15 tests), real PostgreSQL audit
(6 tests), API/Nuxt local typechecks, affected lint and organization/platform/Nuxt boundaries
passed. Logs use `/tmp/eve-market-local-*`. API rebuilt with the optional Compose configuration;
live probes confirmed management 200, anonymous management 401 and private organization activity 403. PLEX watch creation/default publication both committed revision 1 with
`developmentOverride: true` audit reasons. Anonymous public GraphQL returned the enabled preset
and matching default entry; Chrome rendered its daily price chart with a stale-history warning
and no console errors. No unresolved policy conflict remains within this explicitly authorized
local exception; other organization and persistence paths are outside this review.
