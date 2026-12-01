import { z } from 'zod'
import {
  intelligenceQuantity,
  storedIntelligenceMetrics,
  intelligenceSourceState,
} from './intelligence-representation.js'

export const intelligenceId = z.number().int().positive().safe()
export const intelligenceTime = z.iso.datetime({ offset: true })
export const intelligenceCatalogueRevision = z.strictObject({
  buildNumber: intelligenceId,
  ingestVersion: intelligenceId,
  ingestedAt: intelligenceTime,
})
const postgresTimestamp =
  /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})(?::?(\d{2}))?$/
/**
 * Core data reports SDE ingestion times in PostgreSQL text form (`2026-09-28 20:31:57.967648+00`).
 * Intelligence stores and compares them as ISO 8601, so rewrite the separator and offset only;
 * the digits, and therefore equality between two readings of one revision, are preserved.
 */
export const normalizeIntelligenceCatalogueRevision = <
  Revision extends { readonly ingestedAt: string },
>(
  revision: Revision,
): Revision => {
  const match = postgresTimestamp.exec(revision.ingestedAt)
  if (!match) return revision
  const [, date, time, hours, minutes] = match
  return { ...revision, ingestedAt: `${date}T${time}${hours}:${minutes ?? '00'}` }
}
export const intelligenceHistorySource = z.strictObject({
  state: intelligenceSourceState,
  validatedAt: z.nullable(intelligenceTime),
  freshUntil: z.nullable(intelligenceTime),
  contentRevision: intelligenceQuantity,
  lastAttemptAt: z.nullable(intelligenceTime),
  lastFailureClass: z.string().max(100).nullable(),
})
export const intelligenceBookSource = z.strictObject({
  observationId: z.uuid(),
  observedAt: intelligenceTime,
  validatedAt: intelligenceTime,
  freshUntil: intelligenceTime,
})
export const intelligenceGeneration = z.strictObject({
  generationId: z.uuid(),
  profileId: z.uuid(),
  profileRevision: intelligenceQuantity,
  policyRevision: intelligenceQuantity,
  catalogueRevision: intelligenceCatalogueRevision,
  formulaVersion: z.literal(1),
  anchorDate: z.iso.date(),
  regionId: intelligenceId,
  bookScope: z.enum(['region', 'stations', 'global-plex']),
  historyScope: z.enum(['region', 'global-plex']),
  targetCount: z.number().int().min(0).max(32000),
  excludedTypeCount: z.number().int().min(0).max(32000),
  createdAt: intelligenceTime,
  publishedAt: intelligenceTime,
  expiresAt: z.nullable(intelligenceTime),
})
export const intelligenceRow = z.strictObject({
  typeId: intelligenceId,
  groupId: intelligenceId,
  name: z.string().min(1).max(500),
  historySource: intelligenceHistorySource,
  bookSource: z.nullable(intelligenceBookSource),
  metrics: storedIntelligenceMetrics,
})
export const intelligenceCoverageCounts = z.strictObject({
  eligibleCount: z.number().int().min(0).max(32000),
  neverAttempted: z.number().int().min(0).max(32000),
  freshSuccess: z.number().int().min(0).max(32000),
  staleSuccess: z.number().int().min(0).max(32000),
  failedWithoutSuccess: z.number().int().min(0).max(32000),
  emptySource: z.number().int().min(0).max(32000),
  failedLastAttempt: z.number().int().min(0).max(32000),
  latestAttemptAt: z.nullable(intelligenceTime),
  oldestDueAt: z.nullable(intelligenceTime),
})

export type IntelligenceGeneration = z.infer<typeof intelligenceGeneration>
