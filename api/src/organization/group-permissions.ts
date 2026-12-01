import { db, type DatabaseTransaction } from '../db/client.js'
import { expireCurrentOrganizationGroupAssignments } from './group-assignment-expiry.js'
import { getOrganizationGroupPermissionsFromDatabase } from './group-permission-reader.js'

export const getOrganizationGroupPermissions = async (
  userId: string,
  now = new Date(),
  organizationVersion?: number,
  transaction?: DatabaseTransaction,
) => {
  await expireCurrentOrganizationGroupAssignments(now, transaction)
  const { modules, services } = await getOrganizationGroupPermissionsFromDatabase(
    transaction ?? db,
    userId,
    now,
    organizationVersion,
  )
  return { modules, services }
}
