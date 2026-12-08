import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createFeatureExecutionMock } from '../support/mock-feature-execution.js'

const mocks = vi.hoisted(() => ({
  executeRepresentation: vi.fn(),
  loadLocationLabels: vi.fn(),
  loadShipType: vi.fn(),
}))

vi.mock('../../src/esi-gateway/feature-execution.js', () =>
  createFeatureExecutionMock(mocks.executeRepresentation),
)
vi.mock('../../src/universe/static-location-labels.js', () => ({
  loadStaticLocationLabels: mocks.loadLocationLabels,
}))
vi.mock('../../src/universe/static-character-labels.js', () => ({
  loadObservedShipType: mocks.loadShipType,
}))

const characterId = 90_000_001
const subjectLifecycleId = '11111111-1111-4111-8111-111111111111'
const freshness = {
  cachedUntil: '2026-09-01T11:10:00.000Z',
  quota: {},
  source: 'esi' as const,
  stale: false,
  validatedAt: '2026-09-01T11:00:00.000Z',
}

const system = {
  kind: 'solar_system',
  locationId: 30_000_142,
  solarSystemId: 30_000_142,
  solarSystemName: 'Jita',
  solarSystemSecurityStatus: 0.945,
}
const station = {
  kind: 'station',
  locationId: 60_003_768,
  name: 'Jita IV - Moon 4',
  solarSystemId: 30_000_142,
}

beforeEach(() => {
  mocks.executeRepresentation.mockImplementation((definition) => {
    if (definition.operation === 'location') {
      return Promise.resolve(result({ solarSystemId: 30_000_142, stationId: 60_003_768 }))
    }
    if (definition.operation === 'ship') {
      return Promise.resolve(result({ name: 'My Pod', typeId: 670 }))
    }
    throw new Error(`Unexpected operation ${definition.operation}`)
  })
  mocks.loadLocationLabels.mockResolvedValue({ rows: [system, station] })
  mocks.loadShipType.mockResolvedValue({ groupId: 29, name: 'Capsule' })
})

describe('character overview resources', () => {
  test('enriches an admitted location and retains ESI observation metadata', async () => {
    const { getCharacterLocation } = await import('../../src/characters/overview.js')

    await expect(getCharacterLocation(characterId, subjectLifecycleId)).resolves.toMatchObject({
      locationType: 'station',
      solarSystemId: 30_000_142,
      solarSystemName: 'Jita',
      solarSystemSecurityStatus: 0.945,
      stale: false,
      validatedAt: freshness.validatedAt,
      stationId: 60_003_768,
      stationName: 'Jita IV - Moon 4',
    })
    expect(mocks.loadLocationLabels).toHaveBeenCalledWith([30_000_142, 60_003_768])
    expect(mocks.executeRepresentation).toHaveBeenCalledOnce()
    expect(mocks.executeRepresentation).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'location' }),
      { characterId, subjectLifecycleId },
      { subjectLifecycleId },
    )
  })

  test.each([
    ['structure', { solarSystemId: 30_000_142, structureId: 1_035_466_617_946 }],
    ['space', { solarSystemId: 30_000_142 }],
  ] as const)('classifies the current location as %s', async (locationType, position) => {
    mocks.executeRepresentation.mockResolvedValueOnce(result(position))
    mocks.loadLocationLabels.mockResolvedValueOnce({ rows: [system] })
    const { getCharacterLocation } = await import('../../src/characters/overview.js')

    await expect(getCharacterLocation(characterId, subjectLifecycleId)).resolves.toMatchObject({
      locationType,
    })
    expect(mocks.loadLocationLabels).toHaveBeenCalledWith([30_000_142])
  })

  test.each([[system], [system, { ...station, solarSystemId: 30_000_001 }]])(
    'keeps station identity when no matching label is available',
    async (...rows) => {
      mocks.loadLocationLabels.mockResolvedValueOnce({ rows })
      const { getCharacterLocation } = await import('../../src/characters/overview.js')

      const location = await getCharacterLocation(characterId, subjectLifecycleId)
      expect(location.stationId).toBe(60_003_768)
      expect(location.stationName).toBeUndefined()
    },
  )

  test('reports an unavailable location when its system is absent', async () => {
    mocks.loadLocationLabels.mockResolvedValueOnce({ rows: [station] })
    const { getCharacterLocation } = await import('../../src/characters/overview.js')

    await expect(getCharacterLocation(characterId, subjectLifecycleId)).rejects.toThrow(
      'Observed solar system is unavailable',
    )
  })

  test('uses the mapped type result for ship presentation', async () => {
    const { getCharacterShip } = await import('../../src/characters/overview.js')

    await expect(getCharacterShip(characterId, subjectLifecycleId)).resolves.toMatchObject({
      groupId: 29,
      name: 'My Pod',
      typeId: 670,
      typeName: 'Capsule',
    })
    expect(mocks.loadShipType).toHaveBeenCalledWith(670)
    expect(mocks.executeRepresentation).toHaveBeenCalledOnce()
  })
})

function result<Data>(data: Data) {
  return { data, ...freshness }
}
