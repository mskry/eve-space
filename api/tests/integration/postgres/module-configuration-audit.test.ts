import { randomUUID } from 'node:crypto'
import {
  definePlatformPersistenceOperation,
  type PlatformInstalledPersistenceOperationDescriptor,
} from '@eve-space/platform-module-server'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { sql } from 'drizzle-orm'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { z } from 'zod'
import { loadCoreMigrations } from '../../../src/db/migration-manifest.js'
import { runMigrations } from '../../../src/db/migration-runner.js'
import { createAuditedModuleRouteInvoker } from '../../../src/platform/module-configuration-write.js'
import { withModuleConfigurationAuthority } from '../../../src/platform/module-configuration-context.js'
import { waitForDatabase } from './wait-for-database.js'
import * as schema from '../../../src/db/schema.js'
import { createModuleReadGuard, admitModuleRead } from '../../../src/platform/read-admission.js'
import {
  reconcileInstalledModules,
  reconcileInstalledModuleSections,
} from '../../../src/platform/module-settings.js'

interface AuditTestDatabase {
  current: typeof import('../../../src/db/client.js').db | null
  connection: postgres.Sql | null
}

const database = vi.hoisted((): AuditTestDatabase => ({ current: null, connection: null }))
vi.mock('../../../src/db/client.js', () => ({
  get db() {
    return database.current
  },
  get sql() {
    return database.connection
  },
}))

let container: StartedTestContainer
let connection: postgres.Sql
const actorUserId = randomUUID()
const targetId = randomUUID()
const metadata = { targetKind: 'widget-preset', targetInput: 'id' } as const
const operation: PlatformInstalledPersistenceOperationDescriptor = {
  moduleId: 'alpha',
  operationId: 'save-preset',
  method: 'savePreset',
  revision: 1,
  mode: 'write',
  migration: 'alpha-001-baseline.sql',
  schemaName: 'eve_module_alpha',
  routineName: 'persist_save_preset',
  definitionFingerprint: 'fixture',
  configurationAudit: metadata,
  definition: definePlatformPersistenceOperation({
    id: 'save-preset',
    method: 'savePreset',
    revision: 1,
    mode: 'write',
    configurationAudit: metadata,
    inputSchema: z.object({ id: z.uuid(), revision: z.number().int().positive() }).strict(),
    outputSchema: z
      .object({ outcome: z.literal('saved'), revision: z.number().int().positive() })
      .strict(),
    maximumInputBytes: 512,
    maximumOutputBytes: 512,
  }),
  grants: {
    routes: ['manage'],
    activityProviders: [],
    resourceProjections: [],
    resourceMaterializations: [],
  },
}
const invoke = (descriptor = operation, routeId = 'manage') =>
  createAuditedModuleRouteInvoker(
    connection,
    'alpha',
    routeId,
    [descriptor],
    vi.fn(),
  )(descriptor, { id: targetId, revision: 1 })
const request = (execute: () => Promise<void>, assertCurrent = async () => {}) =>
  withModuleConfigurationAuthority(
    { moduleId: 'alpha', actorUserId, organizationVersion: 1, assertCurrent },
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
    { onnotice: () => {}, connection: { lock_timeout: 2000 } },
  )
  await waitForDatabase(connection)
  database.current = drizzle(connection, { schema })
  database.connection = connection
  const migrations = await loadCoreMigrations()
  await runMigrations(connection, migrations.slice(0, -1))
  await connection`insert into users (id) values (${actorUserId})`
  await connection`insert into organization_epochs (deployment_id, organization_version, organization_type, organization_id, organization_name, organization_ticker)
    values (1, 1, 'corporation', 98000001, 'Test', 'TEST')`
  await connection`insert into deployment_settings (id, organization_type, organization_id, organization_name, organization_ticker)
    values (1, 'corporation', 98000001, 'Test', 'TEST')`
  await connection`insert into organization_audit_events (deployment_id, organization_version, policy_version, event_type, actor_type, actor_id, subject_type, subject_id, outcome, reason)
    values (1, 1, 1, 'organization.changed', 'user', ${actorUserId}, 'deployment', '1', 'transitioned', 'Before upgrade')`
  await runMigrations(connection)
  await runMigrations(connection)
  await connection
    .unsafe(`
    CREATE ROLE eve_module_alpha_runtime;
    CREATE SCHEMA eve_module_alpha;
    GRANT USAGE ON SCHEMA eve_module_alpha TO eve_module_alpha_runtime;
    CREATE TABLE eve_module_alpha.presets (id uuid PRIMARY KEY, revision integer NOT NULL);
    CREATE FUNCTION eve_module_alpha.persist_save_preset(input jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, eve_module_alpha AS $routine$
      INSERT INTO eve_module_alpha.presets VALUES ((input->>'id')::uuid, (input->>'revision')::integer)
      ON CONFLICT (id) DO UPDATE SET revision = presets.revision + 1
      RETURNING jsonb_build_object('outcome', 'saved', 'revision', revision)
    $routine$;
    REVOKE ALL ON FUNCTION eve_module_alpha.persist_save_preset(jsonb) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION eve_module_alpha.persist_save_preset(jsonb) TO eve_module_alpha_runtime;
  `)
    .simple()
})
afterAll(async () => {
  await connection?.end()
  await container?.stop()
})

