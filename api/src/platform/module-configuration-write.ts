import type {
  PlatformInstalledPersistenceOperationDescriptor,
  PlatformPersistenceOperationInvoker,
} from '@eve-space/platform-module-server'
import { drizzle } from 'drizzle-orm/postgres-js'
import type postgres from 'postgres'
import { z } from 'zod'
import { canonicalizePlatformConfigurationAudit } from '@eve-space/platform-module-contract/persistence'
import type { DatabaseTransaction } from '../db/client.js'
import * as schema from '../db/schema.js'
import { createTransactionScopedModulePersistenceOperationInvoker } from '../db/module-persistence-operation-transaction.js'
import { lockCurrentOrganization } from '../organization/organization-lock.js'
import { appendModuleConfigurationAudit } from '../organization/module-configuration-audit.js'
import { currentModuleConfigurationAuthority } from './module-configuration-context.js'

const resultSchema = z.object({
  outcome: z.enum(['saved', 'deleted', 'stale', 'not-found', 'full', 'unchanged']),
  revision: z.number().int().nonnegative().safe().nullable(),
})
const targetSchema = z.union([
  z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9-]+$/),
  z.number().int().positive(),
])
const configurationInputSchema = z.record(z.string(), z.json())
type ConfigurationAuditInput = z.infer<typeof configurationInputSchema>

const watchedTypesSchema = z.array(z.number().int().positive()).max(10000)

const auditTarget = (
  operation: PlatformInstalledPersistenceOperationDescriptor,
  values: ConfigurationAuditInput,
) => {
  const metadata = operation.configurationAudit!
  return {
    targetId:
      metadata.targetInput === null
        ? 'default'
        : String(targetSchema.parse(values[metadata.targetInput])),
    watchedTypeCount: metadata.watchedTypesInput
      ? watchedTypesSchema.parse(values[metadata.watchedTypesInput]).length
      : null,
  }
}

const assertAuditGrant = (
  operation: PlatformInstalledPersistenceOperationDescriptor,
  moduleId: string,
  routeId: string,
) => {
  if (
    operation.moduleId !== moduleId ||
    operation.mode !== 'write' ||
    !operation.grants.routes.includes(routeId) ||
    !operation.configurationAudit ||
    !operation.definition.configurationAudit ||
    JSON.stringify(canonicalizePlatformConfigurationAudit(operation.configurationAudit)) !==
      JSON.stringify(
        canonicalizePlatformConfigurationAudit(operation.definition.configurationAudit),
      )
  ) {
    throw new Error('Missing installed configuration write grant')
  }
}

export const createAuditedModuleRouteInvoker =
  (
    connection: postgres.Sql,
    moduleId: string,
    routeId: string,
    operations: readonly PlatformInstalledPersistenceOperationDescriptor[],
    ordinary: PlatformPersistenceOperationInvoker,
  ): PlatformPersistenceOperationInvoker =>
  async (operation, input) => {
    if (!operation.configurationAudit && !operation.definition.configurationAudit)
      return ordinary(operation, input)
    if (!operations.includes(operation) || !operation.configurationAudit)
      throw new Error('Missing installed configuration audit')
    assertAuditGrant(operation, moduleId, routeId)
    const authority = currentModuleConfigurationAuthority()
    if (!authority?.active || authority.moduleId !== moduleId)
      throw new Error('Configuration request is no longer admitted')
    const assertCurrent = async (transaction?: DatabaseTransaction) => {
      if (!authority.active) throw new Error('Configuration request is no longer active')
      await authority.assertCurrent(transaction)
    }
    await assertCurrent()
    const target = auditTarget(
      operation,
      configurationInputSchema.parse(operation.definition.inputSchema.parse(input)),
    )
    return connection.begin(async (transaction) => {
      const driver: unknown = Object.assign(transaction, { options: connection.options })
      // SAFETY: Drizzle uses this active transaction's query methods and the owning client's codecs.
      const database: unknown = drizzle(driver as postgres.Sql, { schema })
      // SAFETY: this adapter's queries run on connection.begin; the host owns commit and rollback.
      const core = database as DatabaseTransaction
      const organization = await lockCurrentOrganization(core)
      if (organization.organizationVersion !== authority.organizationVersion)
        throw new Error('Configuration organization changed')
      await assertCurrent(core)
      const scoped = createTransactionScopedModulePersistenceOperationInvoker(
        transaction,
        moduleId,
        operations,
      )
      try {
        const result = await scoped.invoke(operation, input)
        const decision = resultSchema.parse(result)
        await assertCurrent(core)
        await appendModuleConfigurationAudit(core, {
          ...target,
          ...decision,
          actorUserId: authority.actorUserId,
          developmentOverride: authority.developmentOverride,
          organizationVersion: organization.organizationVersion,
          policyVersion: organization.policyVersion,
          moduleId,
          operationId: operation.operationId,
          targetKind: operation.configurationAudit!.targetKind,
        })
        await assertCurrent(core)
        return result
      } finally {
        scoped.close()
      }
    })
  }
