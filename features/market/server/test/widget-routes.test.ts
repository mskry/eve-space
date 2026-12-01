import { beforeEach, expect, test, vi } from 'vitest'
import { widgetRoutes } from '../src/widget-routes.js'
const profileId = '00000000-0000-4000-8000-000000000001',
  presetId = '00000000-0000-4000-8000-000000000002'
const profile = {
  profileId,
  revision: 7,
  regionId: 10000002,
  mode: 'watched-types',
  stationIds: [60003760],
  watchedTypeIds: [34],
  enabled: true,
  lastFailureClass: null,
}
const definition = {
  profileId,
  title: 'Tritanium',
  kind: 'item-watch',
  enabled: true,
  parameters: { typeId: 34 },
}
const persistence = {
  listMarketWidgetPresets: vi.fn(),
  readMarketWidgetDefaultDashboard: vi.fn(),
  saveMarketWidgetPreset: vi.fn(),
  deleteMarketWidgetPreset: vi.fn(),
  saveMarketWidgetDefaultDashboard: vi.fn(),
  replaceMarketWidgetWatchList: vi.fn(),
  listMarketProfiles: vi.fn(),
  readMarketObservation: vi.fn(),
  readMarketReplacementStatus: vi.fn(),
  readMarketIntelligenceCoverage: vi.fn(),
  readMarketWidgetHealth: vi.fn(),
}
const coreData = { marketCatalogue: vi.fn(), marketStationRegions: vi.fn() }
const app = widgetRoutes({
  persistence,
  coreData,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
})
const put = <Body>(path: string, json: Body) =>
  app.request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(json),
  })
beforeEach(() => {
  vi.clearAllMocks()
  persistence.listMarketProfiles.mockResolvedValue([profile])
  persistence.listMarketWidgetPresets.mockResolvedValue([])
  persistence.readMarketWidgetDefaultDashboard.mockResolvedValue({ revision: 0, entries: [] })
  for (const write of [
    persistence.saveMarketWidgetPreset,
    persistence.deleteMarketWidgetPreset,
    persistence.saveMarketWidgetDefaultDashboard,
    persistence.replaceMarketWidgetWatchList,
  ])
    write.mockResolvedValue({ outcome: 'saved', revision: 8 })
  coreData.marketCatalogue.mockResolvedValue({
    kind: 'search-index',
    complete: true,
    types: [{ id: 34 }, { id: 35 }],
  })
  coreData.marketStationRegions.mockResolvedValue({
    complete: true,
    revision: { buildNumber: 42, ingestVersion: 6, ingestedAt: '2026-10-01T00:00:00Z' },
    rows: [{ stationId: 60003760, solarSystemId: 30000142, regionId: 10000002 }],
  })
})
test('validates immutable references and preserves revision fencing for CRUD and default publication', async () => {
  expect((await put(`/${presetId}`, { expectedRevision: 0, definition })).status).toBe(200)
  expect(persistence.saveMarketWidgetPreset).toHaveBeenCalledWith(
    expect.objectContaining({ presetId, expectedRevision: 0, definition }),
  )
  persistence.saveMarketWidgetPreset.mockResolvedValueOnce({ outcome: 'stale', revision: 8 })
  expect((await put(`/${presetId}`, { expectedRevision: 0, definition })).status).toBe(409)
  persistence.listMarketWidgetPresets.mockResolvedValue([{ presetId, revision: 1, definition }])
  expect(
    (
      await put(`/${presetId}`, {
        expectedRevision: 1,
        definition: {
          ...definition,
          kind: 'order-book',
          parameters: { typeId: 34, rowsPerSide: 25 },
        },
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await put(`/${presetId}`, {
        expectedRevision: 1,
        definition: { ...definition, profileId: presetId },
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await put(`/${presetId}`, {
        expectedRevision: 1,
        definition: { ...definition, parameters: { typeId: 99 } },
      })
    ).status,
  ).toBe(400)
  persistence.saveMarketWidgetDefaultDashboard.mockResolvedValueOnce({
    outcome: 'stale',
    revision: 1,
  })
  expect(
    (await put('/default-dashboard', { expectedRevision: 0, entries: [presetId] })).status,
  ).toBe(409)
  expect(
    (await put('/default-dashboard', { expectedRevision: 1, entries: [presetId, presetId] }))
      .status,
  ).toBe(400)
  expect(
    (await put('/default-dashboard', { expectedRevision: 1, entries: [presetId] })).status,
  ).toBe(200)
})
test('watch-list replacement accepts only IDs and expected revision and leaves all deployment profile fields with their owner', async () => {
  const path = `/profiles/${profileId}/watch-list`
  for (const extra of [
    { regionId: 10000043 },
    { stationIds: [] },
    { enabled: false },
    { policy: { enabled: true } },
    { mode: 'region' },
  ])
    expect(
      (await put(path, { expectedRevision: 7, watchedTypeIds: [34, 35], ...extra })).status,
    ).toBe(400)
  expect(persistence.replaceMarketWidgetWatchList).not.toHaveBeenCalled()
  expect((await put(path, { expectedRevision: 7, watchedTypeIds: [34, 35] })).status).toBe(200)
  expect(persistence.replaceMarketWidgetWatchList).toHaveBeenCalledWith({
    profileId,
    expectedRevision: 7,
    watchedTypeIds: [34, 35],
    requestId: expect.any(String),
  })
  expect(coreData.marketStationRegions).toHaveBeenCalledWith({ stationIds: profile.stationIds })
  persistence.replaceMarketWidgetWatchList.mockResolvedValueOnce({
    outcome: 'stale',
    revision: null,
  })
  expect((await put(path, { expectedRevision: 7, watchedTypeIds: [34] })).status).toBe(409)
})
