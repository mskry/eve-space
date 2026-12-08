import type postgres from 'postgres'
import { z } from 'zod'
import { isPositiveSafeInteger } from '../type-guards.js'
import { executeUniverseQuery, type UniverseQuery } from './database-read.js'

const ingestionTimestamp = z.string().trim().min(1)

interface SdeRevisionRow extends postgres.Row {
  build_number: string
  ingest_version: number
  ingested_at: string
}

export class SdeProjectionUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SdeProjectionUnavailableError'
  }
}

export const selectSdeRevisionRow = async (database: UniverseQuery, signal: AbortSignal) => {
  const [row] = await executeUniverseQuery(
    database<SdeRevisionRow[]>`
      select
        builds.build_number::text as build_number,
        builds.ingest_version,
        builds.ingested_at::text as ingested_at
      from sde_projection_state as state
      inner join sde_builds as builds on builds.build_number = state.active_build_number
      where state.singleton = true
    `,
    signal,
  )
  return row
}

export const requireSdeProjectionRevision = async (
  database: UniverseQuery,
  signal: AbortSignal,
) => {
  const row = await selectSdeRevisionRow(database, signal)
  if (!row) {
    throw new SdeProjectionUnavailableError('Committed SDE revision is missing')
  }
  const buildNumber = Number(row.build_number)
  if (
    !isPositiveSafeInteger(buildNumber) ||
    !isPositiveSafeInteger(row.ingest_version) ||
    !ingestionTimestamp.safeParse(row.ingested_at).success
  ) {
    throw new SdeProjectionUnavailableError('Committed SDE revision is invalid')
  }
  return { buildNumber, ingestVersion: row.ingest_version, ingestedAt: row.ingested_at }
}
