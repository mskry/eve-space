import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { cacheAdmissionForOrganization } from '../../../../tests/support/cache-admission'
import type { MarketWidgetResultQueryVariables } from '../src/runtime/app/market-graphql'
import type { MarketWidgetManagedPreset } from '../src/runtime/app/useMarketWidgetManagement'
import { widgetPreset, widgetPresetId, widgetResult, widgetProfileId } from './widget-fixtures'

interface WidgetBrowserVariables {
  presetId?: MarketWidgetResultQueryVariables['presetId']
  expectedRevision?: number
  definition?: MarketWidgetManagedPreset['definition']
}

interface WidgetBrowserGraphQLRequest {
  query: string
  variables?: WidgetBrowserVariables
}

const userId = '00000000-0000-4000-8000-000000000901'
const mainCharacter = {
  characterId: 90000001,
  name: 'Widget Pilot',
  corporationId: 98000001,
  allianceId: null,
  isMain: true,
}
export const secondWidgetPreset = {
  ...widgetPreset,
  presetId: '00000000-0000-4000-8000-000000000012',
  definition: { ...widgetPreset.definition, title: 'Second published report' },
}
export const widgetBrowserRequests: {
  path: string
  method: string
  operation?: string
  variables?: WidgetBrowserVariables
}[] = []
const role = (cookie: string | undefined) =>
  cookie?.match(/widget_role=(anonymous|member|manager)/)?.[1] ?? 'anonymous'
const managementPreset = (preset: typeof widgetPreset) => ({
  ...preset,
  revision: Number(preset.revision),
})
const profile = {
  profileId: widgetProfileId,
  revision: 1,
  regionId: 10000002,
  mode: 'watched-types',
  stationIds: [],
  watchedTypeIds: [34],
  enabled: true,
  nextDueAt: null,
  lastFailureClass: null,
}
export const widgetBrowserApi = new Hono()
  .use(
    '*',
    cors({
      origin: 'http://127.0.0.1:3005',
      credentials: true,
      allowHeaders: ['Content-Type'],
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  )
  .use('*', async (context, next) => {
    if (context.req.method !== 'OPTIONS')
      widgetBrowserRequests.push({ path: context.req.path, method: context.req.method })
    await next()
  })
  .get('/auth/config', (context) =>
    context.json({ configured: false, loginUrl: '', attachUrl: '' }),
  )
  .get('/auth/session', (context) =>
    context.json(
      role(context.req.header('cookie')) === 'anonymous'
        ? { authenticated: false }
        : {
            authenticated: true,
            account: { userId, mainCharacter },
            cacheAdmission: cacheAdmissionForOrganization(userId, mainCharacter.characterId),
          },
    ),
  )
  .get('/api/me/cache-admission', (context) =>
    context.json(cacheAdmissionForOrganization(userId, mainCharacter.characterId)),
  )
  .get('/api/me/characters', (context) => context.json({ characters: [mainCharacter] }))
  .get('/api/organization/context', (context) =>
    context.json({
      organization: {
        organizationVersion: 1,
        organizationType: 'corporation',
        organizationId: 98000001,
        name: 'Widget Test',
        ticker: 'WID',
      },
      memberAccess: true,
      modulePermissions: role(context.req.header('cookie')) === 'manager' ? ['market.manage'] : [],
      roles: [],
      authority: { organizationOwner: false, director: false, hr: false },
    }),
  )
  .get('/api/modules', (context) =>
    context.json({
      enabledModuleIds: ['market'],
      enabledSections: [],
      shellNavigationOrder: { dashboard: [], character: [] },
    }),
  )
  .get('/api/modules/market/catalogue/revision', (context) =>
    context.json({
      key: 'widgets',
      revision: { buildNumber: 1, ingestVersion: 6, ingestedAt: '2026-10-05T00:00:00Z' },
    }),
  )
  .get('/api/modules/market/catalogue/body/widgets/tree', (context) =>
    context.json({
      kind: 'tree',
      complete: true,
      revision: { buildNumber: 1, ingestVersion: 6, ingestedAt: '2026-10-05T00:00:00Z' },
      groups: [],
    }),
  )
  .get('/api/modules/market/widget-presets', (context) =>
    context.json({
      presets: [managementPreset(widgetPreset), managementPreset(secondWidgetPreset)],
      defaultDashboard: { revision: 1, entries: [widgetPresetId, secondWidgetPreset.presetId] },
    }),
  )
  .get('/api/modules/market/widget-presets/health', (context) =>
    context.json({
      profiles: [
        {
          profile,
          presets: [managementPreset(widgetPreset)],
          books: [],
          coverage: null,
          materializations: [],
        },
      ],
    }),
  )
  .put('/api/modules/market/widget-presets/:presetId', async (context) => {
    const variables = await context.req.json<WidgetBrowserVariables>()
    widgetBrowserRequests.push({ path: context.req.path, method: 'PUT', variables })
    return context.json({ outcome: 'saved', revision: 2 })
  })
  .post('/graphql', async (context) => {
    const input = await context.req.json<WidgetBrowserGraphQLRequest>()
    const operation = input.query.match(/query\s+(\w+)/)?.[1]
    widgetBrowserRequests.push({
      path: '/graphql',
      method: 'POST',
      operation,
      variables: input.variables,
    })
    if (operation === 'MarketWidgetLibrary')
      return context.json({
        data: {
          market: {
            widgetPresets: [widgetPreset, secondWidgetPreset],
            widgetDefaultDashboard: {
              revision: '1',
              entries: [widgetPresetId, secondWidgetPreset.presetId],
            },
          },
        },
      })
    if (operation === 'MarketWidgetResult')
      return context.json({
        data: {
          market: { widgetPresetResult: { ...widgetResult, presetId: input.variables?.presetId } },
        },
      })
    if (operation === 'MarketWidgetDefinitions')
      return context.json({
        data: {
          market: {
            intelligenceMetricDefinitions: [
              { id: 'averageDailyValueIsk', formula: 'Daily value', unit: 'ISK/day' },
              { id: 'bestAskIsk', formula: 'Best ask', unit: 'ISK' },
            ],
          },
        },
      })
    if (operation === 'MarketWidgetPreview')
      return context.json({ data: { market: { intelligence: null } } })
    if (operation === 'MarketProfiles')
      return context.json({
        data: {
          market: {
            profiles: [
              {
                profileId: widgetProfileId,
                revision: '1',
                regionId: '10000002',
                marketScope: 'region',
                mode: 'watched-types',
                stationIds: [],
                watchedTypeIds: ['34'],
              },
            ],
          },
        },
      })
    return context.json(
      { errors: [{ message: `Unexpected dashboard operation ${operation}` }] },
      400,
    )
  })
