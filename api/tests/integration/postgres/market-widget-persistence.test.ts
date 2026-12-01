import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { runStartupMigrations } from '../../../src/db/startup-migrations.js'
import { installedModuleMigrations } from '../../../src/generated/platform/installed-module-migrations.js'
import {
  installedModulePersistenceOperations,
  installedModulePersistenceCapabilityFactories,
} from '../../../src/generated/platform/installed-module-persistence.js'
import { createStandaloneModulePersistenceOperationInvoker } from '../../../src/db/module-persistence-operation-transaction.js'
import { createAuditedModuleRouteInvoker } from '../../../src/platform/module-configuration-write.js'
import { withModuleConfigurationAuthority } from '../../../src/platform/module-configuration-context.js'
import { waitForDatabase } from './wait-for-database.js'

let container: StartedTestContainer
let connection: postgres.Sql
let manage: ReturnType<
  (typeof installedModulePersistenceCapabilityFactories.routes)['market/widget-presets']
>
const profileId = randomUUID()
const otherProfileId = randomUUID()
const actorUserId = randomUUID()
const definition = {
  profileId,
  title: 'Mineral',
  enabled: true,
  kind: 'item-watch' as const,
  parameters: { typeId: 34 },
}
const request = (execute: () => Promise<void>) =>
  withModuleConfigurationAuthority(
    { moduleId: 'market', actorUserId, organizationVersion: 1, assertCurrent: async () => {} },
    execute,
  )

beforeAll(async () => {
  const password = randomUUID()
  container = await new GenericContainer('postgres:17-alpine')
    .withEnvironment({
      POSTGRES_DB: 'eve_space',
      POSTGRES_USER: 'eve_space',
      POSTGRES_PASSWORD: password,
    })
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .start()
  connection = postgres(
    `postgres://eve_space:${password}@${container.getHost()}:${container.getMappedPort(5432)}/eve_space`,
    { onnotice: () => {} },
  )
  await waitForDatabase(connection)
  const installed = installedModuleMigrations.filter(
    ({ moduleId, name }) => moduleId === 'market' && name !== 'market-009-widget-dashboards.sql',
  )
  const persistenceOperations = installedModulePersistenceOperations.filter(
    ({ moduleId, migration }) =>
      moduleId === 'market' && migration !== 'market-009-widget-dashboards.sql',
  )
  await runStartupMigrations(connection, {
    installed,
    persistenceOperations,
    moduleIds: ['market'],
  })
  const ordinary = createStandaloneModulePersistenceOperationInvoker(
    connection,
    'market',
    installedModulePersistenceOperations,
  )
  const profiles = installedModulePersistenceCapabilityFactories.routes['market/profiles'](ordinary)
  for (const id of [profileId, otherProfileId])
    await profiles.saveMarketProfile({
      profileId: id,
      regionId: 10000002,
      mode: 'watched-types',
      stationIds: [60003760],
      watchedTypeIds: [34],
      enabled: true,
      expectedRevision: 0,
      requestId: randomUUID(),
    })
  await runStartupMigrations(connection)
  await runStartupMigrations(connection)
  await connection`insert into users(id) values(${actorUserId})`
  await connection`insert into organization_epochs(deployment_id,organization_version,organization_type,organization_id,organization_name,organization_ticker) values(1,1,'corporation',98000001,'Test','TEST')`
  await connection`insert into deployment_settings(id,organization_type,organization_id,organization_name,organization_ticker) values(1,'corporation',98000001,'Test','TEST')`
  manage = installedModulePersistenceCapabilityFactories.routes['market/widget-presets'](
    createAuditedModuleRouteInvoker(
      connection,
      'market',
      'widget-presets',
      installedModulePersistenceOperations,
      ordinary,
    ),
  )
})
beforeEach(async () => {
  await connection`delete from eve_module_market.market_widget_presets`
  await connection`update eve_module_market.market_widget_default_dashboard set revision=0,entries='[]'::jsonb`
})
afterAll(async () => {
  await connection?.end()
  await container?.stop()
})

