import type { OrganizationSessionContext } from './access-policy.js'
import { env } from '../env.js'

export const hasLocalMarketManagementAccess = (
  userId: string,
  organization: OrganizationSessionContext | null | undefined,
) =>
  env.NODE_ENV === 'development' &&
  env.LOCAL_MARKET_MANAGEMENT_USER_ID === userId &&
  organization !== null &&
  organization !== undefined &&
  organization.organizationVersion > 0 &&
  !organization.blocked