test('upgrades existing audit history once and commits host identity with the named mutation', async () => {
  await request(async () => {
    expect(await invoke()).toEqual({ outcome: 'saved', revision: 1 })
  })
  const rows =
    await connection`select actor_id, organization_version, policy_version, subject_id, reason from organization_audit_events where event_type = 'module.configuration.changed'`
  expect([...rows]).toEqual([
    expect.objectContaining({
      actor_id: actorUserId,
      organization_version: '1',
      policy_version: '1',
      subject_id: `alpha/widget-preset/${targetId}`,
    }),
  ])
  expect(JSON.parse(rows[0]!.reason)).toEqual({
    operation: 'save-preset',
    outcome: 'saved',
    revision: 1,
    watchedTypeCount: null,
  })
  expect(
    (
      await connection`select count(*)::integer as count from schema_migrations where name = '022_module_configuration_audit.sql'`
    )[0]!.count,
  ).toBe(1)
  expect(
    (
      await connection`select count(*)::integer as count from organization_audit_events where reason = 'Before upgrade'`
    )[0]!.count,
  ).toBe(1)
  await expect(
    connection`update organization_audit_events set reason = 'Changed' where event_type = 'module.configuration.changed'`,
  ).rejects.toThrow('append-only')
})

test('audit failure rolls back the restricted module routine', async () => {
  await connection
    .unsafe(`CREATE FUNCTION reject_configuration_audit() RETURNS trigger LANGUAGE plpgsql AS $body$ BEGIN RAISE EXCEPTION 'audit rejected'; END $body$;
    CREATE TRIGGER reject_configuration_audit BEFORE INSERT ON organization_audit_events FOR EACH ROW EXECUTE FUNCTION reject_configuration_audit();`)
    .simple()
  try {
    await expect(
      request(async () => {
        await invoke()
      }),
    ).rejects.toMatchObject({ cause: { message: 'audit rejected' } })
    expect(
      (await connection`select revision from eve_module_alpha.presets where id = ${targetId}`)[0]!
        .revision,
    ).toBe(1)
  } finally {
    await connection`drop trigger reject_configuration_audit on organization_audit_events`
  }
})

test('authorization changes after execution roll back the mutation and audit', async () => {
  let checks = 0
  await expect(
    request(
      async () => {
        await invoke()
      },
      async () => {
        checks += 1
        if (checks === 3) throw new Error('permission revoked')
      },
    ),
  ).rejects.toThrow('permission revoked')
  expect(
    (await connection`select revision from eve_module_alpha.presets where id = ${targetId}`)[0]!
      .revision,
  ).toBe(1)
})

test('rejects wrong route grants, metadata substitutions, and detached request work', async () => {
  await expect(
    request(async () => {
      await invoke(operation, 'other')
    }),
  ).rejects.toThrow('grant')
  await expect(
    request(async () => {
      await invoke({ ...operation, configurationAudit: { ...metadata, targetInput: null } })
    }),
  ).rejects.toThrow('grant')
  let release!: () => void
  let late!: Promise<unknown>
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await request(async () => {
    late = gate.then(() => invoke())
    late.catch(() => {})
  })
  release()
  await expect(late).rejects.toThrow('no longer admitted')
  await expect(
    withModuleConfigurationAuthority(
      { moduleId: 'alpha', actorUserId, organizationVersion: 2, assertCurrent: async () => {} },
      async () => {
        await invoke()
      },
    ),
  ).rejects.toThrow('organization changed')
})

test('isolates host actors across concurrent admitted requests', async () => {
  const actors = [randomUUID(), randomUUID()]
  await Promise.all(
    actors.map(async (actor) => {
      await connection`insert into users(id) values(${actor})`
      await withModuleConfigurationAuthority(
        {
          moduleId: 'alpha',
          actorUserId: actor,
          organizationVersion: 1,
          assertCurrent: async () => {},
        },
        async () => {
          await invoke()
        },
      )
    }),
  )
  const rows = await connection<
    { actor_id: string }[]
  >`select actor_id from organization_audit_events where actor_id in ${connection(actors)}`
  expect(
    rows.map(({ actor_id }) => actor_id).toSorted((left, right) => left.localeCompare(right)),
  ).toEqual(actors.toSorted((left, right) => left.localeCompare(right)))
})

