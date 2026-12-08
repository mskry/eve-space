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

interface ProfileLabelRow extends postgres.Row {
  race: string | null
  bloodline: string | null
}

interface ShipTypeRow extends postgres.Row {
  group_id: string
  name: string
}

export const loadCharacterProfileLabels = (
  raceId: number,
  bloodlineId: number,
  signal?: AbortSignal,
  database: BoundedReadDatabase = sql,
) =>
  runBoundedReadTransaction(
    database,
    'ISOLATION LEVEL REPEATABLE READ READ ONLY',
    new SdeProjectionUnavailableError('Profile label lookup timed out'),
    async (transaction, readSignal) => {
      await executeUniverseQuery(
        transaction`
          lock table sde_projection_state, sde_builds, sde_races, sde_bloodlines
          in access share mode
        `,
        readSignal,
      )
      await requireSdeProjectionRevision(transaction, readSignal)
      const [labels] = await executeUniverseQuery(
        transaction<ProfileLabelRow[]>`
          select
            (select name from sde_races where race_id = ${raceId}) as race,
            (select name from sde_bloodlines where bloodline_id = ${bloodlineId}) as bloodline
        `,
        readSignal,
      )
      return { race: labels?.race ?? null, bloodline: labels?.bloodline ?? null }
    },
    signal,
  )

export const loadObservedShipType = (typeId: number, database: BoundedReadDatabase = sql) =>
  runBoundedReadTransaction(
    database,
    'ISOLATION LEVEL REPEATABLE READ READ ONLY',
    new SdeProjectionUnavailableError('Ship type lookup timed out'),
    async (transaction, signal) => {
      await executeUniverseQuery(
        transaction`
          lock table sde_projection_state, sde_builds, sde_types in access share mode
        `,
        signal,
      )
      await requireSdeProjectionRevision(transaction, signal)
      const [type] = await executeUniverseQuery(
        transaction<ShipTypeRow[]>`
          select group_id::text as group_id, name from sde_types where type_id = ${typeId}
        `,
        signal,
      )
      const groupId = Number(type?.group_id)
      if (!type?.name.trim() || !isPositiveSafeInteger(groupId)) {
        throw new SdeProjectionUnavailableError('Observed ship type is unavailable')
      }
      return { groupId, name: type.name }
    },
  )
