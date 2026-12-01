import type { PlatformPersistenceMethodsFor } from '@eve-space/platform-module-contract/persistence'
import {
  definePlatformPersistenceOperation,
  platformPersistencePayloadMaximumBytes,
} from '@eve-space/platform-module-server'
import { z } from 'zod'
import { intelligenceId, intelligenceTime, intelligenceGeneration } from './intelligence-report.js'
import {
  marketWidgetDefinition,
  marketWidgetRankedResult,
  marketWidgetBookInput,
  marketWidgetBookSummary,
  marketWidgetResultEnvelope,
} from './widget-representation.js'

const fence = { profileId: z.uuid(), profileRevision: intelligenceId }
const attempt = {
  profileId: fence.profileId,
  profileRevision: fence.profileRevision,
  attemptId: z.uuid(),
}
const completion = {
  profileId: attempt.profileId,
  profileRevision: attempt.profileRevision,
  attemptId: attempt.attemptId,
  workId: z.uuid(),
}
const work = z.strictObject({
  workId: z.uuid(),
  kind: z.enum(['ranked-report', 'book-summary']),
  presetId: z.uuid().nullable(),
  presetRevision: z.nullable(intelligenceId),
  definition: z.nullable(marketWidgetDefinition),
  generation: z.nullable(intelligenceGeneration),
  observationId: z.uuid().nullable(),
  typeId: z.nullable(intelligenceId),
})

export const listDueMarketPresetMaterializationsOperation = definePlatformPersistenceOperation({
  id: 'list-due-market-preset-materializations',
  method: 'listDueMarketPresetMaterializations',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({ now: intelligenceTime }),
  outputSchema: z
    .array(
      z.strictObject({
        profileId: z.uuid(),
        revision: intelligenceId,
        nextDueAt: intelligenceTime,
      }),
    )
    .max(4),
  maximumInputBytes: 256,
  maximumOutputBytes: 4096,
})
export const selectMarketWidgetWorkOperation = definePlatformPersistenceOperation({
  id: 'select-market-widget-work',
  method: 'selectMarketWidgetWork',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject(fence).extend({
    reconciliationDue: z.boolean(),
    historyDue: z.boolean(),
  }),
  outputSchema: z.strictObject({
    kind: z.enum(['reconciliation', 'history', 'derivation', 'materialization']).nullable(),
  }),
  maximumInputBytes: 512,
  maximumOutputBytes: 256,
})
export const beginMarketWidgetMaterializationOperation = definePlatformPersistenceOperation({
  id: 'begin-market-widget-materialization',
  method: 'beginMarketWidgetMaterialization',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject(attempt),
  outputSchema: z.nullable(work),
  maximumInputBytes: 512,
  maximumOutputBytes: 32768,
})
export const readMarketWidgetBookInputOperation = definePlatformPersistenceOperation({
  id: 'read-market-widget-book-input',
  method: 'readMarketWidgetBookInput',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({ workId: z.uuid() }),
  outputSchema: z.nullable(marketWidgetBookInput),
  maximumInputBytes: 256,
  maximumOutputBytes: 4096,
})
export const completeMarketWidgetMaterializationOperation = definePlatformPersistenceOperation({
  id: 'complete-market-widget-materialization',
  method: 'completeMarketWidgetMaterialization',
  mode: 'write',
  revision: 1,
  inputSchema: z.discriminatedUnion('kind', [
    z.strictObject(completion).extend({
      kind: z.literal('ranked-report'),
      result: marketWidgetRankedResult,
    }),
    z.strictObject(completion).extend({
      kind: z.literal('book-summary'),
      summary: marketWidgetBookSummary,
    }),
  ]),
  outputSchema: z.strictObject({ outcome: z.enum(['completed', 'obsolete']) }),
  maximumInputBytes: platformPersistencePayloadMaximumBytes,
  maximumOutputBytes: 256,
})
export const failMarketWidgetMaterializationOperation = definePlatformPersistenceOperation({
  id: 'fail-market-widget-materialization',
  method: 'failMarketWidgetMaterialization',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject({
    workId: z.uuid(),
    attemptId: z.uuid(),
    failureClass: z.enum(['mapping-failed', 'persistence-failed', 'source-unavailable', 'unknown']),
  }),
  outputSchema: z.strictObject({ outcome: z.enum(['recorded', 'obsolete']) }),
  maximumInputBytes: 512,
  maximumOutputBytes: 256,
})
export const readMarketWidgetPresetResultOperation = definePlatformPersistenceOperation({
  id: 'read-market-widget-preset-result',
  method: 'readMarketWidgetPresetResult',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({ presetId: z.uuid(), generationId: z.uuid().nullable() }),
  outputSchema: marketWidgetResultEnvelope,
  maximumInputBytes: 256,
  maximumOutputBytes: platformPersistencePayloadMaximumBytes,
})
export const readMarketWidgetBookSummaryOperation = definePlatformPersistenceOperation({
  id: 'read-market-widget-book-summary',
  method: 'readMarketWidgetBookSummary',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({
    profileId: z.uuid(),
    typeId: intelligenceId,
    observationId: z.uuid().nullable(),
  }),
  outputSchema: z.nullable(marketWidgetBookSummary),
  maximumInputBytes: 256,
  maximumOutputBytes: 4096,
})
export const cleanupMarketWidgetMaterializationsOperation = definePlatformPersistenceOperation({
  id: 'cleanup-market-widget-materializations',
  method: 'cleanupMarketWidgetMaterializations',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject({}),
  outputSchema: z.strictObject({ cleaned: z.literal(true) }),
  maximumInputBytes: 128,
  maximumOutputBytes: 128,
})
const operations = {
  'cleanup-market-widget-materializations': cleanupMarketWidgetMaterializationsOperation,
  'list-due-market-preset-materializations': listDueMarketPresetMaterializationsOperation,
  'select-market-widget-work': selectMarketWidgetWorkOperation,
  'begin-market-widget-materialization': beginMarketWidgetMaterializationOperation,
  'read-market-widget-book-input': readMarketWidgetBookInputOperation,
  'complete-market-widget-materialization': completeMarketWidgetMaterializationOperation,
  'fail-market-widget-materialization': failMarketWidgetMaterializationOperation,
  'read-market-widget-preset-result': readMarketWidgetPresetResultOperation,
  'read-market-widget-book-summary': readMarketWidgetBookSummaryOperation,
} as const
export type MarketWidgetMaterializationReads = PlatformPersistenceMethodsFor<
  typeof operations,
  readonly ['list-due-market-preset-materializations', 'read-market-widget-book-input']
>
export type MarketWidgetMaterializationWrites = PlatformPersistenceMethodsFor<
  typeof operations,
  readonly [
    'cleanup-market-widget-materializations',
    'select-market-widget-work',
    'begin-market-widget-materialization',
    'complete-market-widget-materialization',
    'fail-market-widget-materialization',
  ]
>
export type MarketWidgetPublicReads = PlatformPersistenceMethodsFor<
  typeof operations,
  readonly ['read-market-widget-preset-result', 'read-market-widget-book-summary']
>
