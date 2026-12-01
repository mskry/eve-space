import { randomUUID } from 'node:crypto'
import {
  marketHistoryResource,
  readMarketIntelligencePageOperation,
  saveMarketWidgetPresetOperation,
} from '@eve-space/market-server'
import { bindPlatformPersistenceOperation } from '@eve-space/platform-module-server'
import postgres from 'postgres'
import type { z } from 'zod'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { runStartupMigrations } from '../../../src/db/startup-migrations.js'
import { createStandaloneModulePersistenceOperationInvoker } from '../../../src/db/module-persistence-operation-transaction.js'
import {
  installedModulePersistenceOperations,
  installedModulePersistenceOperationCatalog,
  installedModulePersistenceCapabilityFactories,
} from '../../../src/generated/platform/installed-module-persistence.js'
import { createAuditedModuleRouteInvoker } from '../../../src/platform/module-configuration-write.js'
import { withModuleConfigurationAuthority } from '../../../src/platform/module-configuration-context.js'
import { waitForDatabase } from './wait-for-database.js'

let container: StartedTestContainer
let connection: postgres.Sql
let ordinary: ReturnType<typeof createStandaloneModulePersistenceOperationInvoker>
let manage: ReturnType<
  (typeof installedModulePersistenceCapabilityFactories.routes)['market/widget-presets']
>
const profileId = randomUUID()
const actorUserId = randomUUID()
const catalogueRevision = {
  buildNumber: 3552227,
  ingestVersion: 6,
  ingestedAt: '2026-10-04T00:00:00Z',
}
const definition: Extract<
  z.input<typeof saveMarketWidgetPresetOperation.inputSchema>['definition'],
  { kind: 'ranked-report' }
> = {
  profileId,
  title: 'Exact values',
  kind: 'ranked-report' as const,
  enabled: true,
  parameters: {
    availableColumns: ['averageDailyValueIsk'],
    defaultColumns: ['averageDailyValueIsk'],
    sort: 'averageDailyValueIsk' as const,
    direction: 'DESC' as const,
    minimumAverageDailyValueIsk: '0',
    minimumAverageDailyOrders: '0',
    includeStale: true,
  },
}
const request = (execute: () => Promise<void>) =>
  withModuleConfigurationAuthority(
    { moduleId: 'market', actorUserId, organizationVersion: 1, assertCurrent: async () => {} },
    execute,
  )
const store = () => ({
  ...installedModulePersistenceCapabilityFactories.routes['market/profiles'](ordinary),
  ...installedModulePersistenceCapabilityFactories.resourceProjections['market/daily-history'](
    ordinary,
  ),
  ...installedModulePersistenceCapabilityFactories.resourceMaterializations['market/daily-history'](
    ordinary,
  ),
})
const readResult = (presetId: string, generationId: string | null = null) =>
  bindPlatformPersistenceOperation(
    installedModulePersistenceOperationCatalog['market/read-market-widget-preset-result'],
    ordinary,
  )({ presetId, generationId })
