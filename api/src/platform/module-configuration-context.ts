import { AsyncLocalStorage } from 'node:async_hooks'
import type { DatabaseTransaction } from '../db/client.js'

export interface ModuleConfigurationAuthority {
  readonly moduleId: string
  readonly actorUserId: string
  readonly organizationVersion: number
  readonly developmentOverride?: boolean
  readonly assertCurrent: (transaction?: DatabaseTransaction) => Promise<void>
  active: boolean
}

const configurationAuthority = new AsyncLocalStorage<ModuleConfigurationAuthority>()

export const currentModuleConfigurationAuthority = () => configurationAuthority.getStore()

export const withModuleConfigurationAuthority = async (
  authority: Omit<ModuleConfigurationAuthority, 'active'>,
  execute: () => Promise<void>,
) => {
  const binding = { ...authority, active: true }
  try {
    await configurationAuthority.run(binding, execute)
  } finally {
    binding.active = false
  }
}
