import type {
  StaticLocationLabelsRequest,
  StaticLocationLabelsResult,
} from '@eve-space/core-data-contract'
import type { BoundedReadDatabase } from '../universe/database-read.js'
import { loadStaticLocationLabels } from '../universe/static-location-labels.js'
import { boundedPositiveIds } from './sde-product-adapter.js'

export const loadStaticLocationLabelsProduct = (
  request: StaticLocationLabelsRequest,
  database?: BoundedReadDatabase,
): Promise<StaticLocationLabelsResult> => {
  const locationIds = boundedPositiveIds(request, 'locationIds', 'Static location-label', 500)
  return loadStaticLocationLabels(locationIds, request.signal, database).then((result) => ({
    ...result,
    complete: true,
  }))
}
