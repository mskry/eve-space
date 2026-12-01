import type { PlatformPersistenceMethodsFor } from '@eve-space/platform-module-contract/persistence'
import { definePlatformPersistenceOperation } from '@eve-space/platform-module-server'
import { z } from 'zod'
import {
  marketWidgetDefinition,
  marketWidgetPreset,
  marketWidgetDashboardEntries,
  marketWidgetDefaultDashboard,
} from './widget-representation.js'
import { marketCollectionBounds } from './market-bounds.js'

const revision = z.number().int().nonnegative().safe()
const outcome = z.strictObject({
  outcome: z.enum(['saved', 'deleted', 'stale', 'not-found', 'full', 'unchanged']),
  revision: z.nullable(revision),
})
const presetKey = { presetId: z.uuid(), expectedRevision: revision }

export const listMarketWidgetPresetsOperation = definePlatformPersistenceOperation({
  id: 'list-market-widget-presets',
  method: 'listMarketWidgetPresets',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({ enabledOnly: z.boolean() }),
  outputSchema: z.array(marketWidgetPreset).max(24),
  maximumInputBytes: 256,
  maximumOutputBytes: 262144,
})
export const saveMarketWidgetPresetOperation = definePlatformPersistenceOperation({
  id: 'save-market-widget-preset',
  method: 'saveMarketWidgetPreset',
  mode: 'write',
  revision: 1,
  configurationAudit: { targetKind: 'widget-preset', targetInput: 'presetId' },
  inputSchema: z.strictObject(presetKey).extend({
    definition: marketWidgetDefinition,
    requestId: z.uuid(),
  }),
  outputSchema: outcome,
  maximumInputBytes: 16384,
  maximumOutputBytes: 512,
})
export const deleteMarketWidgetPresetOperation = definePlatformPersistenceOperation({
  id: 'delete-market-widget-preset',
  method: 'deleteMarketWidgetPreset',
  mode: 'write',
  revision: 1,
  configurationAudit: { targetKind: 'widget-preset', targetInput: 'presetId' },
  inputSchema: z.strictObject(presetKey),
  outputSchema: outcome,
  maximumInputBytes: 256,
  maximumOutputBytes: 512,
})
export const readMarketWidgetDefaultDashboardOperation = definePlatformPersistenceOperation({
  id: 'read-market-widget-default-dashboard',
  method: 'readMarketWidgetDefaultDashboard',
  mode: 'read',
  revision: 1,
  inputSchema: z.strictObject({}),
  outputSchema: marketWidgetDefaultDashboard,
  maximumInputBytes: 128,
  maximumOutputBytes: 2048,
})
export const saveMarketWidgetDefaultDashboardOperation = definePlatformPersistenceOperation({
  id: 'save-market-widget-default-dashboard',
  method: 'saveMarketWidgetDefaultDashboard',
  mode: 'write',
  revision: 1,
  configurationAudit: { targetKind: 'widget-default-dashboard', targetInput: null },
  inputSchema: z.strictObject({
    expectedRevision: revision,
    entries: marketWidgetDashboardEntries,
  }),
  outputSchema: outcome,
  maximumInputBytes: 2048,
  maximumOutputBytes: 512,
})
export const replaceMarketWidgetWatchListOperation = definePlatformPersistenceOperation({
  id: 'replace-market-widget-watch-list',
  method: 'replaceMarketWidgetWatchList',
  mode: 'write',
  revision: 1,
  configurationAudit: {
    targetKind: 'market-profile',
    targetInput: 'profileId',
    watchedTypesInput: 'watchedTypeIds',
  },
  inputSchema: z.strictObject({
    profileId: z.uuid(),
    expectedRevision: revision,
    watchedTypeIds: z
      .array(z.number().int().positive().safe())
      .min(1)
      .max(marketCollectionBounds.maximumWatchedTypesPerProfile)
      .refine((values) => new Set(values).size === values.length),
    requestId: z.uuid(),
  }),
  outputSchema: outcome,
  maximumInputBytes: 2048,
  maximumOutputBytes: 512,
})
export const scheduleMarketWidgetMaterializationsOperation = definePlatformPersistenceOperation({
  id: 'schedule-market-widget-materializations',
  method: 'scheduleMarketWidgetMaterializations',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject({
    profileId: z.uuid(),
    generationId: z.uuid().optional(),
    observationId: z.uuid().optional(),
    publication: z.boolean().optional(),
  }),
  outputSchema: z.strictObject({ scheduled: z.literal(true) }),
  maximumInputBytes: 512,
  maximumOutputBytes: 128,
})
export const pruneMarketWidgetRevisionsOperation = definePlatformPersistenceOperation({
  id: 'prune-market-widget-revisions',
  method: 'pruneMarketWidgetRevisions',
  mode: 'write',
  revision: 1,
  inputSchema: z.strictObject({ profileId: z.uuid() }),
  outputSchema: z.strictObject({ pruned: z.literal(true) }),
  maximumInputBytes: 256,
  maximumOutputBytes: 128,
})
const operations = {
  'list-market-widget-presets': listMarketWidgetPresetsOperation,
  'save-market-widget-preset': saveMarketWidgetPresetOperation,
  'delete-market-widget-preset': deleteMarketWidgetPresetOperation,
  'read-market-widget-default-dashboard': readMarketWidgetDefaultDashboardOperation,
  'save-market-widget-default-dashboard': saveMarketWidgetDefaultDashboardOperation,
  'replace-market-widget-watch-list': replaceMarketWidgetWatchListOperation,
} as const
export type MarketWidgetConfigurationReads = PlatformPersistenceMethodsFor<
  typeof operations,
  readonly ['list-market-widget-presets', 'read-market-widget-default-dashboard']
>
export type MarketWidgetConfigurationWrites = PlatformPersistenceMethodsFor<
  typeof operations,
  readonly [
    'save-market-widget-preset',
    'delete-market-widget-preset',
    'save-market-widget-default-dashboard',
    'replace-market-widget-watch-list',
  ]
>
