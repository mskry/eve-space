import { definePlatformPersistenceOperation } from '@eve-space/platform-module-server'
import type { PlatformPersistenceMethodsFor } from '@eve-space/platform-module-contract/persistence'
import { z } from 'zod'
import { intelligenceTime } from './intelligence-report.js'
export const readMarketWidgetHealthOperation = definePlatformPersistenceOperation({
  id: 'read-market-widget-health',
  method: 'readMarketWidgetHealth',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({ profileId: z.uuid() }),
  outputSchema: z
    .array(
      z.strictObject({
        workId: z.uuid(),
        kind: z.enum(['ranked-report', 'book-summary']),
        presetId: z.uuid().nullable(),
        presetRevision: z.number().int().positive().safe().nullable(),
        generationId: z.uuid().nullable(),
        observationId: z.uuid().nullable(),
        typeId: z.number().int().positive().safe().nullable(),
        firstPendingAt: intelligenceTime,
        lastAttemptAt: z.nullable(intelligenceTime),
        completedAt: z.nullable(intelligenceTime),
        nextAttemptAt: intelligenceTime,
        failureCount: z.number().int().nonnegative().max(1000000),
        lastFailureClass: z.string().max(100).nullable(),
      }),
    )
    .max(512),
  maximumInputBytes: 256,
  maximumOutputBytes: 524288,
})
export type MarketWidgetHealthReads = PlatformPersistenceMethodsFor<
  { 'read-market-widget-health': typeof readMarketWidgetHealthOperation },
  readonly ['read-market-widget-health']
>