test('upgrades existing profiles once and preserves immutable definition snapshots', async () => {
  const presetId = randomUUID()
  await request(async () => {
    expect(
      await manage.saveMarketWidgetPreset({
        presetId,
        expectedRevision: 0,
        definition,
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'saved', revision: 1 })
    expect(
      await manage.saveMarketWidgetPreset({
        presetId,
        expectedRevision: 1,
        definition: { ...definition, title: 'Updated' },
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'saved', revision: 2 })
    expect(
      await manage.saveMarketWidgetPreset({
        presetId,
        expectedRevision: 1,
        definition,
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'stale', revision: 2 })
    expect(
      await manage.saveMarketWidgetPreset({
        presetId,
        expectedRevision: 2,
        definition: { ...definition, profileId: otherProfileId },
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'stale', revision: 2 })
    expect(
      await manage.saveMarketWidgetPreset({
        presetId,
        expectedRevision: 2,
        definition: {
          ...definition,
          kind: 'order-book',
          parameters: { typeId: 34, rowsPerSide: 25 },
        },
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'stale', revision: 2 })
  })
  expect(await manage.listMarketWidgetPresets({ enabledOnly: true })).toEqual([
    { presetId, revision: 2, definition: { ...definition, title: 'Updated' } },
  ])
  const audits =
    await connection`select actor_id,subject_id,reason,outcome from organization_audit_events where subject_id=${`market/widget-preset/${presetId}`} order by audit_sequence`
  expect(audits).toHaveLength(5)
  expect(audits[0]).toMatchObject({ actor_id: actorUserId, outcome: 'transitioned' })
  expect(audits[2]).toMatchObject({ outcome: 'denied' })
  expect(JSON.parse(audits[0]!.reason).revision).toBe(1)
  expect(
    (
      await connection`select count(*)::integer as count from schema_migrations where module='market' and name='market-009-widget-dashboards.sql'`
    )[0]!.count,
  ).toBe(1)
  expect(
    (await connection`select count(*)::integer as count from eve_module_market.market_profiles`)[0]!
      .count,
  ).toBe(2)
})

test('serializes concurrent creation and counts disabled presets against capacity', async () => {
  const results: Awaited<ReturnType<typeof manage.saveMarketWidgetPreset>>[] = []
  await Promise.all(
    Array.from({ length: 28 }, async () =>
      request(async () => {
        results.push(
          await manage.saveMarketWidgetPreset({
            presetId: randomUUID(),
            expectedRevision: 0,
            definition: { ...definition, enabled: false },
            requestId: randomUUID(),
          }),
        )
      }),
    ),
  )
  expect(results.filter((value) => value.outcome === 'saved')).toHaveLength(24)
  expect(results.filter((value) => value.outcome === 'full')).toHaveLength(4)
  expect(await manage.listMarketWidgetPresets({ enabledOnly: true })).toEqual([])
  expect(await manage.listMarketWidgetPresets({ enabledOnly: false })).toHaveLength(24)
})

test('fences default dashboards and rejects unknown or disabled entries', async () => {
  const presetId = randomUUID()
  await request(async () => {
    await manage.saveMarketWidgetPreset({
      presetId,
      expectedRevision: 0,
      definition,
      requestId: randomUUID(),
    })
    expect(
      await manage.saveMarketWidgetDefaultDashboard({ expectedRevision: 0, entries: [presetId] }),
    ).toEqual({ outcome: 'saved', revision: 1 })
    expect(
      await manage.saveMarketWidgetDefaultDashboard({ expectedRevision: 0, entries: [] }),
    ).toEqual({ outcome: 'stale', revision: 1 })
    expect(
      await manage.saveMarketWidgetDefaultDashboard({
        expectedRevision: 1,
        entries: [randomUUID()],
      }),
    ).toEqual({ outcome: 'stale', revision: 1 })
    await manage.saveMarketWidgetPreset({
      presetId,
      expectedRevision: 1,
      definition: { ...definition, enabled: false },
      requestId: randomUUID(),
    })
    expect(
      await manage.saveMarketWidgetDefaultDashboard({ expectedRevision: 1, entries: [presetId] }),
    ).toEqual({ outcome: 'stale', revision: 1 })
  })
  expect(await manage.readMarketWidgetDefaultDashboard({})).toEqual({
    revision: 1,
    entries: [presetId],
  })
})

test('reuses profile save for narrow watch-list changes and audits the resulting revision', async () => {
  const before = (await manage.listMarketProfiles({ enabledOnly: false })).find(
    (profile) => profile.profileId === profileId,
  )!
  await request(async () => {
    expect(
      await manage.replaceMarketWidgetWatchList({
        profileId,
        expectedRevision: before.revision,
        watchedTypeIds: [34, 35],
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'saved', revision: before.revision + 1 })
    expect(
      await manage.replaceMarketWidgetWatchList({
        profileId,
        expectedRevision: before.revision,
        watchedTypeIds: [36],
        requestId: randomUUID(),
      }),
    ).toEqual({ outcome: 'stale', revision: null })
  })
  const after = (await manage.listMarketProfiles({ enabledOnly: false })).find(
    (profile) => profile.profileId === profileId,
  )!
  expect(after).toMatchObject({
    regionId: before.regionId,
    stationIds: before.stationIds,
    mode: before.mode,
    enabled: before.enabled,
    watchedTypeIds: [34, 35],
    revision: before.revision + 1,
  })
  const [audit] =
    await connection`select reason from organization_audit_events where subject_id=${`market/market-profile/${profileId}`} and outcome='transitioned' order by audit_sequence desc limit 1`
  expect(JSON.parse(audit!.reason)).toMatchObject({ watchedTypeCount: 2, revision: after.revision })
})
