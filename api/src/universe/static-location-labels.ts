import type { StaticLocationLabel } from '@eve-space/core-data-contract'
import type postgres from 'postgres'
import { sql } from '../db/client.js'
import { isPositiveSafeInteger } from '../type-guards.js'
import {
  executeUniverseQuery,
  runBoundedReadTransaction,
  type BoundedReadDatabase,
} from './database-read.js'
import {
  requireSdeProjectionRevision,
  SdeProjectionUnavailableError,
} from './sde-revision-store.js'

interface StaticLocationLabelRow extends postgres.Row {
  location_id: string
  kind: 'solar_system' | 'station'
  name: string
  solar_system_id: string
  solar_system_name: string
  security_status: number
}

const selectStaticLocationLabels = async (
  transaction: postgres.TransactionSql,
  signal: AbortSignal,
  locationIds: readonly number[],
) => {
  return executeUniverseQuery(
    transaction<StaticLocationLabelRow[]>`
      select location_id, kind, name, solar_system_id, solar_system_name, security_status
      from (
        select
          systems.solar_system_id::text as location_id,
          'solar_system'::text as kind,
          systems.name,
          systems.solar_system_id::text as solar_system_id,
          systems.name as solar_system_name,
          systems.security_status
        from sde_solar_systems as systems
        where systems.solar_system_id = any(${transaction.array([...locationIds], 20)})
        union all
        select
          stations.station_id::text as location_id,
          'station'::text as kind,
          coalesce(
            case when moons.key is not null or planets.key is not null then
              systems.name || ' ' || to_char((station_data.data ->> 'celestialIndex')::integer, 'FMRN') ||
                case when moons.key is not null
                  then ' - Moon ' || (station_data.data ->> 'orbitIndex')
                  else '' end ||
                ' - ' || (owner.data -> 'name' ->> 'en') ||
                case when station_data.data ->> 'useOperationName' = 'true'
                  then ' ' || (operation.data -> 'operationName' ->> 'en')
                  else '' end
            else null end,
            systems.name || ' · NPC station ' || stations.station_id::text
          ) as name,
          stations.solar_system_id::text as solar_system_id,
          systems.name as solar_system_name,
          systems.security_status
        from sde_npc_stations as stations
        join sde_solar_systems as systems on systems.solar_system_id = stations.solar_system_id
        left join sde_dataset_rows as station_data
          on station_data.dataset = 'npcStations' and station_data.key = stations.station_id::text
        left join sde_dataset_rows as moons
          on moons.dataset = 'mapMoons' and moons.key = station_data.data ->> 'orbitID'
        left join sde_dataset_rows as planets
          on planets.dataset = 'mapPlanets' and planets.key = station_data.data ->> 'orbitID'
        left join sde_dataset_rows as owner
          on owner.dataset = 'npcCorporations' and owner.key = station_data.data ->> 'ownerID'
        left join sde_dataset_rows as operation
          on operation.dataset = 'stationOperations'
            and operation.key = station_data.data ->> 'operationID'
        where stations.station_id = any(${transaction.array([...locationIds], 20)})
      ) as locations
      order by location_id::bigint
      limit ${locationIds.length}
    `,
    signal,
  )
}

const mapStaticLocationLabel = (row: StaticLocationLabelRow): StaticLocationLabel => {
  if (row.kind !== 'solar_system' && row.kind !== 'station') {
    throw new SdeProjectionUnavailableError('Static location kind is invalid')
  }
  const locationId = Number(row.location_id)
  const solarSystemId = Number(row.solar_system_id)
  if (!isPositiveSafeInteger(locationId) || !isPositiveSafeInteger(solarSystemId)) {
    throw new SdeProjectionUnavailableError('Static location ID is invalid')
  }
  if (!row.name?.trim() || !row.solar_system_name?.trim()) {
    throw new SdeProjectionUnavailableError('Static location name is invalid')
  }
  if (
    !Number.isFinite(row.security_status) ||
    row.security_status < -1 ||
    row.security_status > 1
  ) {
    throw new SdeProjectionUnavailableError('Static system security is invalid')
  }
  return {
    kind: row.kind,
    locationId,
    name: row.name,
    solarSystemId,
    solarSystemName: row.solar_system_name,
    solarSystemSecurityStatus: row.security_status,
  }
}

export const loadStaticLocationLabels = (
  locationIds: readonly number[],
  signal?: AbortSignal,
  database: BoundedReadDatabase = sql,
) =>
  runBoundedReadTransaction(
    database,
    'ISOLATION LEVEL REPEATABLE READ READ ONLY',
    new SdeProjectionUnavailableError('Static location-label database operation timed out'),
    async (transaction, readSignal) => {
      await executeUniverseQuery(
        transaction`
        lock table
          sde_projection_state,
          sde_builds,
          sde_dataset_rows,
          sde_npc_stations,
          sde_solar_systems
        in access share mode
      `,
        readSignal,
      )
      const revision = await requireSdeProjectionRevision(transaction, readSignal)
      const rows =
        locationIds.length === 0
          ? []
          : await selectStaticLocationLabels(transaction, readSignal, locationIds)
      return { revision, rows: rows.map(mapStaticLocationLabel) }
    },
    signal,
  )
