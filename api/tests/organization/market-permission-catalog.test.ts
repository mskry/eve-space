import { expect, it, vi } from 'vitest'

vi.mock('../../src/db/client.js', () => {
  const executor = {
    select: () => ({ from: () => ({ where: async () => [{ moduleId: 'market' }] }) }),
  }
  return {
    db: {
      ...executor,
      transaction: <Result>(execute: (transaction: typeof executor) => Promise<Result>) =>
        execute(executor),
    },
    sql: {},
  }
})

import { db } from '../../src/db/client.js'
import {
  listEnabledPermissionCatalog,
  resolveCurrentPermissionSelections,
} from '../../src/organization/permission-catalog-store.js'

it('offers market.manage through the current catalog and accepts it in permission bundles', async () => {
  const catalog = await listEnabledPermissionCatalog()
  expect(catalog.permissions).toContainEqual(
    expect.objectContaining({
      publisherPackage: '@eve-space/market-manifest',
      moduleId: 'market',
      key: 'market.manage',
      audiences: ['member'],
      sensitivity: 'standard',
      reviewAllowed: false,
    }),
  )
  const selection = {
    type: 'module' as const,
    publisherPackage: '@eve-space/market-manifest',
    moduleId: 'market',
    key: 'market.manage',
  }
  await expect(
    db.transaction((transaction) => resolveCurrentPermissionSelections(transaction, [selection])),
  ).resolves.toEqual([{ ...selection, reviewAllowed: false }])
})
