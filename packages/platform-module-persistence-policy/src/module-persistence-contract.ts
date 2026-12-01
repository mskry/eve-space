import { createHash } from 'node:crypto'
import { canonicalizePlatformConfigurationAudit } from '@eve-space/platform-module-contract/persistence'
import type {
  PlatformConfigurationAudit,
  PlatformPersistenceOperationMode,
} from '@eve-space/platform-module-contract/persistence'

interface ModulePersistenceContractOperation {
  readonly moduleId: string
  readonly operationId: string
  readonly method?: string
  readonly revision: number
  readonly mode: PlatformPersistenceOperationMode
  readonly migration: string
  readonly schemaName: string
  readonly routineName: string
  readonly definitionFingerprint: string
  readonly configurationAudit?: PlatformConfigurationAudit
  readonly grants?: {
    readonly routes: readonly string[]
    readonly activityProviders: readonly string[]
    readonly resourceProjections: readonly string[]
    readonly resourceMaterializations: readonly string[]
    readonly graphqlReads?: readonly string[]
    readonly inventoryProviders?: readonly string[]
  }
}

export function createModulePersistenceContractFingerprint(
  operations: readonly ModulePersistenceContractOperation[],
  moduleIds: readonly string[] = [...new Set(operations.map(({ moduleId }) => moduleId))],
) {
  // Operation field order defines the persisted contract fingerprint.
  const contract = {
    moduleIds: [...moduleIds].toSorted((left, right) => left.localeCompare(right)),
    operations: operations
      .map(
        ({
          moduleId,
          operationId,
          method,
          revision,
          mode,
          migration,
          schemaName,
          routineName,
          definitionFingerprint,
          grants,
          configurationAudit,
        }) => ({
          moduleId,
          operationId,
          method: method ?? null,
          revision,
          mode,
          migration,
          schemaName,
          routineName,
          definitionFingerprint,
          ...(configurationAudit && {
            configurationAudit: canonicalizePlatformConfigurationAudit(configurationAudit),
          }),
          grants: grants
            ? {
                routes: grants.routes,
                activityProviders: grants.activityProviders,
                resourceProjections: grants.resourceProjections,
                resourceMaterializations: grants.resourceMaterializations,
                ...(grants.graphqlReads?.length && { graphqlReads: grants.graphqlReads }),
                ...(grants.inventoryProviders?.length && {
                  inventoryProviders: grants.inventoryProviders,
                }),
              }
            : null,
        }),
      )
      .toSorted((left, right) =>
        `${left.moduleId}/${left.operationId}`.localeCompare(
          `${right.moduleId}/${right.operationId}`,
        ),
      ),
  }
  return createHash('sha256').update(JSON.stringify(contract)).digest('hex')
}