const save = async (
  presetId: string,
  expectedRevision: number,
  value: z.input<typeof saveMarketWidgetPresetOperation.inputSchema>['definition'] = definition,
) => {
  await request(async () => {
    expect(
      (
        await manage.saveMarketWidgetPreset({
          presetId,
          expectedRevision,
          definition: value,
          requestId: randomUUID(),
        })
      ).outcome,
    ).toBe('saved')
  })
}
const publish = async (generationId = randomUUID()) => {
  const [profile] = await connection<
    { revision: string }[]
  >`select revision from eve_module_market.market_profiles where profile_id=${profileId}`
  const profileRevision = Number(profile!.revision)
  await connection`insert into eve_module_market.market_intelligence_generations(generation_id,cursor_secret,profile_id,profile_revision,policy_revision,catalogue_revision,source_identity,dirty_revision,formula_version,anchor_date,book_scope,history_scope,target_count,excluded_type_count,excluded_group_ids,status,staged_count)
    select ${generationId},${randomUUID()},${profileId},${profileRevision},0,${JSON.stringify(catalogueRevision)},source_identity,1,1,timezone('UTC',now())::date-1,'stations','region',2,0,'[]'::jsonb,'staging',2 from eve_module_market.market_intelligence_profile_sources where profile_id=${profileId}`
  const metric = {
    value: '9007199254740993.123456',
    numerator: '9007199254740993123456',
    denominator: '1000000',
    nullReason: null,
    observedDays: 7,
    windowDays: 7,
    complete: true,
  }
  const metrics = Object.fromEntries(
    Object.keys(
      readMarketIntelligencePageOperation.outputSchema.unwrap().shape.rows.element.shape.row.shape
        .metrics.out.shape,
    ).map((key) => [key, metric]),
  )
  const values = Object.fromEntries(Object.keys(metrics).map((key) => [key, metric.value]))
  const source = {
    state: 'supplied',
    validatedAt: new Date().toISOString(),
    freshUntil: new Date(Date.now() + 3600000).toISOString(),
    contentRevision: '1',
    lastAttemptAt: new Date().toISOString(),
    lastFailureClass: null,
  }
  await connection`insert into eve_module_market.market_intelligence_outputs(generation_id,type_id,group_id,group_ids,type_name,history_source,metrics,sort_values,average_daily_value,average_daily_orders)
    select ${generationId},type_id,2,'[1,2]'::jsonb,'Mineral '||type_id,${JSON.stringify(source)},${JSON.stringify(metrics)},${JSON.stringify(values)},9007199254740993.123456,10 from (values(34),(35)) types(type_id)`
  await connection`update eve_module_market.market_intelligence_controls set staging_generation_id=${generationId},catalogue_revision=${JSON.stringify(catalogueRevision)} where profile_id=${profileId}`
  expect(
    await store().publishMarketWidgetGeneration({ profileId, profileRevision, generationId }),
  ).toEqual({ outcome: 'published' })
  return generationId
}
const materialize = async (
  overrides: Partial<ReturnType<typeof store>> = {},
  signal = new AbortController().signal,
) => {
  const profiles = await store().listMarketProfiles({ enabledOnly: true })
  const gateway = vi
    .fn()
    .mockRejectedValue(new Error('Configured widget work must not execute ESI'))
  await connection`update eve_module_market.market_intelligence_controls set last_work_kind='derivation' where profile_id=${profileId}`
  const result = await marketHistoryResource.execute({
    profileId,
    expectedRevision: profiles[0]!.revision,
    subject: { kind: 'deployment', deploymentId: 1, lifecycleId: randomUUID() },
    signal,
    assertCurrent: async () => true,
    classifyFailure: () => ({ failureClass: 'unknown', retryAt: null }),
    requestBudget: 0,
    operations: { 'market-region-history': gateway },
    capabilities: {
      coreData: { marketCatalogue: vi.fn() },
      persistence: { ...store(), ...overrides },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    },
  })
  expect(gateway).not.toHaveBeenCalled()
  return result
}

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
  await runStartupMigrations(connection)
  ordinary = createStandaloneModulePersistenceOperationInvoker(
    connection,
    'market',
    installedModulePersistenceOperations,
  )
  manage = installedModulePersistenceCapabilityFactories.routes['market/widget-presets'](
    createAuditedModuleRouteInvoker(
      connection,
      'market',
      'widget-presets',
      installedModulePersistenceOperations,
      ordinary,
    ),
  )
  await connection`insert into users(id) values(${actorUserId})`
  await connection`insert into organization_epochs(deployment_id,organization_version,organization_type,organization_id,organization_name,organization_ticker) values(1,1,'corporation',98000001,'Test','TEST')`
  await connection`insert into deployment_settings(id,organization_type,organization_id,organization_name,organization_ticker) values(1,'corporation',98000001,'Test','TEST')`
  await store().saveMarketProfile({
    profileId,
    regionId: 10000002,
    mode: 'watched-types',
    stationIds: [60003760],
    watchedTypeIds: [34, 35],
    enabled: true,
    expectedRevision: 0,
    requestId: randomUUID(),
  })
})
beforeEach(async () => {
  await connection`delete from eve_module_market.market_widget_presets`
  await connection`delete from eve_module_market.market_widget_materialization_work`
  await connection`delete from eve_module_market.market_current_observations`
  await connection`delete from eve_module_market.market_observations`
  await connection`delete from eve_module_market.market_intelligence_generations`
  await connection`delete from eve_module_market.market_intelligence_controls`
  await connection`insert into eve_module_market.market_intelligence_controls(profile_id,catalogue_revision,last_started_at,dirty_revision,published_revision) values(${profileId},${JSON.stringify(catalogueRevision)},now(),0,0)`
})
afterAll(async () => {
  await connection?.end()
  await container?.stop()
})

