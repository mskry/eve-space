import type {
  PlatformAuthenticatedSessionRouteEnv,
  PlatformModuleRouteCapabilities,
} from '@eve-space/platform-module-contract/server'
import { zValidator } from '@eve-space/platform-module-server'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  marketWidgetDefinition,
  marketWidgetDashboardEntries,
  assertMarketWidgetReference,
} from './widget-representation.js'
import type {
  MarketWidgetConfigurationReads,
  MarketWidgetConfigurationWrites,
} from './widget-persistence.js'
import type { MarketProfileReads } from './persistence.js'
import { marketCollectionBounds } from './market-bounds.js'
import { validateMarketPublicProfile } from './profiles.js'
import { readMarketWidgetHealth } from './widget-health-reads.js'

type Capabilities = PlatformModuleRouteCapabilities<
  MarketWidgetConfigurationReads &
    MarketWidgetConfigurationWrites &
    MarketProfileReads &
    Parameters<typeof readMarketWidgetHealth>[0],
  readonly ['market-catalogue', 'market-station-regions']
>
const revision = z.number().int().nonnegative().safe()
const presetParams = z.strictObject({ presetId: z.uuid() })
const profileParams = z.strictObject({ profileId: z.uuid() })
const presetBody = z.strictObject({
  expectedRevision: revision,
  definition: marketWidgetDefinition,
})
const dashboardBody = z.strictObject({
  expectedRevision: revision,
  entries: marketWidgetDashboardEntries,
})
const watchBody = z.strictObject({
  expectedRevision: revision,
  watchedTypeIds: z
    .array(z.number().int().positive().safe())
    .min(1)
    .max(marketCollectionBounds.maximumWatchedTypesPerProfile)
    .refine((values) => new Set(values).size === values.length),
})
const mutationStatus = (outcome: string) => {
  if (outcome === 'saved' || outcome === 'deleted') return 200
  return outcome === 'not-found' ? 404 : 409
}

const publishedTypes = async (coreData: Capabilities['coreData']) => {
  const catalogue = await coreData.marketCatalogue({ kind: 'search-index' })
  if (catalogue.kind !== 'search-index' || !catalogue.complete)
    throw new Error('Market catalogue is unavailable')
  return catalogue.types.map(({ id }) => id)
}

export const widgetRoutes = ({ coreData, persistence }: Capabilities) =>
  new Hono<PlatformAuthenticatedSessionRouteEnv>()
    .get('/health', async (context) =>
      context.json({ profiles: await readMarketWidgetHealth(persistence) }),
    )
    .get('/', async (context) =>
      context.json({
        presets: await persistence.listMarketWidgetPresets({ enabledOnly: false }),
        defaultDashboard: await persistence.readMarketWidgetDefaultDashboard({}),
      }),
    )
    .put('/default-dashboard', zValidator('json', dashboardBody), async (context) => {
      const result = await persistence.saveMarketWidgetDefaultDashboard(context.req.valid('json'))
      return context.json(result, mutationStatus(result.outcome))
    })
    .put(
      '/:presetId',
      zValidator('param', presetParams),
      zValidator('json', presetBody),
      async (context) => {
        const { definition, expectedRevision } = context.req.valid('json')
        const { presetId } = context.req.valid('param')
        const profiles = await persistence.listMarketProfiles({ enabledOnly: false })
        const presets = await persistence.listMarketWidgetPresets({ enabledOnly: false })
        const types = await publishedTypes(coreData)
        try {
          assertMarketWidgetReference(
            definition,
            profiles,
            types,
            presets.find((preset) => preset.presetId === presetId)?.definition,
          )
        } catch (error) {
          if (error instanceof TypeError)
            return context.json({ code: 'INVALID_MARKET_WIDGET', message: error.message }, 400)
          throw error
        }
        const result = await persistence.saveMarketWidgetPreset({
          presetId,
          expectedRevision,
          definition,
          requestId: crypto.randomUUID(),
        })
        return context.json(result, mutationStatus(result.outcome))
      },
    )
    .delete(
      '/:presetId',
      zValidator('param', presetParams),
      zValidator('json', z.strictObject({ expectedRevision: revision })),
      async (context) => {
        const result = await persistence.deleteMarketWidgetPreset({
          ...context.req.valid('param'),
          ...context.req.valid('json'),
        })
        return context.json(result, mutationStatus(result.outcome))
      },
    )
    .put(
      '/profiles/:profileId/watch-list',
      zValidator('param', profileParams),
      zValidator('json', watchBody),
      async (context) => {
        const { profileId } = context.req.valid('param')
        const input = context.req.valid('json')
        const profiles = await persistence.listMarketProfiles({ enabledOnly: false })
        const current = profiles.find((profile) => profile.profileId === profileId)
        if (!current || current.mode !== 'watched-types')
          return context.json({ code: 'MARKET_PROFILE_UNAVAILABLE' }, 404)
        const types = await publishedTypes(coreData)
        if (input.watchedTypeIds.some((typeId) => !types.includes(typeId)))
          return context.json({ code: 'MARKET_TYPE_UNAVAILABLE' }, 400)
        try {
          await validateMarketPublicProfile(
            { ...current, watchedTypeIds: input.watchedTypeIds },
            profiles.filter((profile) => profile.profileId !== profileId),
            coreData,
          )
        } catch (error) {
          if (error instanceof TypeError || error instanceof RangeError)
            return context.json({ code: 'INVALID_MARKET_WATCH_LIST', message: error.message }, 400)
          throw error
        }
        const result = await persistence.replaceMarketWidgetWatchList({
          profileId,
          ...input,
          requestId: crypto.randomUUID(),
        })
        return context.json(result, mutationStatus(result.outcome))
      },
    )
