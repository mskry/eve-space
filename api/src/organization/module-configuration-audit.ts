import type { DatabaseTransaction } from '../db/client.js'
import { appendOrganizationAuditEvent } from './audit.js'

interface ModuleConfigurationAudit {
  readonly actorUserId: string
  readonly organizationVersion: number
  readonly policyVersion: number
  readonly moduleId: string
  readonly operationId: string
  readonly targetKind: string
  readonly targetId: string
  readonly outcome: 'saved' | 'deleted' | 'stale' | 'not-found' | 'full' | 'unchanged'
  readonly revision: number | null
  readonly watchedTypeCount: number | null
  readonly developmentOverride?: boolean
}

export const appendModuleConfigurationAudit = (
  transaction: DatabaseTransaction,
  decision: ModuleConfigurationAudit,
) =>
  appendOrganizationAuditEvent(transaction, {
    actorId: decision.actorUserId,
    actorType: 'user',
    deploymentId: 1,
    eventType: 'module.configuration.changed',
    occurredAt: new Date(),
    organizationVersion: decision.organizationVersion,
    policyVersion: decision.policyVersion,
    subjectType: 'module_configuration',
    subjectId: `${decision.moduleId}/${decision.targetKind}/${decision.targetId}`,
    outcome:
      decision.outcome === 'saved' || decision.outcome === 'deleted' ? 'transitioned' : 'denied',
    reason: JSON.stringify({
      operation: decision.operationId,
      outcome: decision.outcome,
      revision: decision.revision,
      watchedTypeCount: decision.watchedTypeCount,
      ...(decision.developmentOverride && { developmentOverride: true }),
    }),
  })