test('records two publication obligations, materializes one key per turn, and isolates explicit generations', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  expect((await readResult(presetId)).status).toBe('pending')
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
  const first = await publish()
  const second = await publish()
  expect(
    await connection`select work_id from eve_module_market.market_widget_materialization_work`,
  ).toHaveLength(2)
  expect(await materialize()).toBe('completed')
  const initial = await readResult(presetId, first)
  expect(initial).toMatchObject({
    status: 'ready',
    presetRevision: 1,
    generation: { generationId: first },
    result: {
      rows: [
        { metrics: { averageDailyValueIsk: { value: '9007199254740993.123456' } } },
        { metrics: { averageDailyValueIsk: { value: '9007199254740993.123456' } } },
      ],
    },
  })
  expect((await readResult(presetId, second)).status).toBe('pending')
  expect(await materialize()).toBe('completed')
  expect((await readResult(presetId)).generation?.generationId).toBe(second)
  expect((await readResult(presetId, first)).generation?.generationId).toBe(first)
  expect((await readResult(presetId, randomUUID())).status).toBe('generation-unavailable')
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
})

test('failed edits preserve matching fallback definitions, durable attempts, backoff, and healthy keys', async () => {
  const firstId = randomUUID(),
    healthyId = randomUUID()
  await save(firstId, 0)
  const generationId = await publish()
  await materialize()
  await save(firstId, 1, { ...definition, title: 'Replacement' })
  await save(healthyId, 0)
  await materialize({
    readMarketWidgetRankingPage: vi.fn().mockRejectedValue(new Error('storage unavailable')),
  })
  const fallback = await readResult(firstId)
  expect(fallback).toMatchObject({
    status: 'ready',
    currentPresetRevision: 2,
    presetRevision: 1,
    definition: { title: 'Exact values' },
    generation: { generationId },
  })
  const [attempt] =
    await connection`select first_pending_at,last_attempt_at,failure_count,last_failure_class,extract(epoch from(next_attempt_at-last_attempt_at))::integer as delay from eve_module_market.market_widget_materialization_work where preset_id=${firstId} and preset_revision=2`
  expect(attempt).toMatchObject({
    failure_count: 1,
    last_failure_class: 'persistence-failed',
    delay: 30,
  })
  expect(Number.isFinite(new Date(attempt!.first_pending_at).getTime())).toBe(true)
  expect(await materialize()).toBe('completed')
  expect((await readResult(healthyId)).status).toBe('ready')
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
  await connection`update eve_module_market.market_widget_materialization_work set next_attempt_at=now()-interval '1 second',failure_count=20 where preset_id=${firstId} and preset_revision=2`
  await materialize({
    readMarketWidgetRankingPage: vi.fn().mockRejectedValue(new Error('storage unavailable')),
  })
  const [retry] =
    await connection`select extract(epoch from(next_attempt_at-last_attempt_at))::integer as delay from eve_module_market.market_widget_materialization_work where preset_id=${firstId} and preset_revision=2`
  expect(retry!.delay).toBe(21600)
})

