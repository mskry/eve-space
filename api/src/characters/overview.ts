import { operationRegistry } from '@evespace/esi-client/operations'
import {
  currentLocationKind,
  projectCurrentLocationIdentity,
  projectCurrentShipIdentity,
} from '@eve-space/core-eve-projections/current-observation'
import { z } from 'zod'
import {
  createCharacterEsiRead,
  toEsiReadResultMetadata,
  type EsiReadResultMetadata,
} from '../esi-gateway/feature-execution.js'
import { SdeProjectionUnavailableError } from '../universe/sde-revision-store.js'
import { loadObservedShipType } from '../universe/static-character-labels.js'
import { loadStaticLocationLabels } from '../universe/static-location-labels.js'

const characterLocationCacheSchema = z.object({
  solarSystemId: z.number(),
  stationId: z.number().optional(),
  structureId: z.number().optional(),
})

const characterLocationRead = createCharacterEsiRead({
  cacheSchema: characterLocationCacheSchema,
  descriptor: operationRegistry.GetCharactersCharacterIdLocation.transport,
  encodeRequest: (input: { characterId: number; subjectLifecycleId: string }) => ({
    path: { character_id: input.characterId },
  }),
  map: (response) => projectCurrentLocationIdentity(response.data),
  name: 'character-location-core',
  operation: 'location',
})

const characterShipCacheSchema = z.object({ name: z.string(), typeId: z.number() })

const characterShipRead = createCharacterEsiRead({
  cacheSchema: characterShipCacheSchema,
  descriptor: operationRegistry.GetCharactersCharacterIdShip.transport,
  encodeRequest: (input: { characterId: number; subjectLifecycleId: string }) => ({
    path: { character_id: input.characterId },
  }),
  map: (response) => projectCurrentShipIdentity(response.data),
  name: 'character-ship-core',
  operation: 'ship',
})

export const locationScope = characterLocationRead.requiredScope
export const shipScope = characterShipRead.requiredScope

export interface CharacterLocation extends EsiReadResultMetadata {
  solarSystemId: number
  solarSystemName: string
  solarSystemSecurityStatus: number
  locationType: 'space' | 'station' | 'structure'
  stationId?: number
  stationName?: string
  structureId?: number
}

export interface CharacterShip extends EsiReadResultMetadata {
  typeId: number
  typeName: string
  groupId: number
  name: string
}

export async function getCharacterLocation(
  characterId: number,
  subjectLifecycleId: string,
): Promise<CharacterLocation> {
  const positionResult = await characterLocationRead.execute({ characterId, subjectLifecycleId })
  const position = positionResult.data

  const locationType = currentLocationKind(position)
  const locationIds = [position.solarSystemId]
  if (locationType === 'station' && position.stationId) {
    locationIds.push(position.stationId)
  }
  const { rows } = await loadStaticLocationLabels(locationIds)
  const system = rows.find(
    (row) => row.kind === 'solar_system' && row.locationId === position.solarSystemId,
  )
  if (!system) {
    throw new SdeProjectionUnavailableError('Observed solar system is unavailable')
  }
  const station = rows.find(
    (row) =>
      row.kind === 'station' &&
      row.locationId === position.stationId &&
      row.solarSystemId === position.solarSystemId,
  )

  return {
    locationType,
    solarSystemId: position.solarSystemId,
    solarSystemName: system.solarSystemName,
    solarSystemSecurityStatus: system.solarSystemSecurityStatus,
    ...(position.stationId && { stationId: position.stationId, stationName: station?.name }),
    ...(position.structureId && { structureId: position.structureId }),
    ...toEsiReadResultMetadata(positionResult),
  }
}

export async function getCharacterShip(
  characterId: number,
  subjectLifecycleId: string,
): Promise<CharacterShip> {
  const shipResult = await characterShipRead.execute({ characterId, subjectLifecycleId })
  const ship = shipResult.data
  const type = await loadObservedShipType(ship.typeId)

  return {
    groupId: type.groupId,
    name: ship.name,
    typeId: ship.typeId,
    typeName: type.name,
    ...toEsiReadResultMetadata(shipResult),
  }
}
