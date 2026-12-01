import { expect, test, vi } from 'vitest'
import { readMarketWidgetHealth } from '../src/widget-health-reads.js'
test('full-region health reports book state even without watched IDs and all reads stay profile-bound', async () => {
  const profile = {
    profileId: crypto.randomUUID(),
    revision: 1,
    regionId: 10000002,
    mode: 'region' as const,
    enabled: true,
    stationIds: [],
    watchedTypeIds: [],
    nextDueAt: null,
    lastFailureClass: null,
  }
  const persistence = {
    listMarketProfiles: vi.fn().mockResolvedValue([profile]),
    listMarketWidgetPresets: vi.fn().mockResolvedValue([]),
    readMarketObservation: vi.fn().mockResolvedValue(null),
    readMarketReplacementStatus: vi.fn().mockResolvedValue(null),
    readMarketIntelligenceCoverage: vi.fn().mockResolvedValue({ live: { eligibleCount: 0 } }),
    readMarketWidgetHealth: vi.fn().mockResolvedValue([]),
    readMarketWidgetDefaultDashboard: vi.fn(),
  }
  const result = await readMarketWidgetHealth(persistence)
  expect(result[0]?.books).toMatchObject([{ typeId: 34, state: { status: 'uncollected' } }])
  expect(persistence.readMarketObservation).toHaveBeenCalledWith({
    profileId: profile.profileId,
    typeId: 34,
    observationId: null,
  })
  expect(persistence.readMarketWidgetHealth).toHaveBeenCalledWith({ profileId: profile.profileId })
})