test('bounds repeated edit work and retains successful results across profile replanning', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  const generationId = await publish()
  await materialize()
  for (let revision = 1; revision < 12; revision++)
    await save(presetId, revision, { ...definition, title: `Revision ${revision + 1}` })
  const keys =
    await connection`select preset_revision,publication_obligation from eve_module_market.market_widget_materialization_work where preset_id=${presetId}`
  expect(keys).toHaveLength(2)
  expect(keys).toEqual(
    expect.arrayContaining([
      { preset_revision: 1, publication_obligation: true },
      { preset_revision: 12, publication_obligation: false },
    ]),
  )
  const before = (await store().listMarketProfiles({ enabledOnly: true }))[0]!
  await request(async () => {
    await manage.replaceMarketWidgetWatchList({
      profileId,
      expectedRevision: before.revision,
      watchedTypeIds: [34, 35, 36],
      requestId: randomUUID(),
    })
  })
  expect(await materialize()).toBe('completed')
  expect(await readResult(presetId, generationId)).toMatchObject({
    status: 'ready',
    presetRevision: 12,
    generation: { profileRevision: String(before.revision) },
  })
  await request(async () => {
    await manage.saveMarketWidgetPreset({
      presetId,
      expectedRevision: 12,
      definition: { ...definition, enabled: false },
      requestId: randomUUID(),
    })
  })
  expect((await readResult(presetId)).status).toBe('unavailable')
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
})

test('serializes concurrent publication and edit with a matching immutable publication definition', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  const [generationId] = await Promise.all([
    publish(),
    save(presetId, 1, { ...definition, title: 'Concurrent edit' }),
  ])
  const obligations =
    await connection`select work.preset_revision,snapshot.definition from eve_module_market.market_widget_materialization_work work join eve_module_market.market_widget_preset_revisions snapshot on snapshot.preset_id=work.preset_id and snapshot.revision=work.preset_revision where work.preset_id=${presetId} and work.generation_id=${generationId} and work.publication_obligation`
  expect(obligations).toHaveLength(1)
  expect(obligations[0]!.definition.title).toBe(
    obligations[0]!.preset_revision === 1 ? 'Exact values' : 'Concurrent edit',
  )
  await materialize()
  if ((await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() })).length)
    await materialize()
  expect((await readResult(presetId)).presetRevision).toBe(2)
})

test('replay and a lost response after commit converge to one stored result matching the ad-hoc rows', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  await publish()
  const persistence = store()
  const complete = vi.fn(
    async (input: Parameters<typeof persistence.completeMarketWidgetMaterialization>[0]) => {
      expect(await persistence.completeMarketWidgetMaterialization(input)).toEqual({
        outcome: 'completed',
      })
      expect(await persistence.completeMarketWidgetMaterialization(input)).toEqual({
        outcome: 'completed',
      })
      throw new Error('Delivery interrupted after commit')
    },
  )
  const ranking = vi.fn(
    async (input: Parameters<typeof persistence.readMarketWidgetRankingPage>[0]) => {
      const original = await bindPlatformPersistenceOperation(
        installedModulePersistenceOperationCatalog['market/read-market-intelligence-page'],
        ordinary,
      )(input)
      const page = await persistence.readMarketWidgetRankingPage(input)
      expect(
        page?.rows.map(({ row, ...cursor }) => {
          const { groupIds: _groups, ...originalRow } = row
          return { ...cursor, row: originalRow }
        }),
      ).toEqual(original?.rows)
      return page
    },
  )
  expect(
    await materialize({
      completeMarketWidgetMaterialization: complete,
      readMarketWidgetRankingPage: ranking,
    }),
  ).toBe('completed')
  expect(complete).toHaveBeenCalledTimes(1)
  expect((await readResult(presetId)).status).toBe('ready')
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
  expect(
    await connection`select work_id from eve_module_market.market_widget_preset_results`,
  ).toHaveLength(1)
})