test('records development override provenance with the real actor and configuration transaction', async () => {
  await withModuleConfigurationAuthority(
    {
      moduleId: 'alpha',
      actorUserId,
      organizationVersion: 1,
      developmentOverride: true,
      assertCurrent: async () => {},
    },
    async () => {
      await invoke()
    },
  )
  const [audit] = await connection<{ actor_id: string; reason: string }[]>`
    select actor_id, reason from organization_audit_events
    where event_type = 'module.configuration.changed' and reason::jsonb->>'developmentOverride' = 'true'
  `
  expect(audit?.actor_id).toBe(actorUserId)
  const [preset] = await connection<{ revision: number }[]>`
    select revision from eve_module_alpha.presets where id = ${targetId}
  `
  expect(JSON.parse(audit!.reason)).toMatchObject({
    developmentOverride: true,
    operation: 'save-preset',
    outcome: 'saved',
    revision: preset!.revision,
  })
})

test('real member permission rechecks share the locked configuration transaction and roll back revoked access', async () => {
  const manager = randomUUID()
  const group = randomUUID()
  const bundle = randomUUID()
  const target = randomUUID()
  await reconcileInstalledModules(connection)
  await reconcileInstalledModuleSections(connection)
  await connection`insert into users(id) values(${manager})`
  await connection`insert into organization_account_compliance (deployment_id, organization_version, user_id, state, evidence_freshness, evidence_at, access_valid_until)
    values (1, 1, ${manager}, 'compliant', 'fresh', now(), now() + interval '1 hour')`
  await connection`insert into organization_permission_bundles (bundle_id, organization_version, name, created_by_user_id) values (${bundle}, 1, 'Market managers', ${manager})`
  await connection`insert into organization_permission_bundle_entries (bundle_id, organization_version, permission_type, publisher_package, module_id, permission_key) values (${bundle}, 1, 'module', '@eve-space/market-manifest', 'market', 'market.manage')`
  await connection`insert into organization_groups (group_id, organization_version, name, created_by_user_id) values (${group}, 1, 'Market managers', ${manager})`
  await connection`insert into organization_group_permission_bundles (group_id, bundle_id, organization_version) values (${group}, ${bundle}, 1)`
  await connection`insert into organization_group_assignments (group_id, organization_version, user_id, assignment_source, assigned_actor_type, assigned_by_user_id, reason, expires_at)
    values (${group}, 1, ${manager}, 'manual', 'user', ${manager}, 'Test grant', now() + interval '1 hour')`
  const session = {
    userId: manager,
    mainCharacter: { characterId: 1, name: 'Manager', corporationId: 98000001, allianceId: null },
  }
  const admission = await admitModuleRead(
    {
      moduleId: 'market',
      contributionId: 'configuration',
      readId: 'configuration',
      strategy: 'organization-member',
      organization: {
        publisherPackage: '@eve-space/market-manifest',
        moduleId: 'market',
        audience: 'member',
        requiredPermission: 'market.manage',
      },
    },
    session,
  )
  if (!admission.admitted) throw new Error('Fixture manager was not admitted')
  const guard = createModuleReadGuard(admission.binding, async () => session)
  const write = createAuditedModuleRouteInvoker(connection, 'alpha', 'manage', [operation], vi.fn())
  for (const loss of [null, 'permission', 'compliance'] as const) {
    let checks = 0
    const command = withModuleConfigurationAuthority(
      {
        moduleId: 'alpha',
        actorUserId: manager,
        organizationVersion: 1,
        assertCurrent: async (transaction) => {
          checks++
          if (transaction) await transaction.execute(sql`set local lock_timeout = '2s'`)
          if (checks === 3 && loss === 'permission')
            await transaction!.execute(
              sql`update organization_group_assignments set expires_at = now() where user_id = ${manager}`,
            )
          if (checks === 3 && loss === 'compliance')
            await transaction!.execute(
              sql`update organization_account_compliance set access_valid_until = now() where user_id = ${manager}`,
            )
          await guard.assertCurrent(undefined, transaction)
        },
      },
      async () => {
        await write(operation, { id: target, revision: 1 })
      },
    )
    const code =
      loss === 'compliance'
        ? 'ORGANIZATION_COMPLIANCE_REQUIRED'
        : 'ORGANIZATION_PERMISSION_REQUIRED'
    const expected = loss
      ? { status: 'rejected', reason: { denial: { body: { code } } } }
      : { status: 'fulfilled' }
    expect(await Promise.allSettled([command])).toMatchObject([expected])
    const [preset] =
      await connection`select revision from eve_module_alpha.presets where id = ${target}`
    expect(preset!.revision).toBe(1)
    const [audit] =
      await connection`select count(*)::integer as count from organization_audit_events where actor_id = ${manager} and event_type = 'module.configuration.changed'`
    expect(audit!.count).toBe(1)
  }
})