test('cancellation before commit retains a retryable obligation and source removal rejects late results', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  await publish()
  const persistence = store(),
    controller = new AbortController()
  await expect(
    materialize(
      {
        readMarketWidgetRankingPage: async (input) => {
          const page = await persistence.readMarketWidgetRankingPage(input)
          controller.abort()
          return page
        },
      },
      controller.signal,
    ),
  ).rejects.toThrow(/abort/i)
  expect(
    await connection`select work_id from eve_module_market.market_widget_preset_results`,
  ).toHaveLength(0)
  await connection`update eve_module_market.market_widget_materialization_work set next_attempt_at=now()-interval '1 second'`
  expect(
    await materialize({
      readMarketWidgetRankingPage: async (input) => {
        const page = await persistence.readMarketWidgetRankingPage(input)
        await request(async () => {
          await manage.deleteMarketWidgetPreset({ presetId, expectedRevision: 1 })
        })
        return page
      },
    }),
  ).toBe('obsolete')
  expect(
    await connection`select work_id from eve_module_market.market_widget_preset_results`,
  ).toHaveLength(0)
  expect((await readResult(presetId)).status).toBe('unavailable')
})

test('complete-book work aggregates every eligible order, isolates locations, and replays without duplicate summaries', async () => {
  const presetId = randomUUID()
  await save(presetId, 0, {
    ...definition,
    kind: 'order-book',
    parameters: { typeId: 34, rowsPerSide: 25 },
  })
  const profile = (await store().listMarketProfiles({ enabledOnly: true }))[0]!
  const orders =
    installedModulePersistenceCapabilityFactories.resourceMaterializations['market/orders'](
      ordinary,
    )
  const observationId = randomUUID(),
    now = new Date().toISOString(),
    future = new Date(Date.now() + 3600000).toISOString()
  expect(
    await orders.beginMarketObservation({
      observationId,
      profileId,
      profileRevision: profile.revision,
      marketKey: 'region:10000002',
      typeId: 34,
      expectedPages: 1,
      startedAt: now,
    }),
  ).toEqual({ outcome: 'started' })
  const rows = Array.from({ length: 32 }, (_, index) => ({
    orderId: 1000001 + index,
    typeId: 34,
    side: index === 31 ? ('buy' as const) : ('sell' as const),
    price: index === 31 ? '99.00' : '100.00',
    volumeRemain: 9007199254740991,
    locationId: index === 30 ? 60000000 : 60003760,
    solarSystemId: 30000142,
    issuedAt: now,
    durationDays: 90,
    minimumVolume: 1,
    range: 'station',
  }))
  await orders.stageMarketPages({
    observationId,
    expectedPages: 1,
    pages: [{ page: 1, validatedAt: now, freshUntil: future, orders: rows }],
  })
  expect(await orders.publishMarketWidgetObservation({ observationId })).toEqual({
    outcome: 'published',
  })
  await save(presetId, 1, {
    ...definition,
    kind: 'order-book',
    title: 'Edited before summary',
    parameters: { typeId: 34, rowsPerSide: 10 },
  })
  expect(
    await connection`select work_id from eve_module_market.market_widget_materialization_work where kind='book-summary'`,
  ).toHaveLength(1)
  const read = bindPlatformPersistenceOperation(
    installedModulePersistenceOperationCatalog['market/read-market-widget-book-summary'],
    ordinary,
  )
  expect(await read({ profileId, typeId: 34, observationId })).toBeNull()
  const persistence = store()
  await materialize({
    readMarketWidgetBookInput: vi.fn().mockRejectedValue(new Error('book storage unavailable')),
  })
  expect(await read({ profileId, typeId: 34, observationId })).toBeNull()
  const [failure] =
    await connection`select failure_count,last_failure_class from eve_module_market.market_widget_materialization_work where kind='book-summary'`
  expect(failure).toMatchObject({ failure_count: 1, last_failure_class: 'persistence-failed' })
  expect(
    await persistence.listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
  await connection`update eve_module_market.market_widget_materialization_work set next_attempt_at=now()-interval '1 second' where kind='book-summary'`
  await materialize({
    completeMarketWidgetMaterialization: async (input) => {
      const result = await persistence.completeMarketWidgetMaterialization(input)
      expect(await persistence.completeMarketWidgetMaterialization(input)).toEqual(result)
      return result
    },
  })
  expect(await read({ profileId, typeId: 34, observationId })).toMatchObject({
    observationId,
    bestAskIsk: '100.00',
    bestBidIsk: '99.00',
    spreadIsk: '1.000000',
    spreadPercent: '1.000000',
    sellUnits5Percent: String(9007199254740991n * 30n),
    buyUnits5Percent: '9007199254740991',
  })
  expect(
    await connection`select work_id from eve_module_market.market_widget_book_summaries`,
  ).toHaveLength(1)
  await request(async () => {
    await manage.deleteMarketWidgetPreset({ presetId, expectedRevision: 2 })
  })
  expect(await read({ profileId, typeId: 34, observationId })).toBeNull()
  await persistence.cleanupMarketWidgetMaterializations({})
  expect(
    await connection`select work_id from eve_module_market.market_widget_book_summaries`,
  ).toHaveLength(0)
})

test('durable work selection rotates fairly through all four eligible phases', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  const generationId = await publish()
  const persistence = store(),
    profile = (await persistence.listMarketProfiles({ enabledOnly: true }))[0]!
  await connection`update eve_module_market.market_intelligence_controls set last_work_kind=null,staging_generation_id=${generationId} where profile_id=${profileId}`
  const kinds = []
  for (let turn = 0; turn < 8; turn++)
    kinds.push(
      (
        await persistence.selectMarketWidgetWork({
          profileId,
          profileRevision: profile.revision,
          historyDue: true,
          reconciliationDue: true,
        })
      ).kind,
    )
  expect(kinds).toEqual([
    'reconciliation',
    'history',
    'derivation',
    'materialization',
    'reconciliation',
    'history',
    'derivation',
    'materialization',
  ])
})

test('a profile revision change during execution fences the late commit without losing the retained-generation obligation', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  await publish()
  const persistence = store(),
    profile = (await persistence.listMarketProfiles({ enabledOnly: true }))[0]!
  expect(
    await materialize({
      readMarketWidgetRankingPage: async (input) => {
        const result = await persistence.readMarketWidgetRankingPage(input)
        await request(async () => {
          await manage.replaceMarketWidgetWatchList({
            profileId,
            expectedRevision: profile.revision,
            watchedTypeIds: [34, 35],
            requestId: randomUUID(),
          })
        })
        return result
      },
    }),
  ).toBe('obsolete')
  expect(
    await connection`select work_id from eve_module_market.market_widget_preset_results`,
  ).toHaveLength(0)
  await connection`update eve_module_market.market_widget_materialization_work set next_attempt_at=now()-interval '1 second'`
  expect(await materialize()).toBe('completed')
  expect((await readResult(presetId)).status).toBe('ready')
})

test('expiry and cleanup remove source-specific results and snapshots without crossing explicit generations', async () => {
  const presetId = randomUUID()
  await save(presetId, 0)
  const expired = await publish()
  await materialize()
  await save(presetId, 1, { ...definition, title: 'Latest definition' })
  await materialize()
  const current = await publish()
  await materialize()
  await connection`update eve_module_market.market_intelligence_generations set expires_at=now()-interval '1 second' where generation_id=${expired}`
  expect((await readResult(presetId, expired)).status).toBe('generation-unavailable')
  expect((await readResult(presetId)).generation?.generationId).toBe(current)
  await connection`delete from eve_module_market.market_intelligence_generations where generation_id=${expired}`
  await store().cleanupMarketWidgetMaterializations({})
  expect(
    await connection`select result.work_id from eve_module_market.market_widget_preset_results result join eve_module_market.market_widget_materialization_work work using(work_id) where work.generation_id=${expired}`,
  ).toHaveLength(0)
  expect((await readResult(presetId)).definition?.title).toBe('Latest definition')
})

test('enablement schedules the current generation while disabled presets create no publication work', async () => {
  const presetId = randomUUID()
  await save(presetId, 0, { ...definition, enabled: false })
  const generationId = await publish()
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toEqual([])
  await save(presetId, 1, definition)
  expect(
    await store().listDueMarketPresetMaterializations({ now: new Date().toISOString() }),
  ).toHaveLength(1)
  await materialize()
  expect(await readResult(presetId)).toMatchObject({
    status: 'ready',
    presetRevision: 2,
    generation: { generationId },
  })
})
