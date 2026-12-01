import { computed, ref, watch, type Ref } from 'vue'
import {
  ApiQueryError,
  readPlatformApiResponse,
  type PlatformApiResponseType,
  usePlatformIdentity,
} from '@eve-space/platform-module-nuxt/runtime'
type MarketWidgetApi = ReturnType<typeof useMarketWidgetApi>
type Configuration = PlatformApiResponseType<MarketWidgetApi['$get'], 200>
type Health = PlatformApiResponseType<MarketWidgetApi['health']['$get'], 200>
type MutationResponse =
  | Awaited<ReturnType<MarketWidgetApi[':presetId']['$put']>>
  | Awaited<ReturnType<MarketWidgetApi[':presetId']['$delete']>>
  | Awaited<ReturnType<MarketWidgetApi['default-dashboard']['$put']>>
  | Awaited<ReturnType<MarketWidgetApi['profiles'][':profileId']['watch-list']['$put']>>
export type MarketWidgetManagedPreset = Configuration['presets'][number]
export type MarketWidgetHealthProfile = Health['profiles'][number]
export interface MarketWidgetEditSnapshot {
  readonly expectedRevision: number
  readonly organizationVersion: number
  readonly ownerId: string | null
  readonly contextRevision: number
}
export interface MarketWidgetPresetEdit extends MarketWidgetEditSnapshot {
  readonly presetId: string
}
export interface MarketWidgetWatchEdit extends MarketWidgetEditSnapshot {
  readonly profileId: string
}
export interface MarketWidgetCommandOutcome {
  readonly status: 'success' | 'conflict' | 'denied' | 'failed' | 'busy'
  readonly message: string
}
const useMarketWidgetApi = () => usePlatformApi().api.modules.market['widget-presets']
const useMarketWidgetManagementReads = (
  api: MarketWidgetApi,
  identity: ReturnType<typeof usePlatformIdentity>,
) => {
  const configurationResponse = (signal: AbortSignal) => api.$get({}, { init: { signal } })
  const healthResponse = (signal: AbortSignal) => api.health.$get({}, { init: { signal } })
  const currentOwner = computed(() => identity.privateIdentity?.value.ownerId ?? null)
  const verificationReady = computed(
    () => !identity.privateIdentity || identity.privateIdentity.value.status === 'verified',
  )
  const denied = ref(false)
  const membershipAllowed = computed(
    () =>
      identity.authenticated.value &&
      ((identity.organizationAuthorized.value &&
        identity.modulePermissions?.value.includes('market.manage') === true) ||
        identity.localMarketManagement?.value === true),
  )
  const configuration = usePlatformProtectedQuery<Configuration>(() => ({
    moduleId: 'market',
    routeId: 'widget-presets',
    subject: {
      kind: 'organization',
      organizationVersion: identity.organizationVersion.value,
    },
    access: {
      authenticated: identity.authenticated.value,
      authorized: membershipAllowed.value,
      moduleEnabled: true,
    },
    esiPersistence: { kind: 'none' },
    resource: ['widget-configuration'],
    staleTime: 0,
    retry: 0,
    query: async ({ signal }) =>
      readPlatformApiResponse(
        await configurationResponse(signal),
        'Market management is unavailable.',
      ),
  }))
  const health = usePlatformProtectedQuery<Health>(() => ({
    moduleId: 'market',
    routeId: 'widget-presets',
    subject: {
      kind: 'organization',
      organizationVersion: identity.organizationVersion.value,
    },
    access: {
      authenticated: identity.authenticated.value,
      authorized: membershipAllowed.value,
      moduleEnabled: true,
    },
    esiPersistence: { kind: 'none' },
    resource: ['widget-health'],
    staleTime: 0,
    retry: 0,
    query: async ({ signal }) =>
      readPlatformApiResponse(await healthResponse(signal), 'Market data health is unavailable.'),
  }))
  const authorizationDenied = computed(
    () =>
      denied.value ||
      [configuration.error.value, health.error.value].some(
        (failure) =>
          failure instanceof ApiQueryError && (failure.status === 401 || failure.status === 403),
      ),
  )
  const allowed = computed(
    () => membershipAllowed.value && verificationReady.value && !authorizationDenied.value,
  )
  const canRefresh = computed(
    () => import.meta.client && membershipAllowed.value && verificationReady.value,
  )
  let activeRefresh: Promise<void> | null = null
  const refresh = () => {
    if (!canRefresh.value) return Promise.resolve()
    if (activeRefresh) return activeRefresh
    activeRefresh = (async () => {
      await Promise.all([configuration.refetch(), health.refetch()])
      if (
        verificationReady.value &&
        !configuration.error.value &&
        !health.error.value &&
        configuration.data.value &&
        health.data.value
      )
        denied.value = false
    })().finally(() => {
      activeRefresh = null
    })
    return activeRefresh
  }
  return {
    currentOwner,
    verificationReady,
    membershipAllowed,
    authorizationDenied,
    denied,
    allowed,
    canRefresh,
    configuration,
    health,
    refresh,
  }
}

const createMarketWidgetCommandRunner = (
  admitted: (edit: MarketWidgetEditSnapshot) => boolean,
  refresh: () => Promise<void>,
  denied: Ref<boolean>,
) => {
  const pending = ref(false)
  const outcome = ref<MarketWidgetCommandOutcome | null>(null)
  const result = (status: MarketWidgetCommandOutcome['status'], message: string) => {
    const value = { status, message }
    outcome.value = value
    return value
  }
  const classify = async (
    response: MutationResponse,
    success: string,
  ): Promise<MarketWidgetCommandOutcome> => {
    const status: number = response.status
    if (status === 401 || status === 403) {
      denied.value = true
      return result(
        'denied',
        'Market management permission is required for the current organization.',
      )
    }
    if (!response.ok && response.status !== 409 && response.status !== 404)
      await readPlatformApiResponse(response, 'The management command failed.')
    const value = await response.json()
    if (!value || !('outcome' in value))
      return result('failed', 'The management command did not confirm a change.')
    if (value.outcome === 'stale')
      return result('conflict', 'This edit is stale. Reload and start a new edit.')
    if (value.outcome === 'full') return result('failed', 'The preset limit has been reached.')
    if (value.outcome === 'not-found')
      return result('failed', 'This configuration is no longer available.')
    if (value.outcome !== 'saved' && value.outcome !== 'deleted')
      return result('failed', 'The management command did not confirm a change.')
    return { status: 'success', message: success }
  }
  const run = async (
    edit: MarketWidgetEditSnapshot,
    request: () => Promise<MutationResponse>,
    success: string,
  ): Promise<MarketWidgetCommandOutcome> => {
    if (!admitted(edit))
      return result(
        'denied',
        'Market management permission is required for the current organization.',
      )
    if (pending.value)
      return { status: 'busy', message: 'A management command is already running.' }
    pending.value = true
    outcome.value = null
    try {
      const response = await request()
      if (!admitted(edit))
        return result(
          'denied',
          'Market management permission is required for the current organization.',
        )
      const command = await classify(response, success)
      if (command.status !== 'success') return command
      await refresh()
      if (!admitted(edit))
        return result(
          'denied',
          'Market management permission is required for the current organization.',
        )
      return result('success', success)
    } catch (failure) {
      return result(
        'failed',
        failure instanceof Error ? failure.message : 'The management command failed.',
      )
    } finally {
      pending.value = false
    }
  }
  return {
    run,
    result,
    pending: computed(() => pending.value),
    outcome: computed(() => outcome.value),
    resetOutcome: () => {
      outcome.value = null
    },
  }
}

const observeMarketWidgetEditScope = (
  identity: ReturnType<typeof usePlatformIdentity>,
  reads: ReturnType<typeof useMarketWidgetManagementReads>,
  invalidateEdits: () => void,
  resetOutcome: () => void,
) => {
  const { currentOwner, verificationReady, membershipAllowed, authorizationDenied, denied } = reads
  watch(
    () => identity.organizationVersion.value,
    () => {
      invalidateEdits()
      resetOutcome()
      denied.value = false
    },
    { flush: 'sync' },
  )
  let verifiedOwner = currentOwner.value
  watch(
    [currentOwner, verificationReady],
    ([owner, ready]) => {
      if (!ready) return
      if (owner !== verifiedOwner) invalidateEdits()
      verifiedOwner = owner
    },
    { flush: 'sync' },
  )
  watch(
    [membershipAllowed, authorizationDenied],
    ([membership, rejected]) => {
      if (rejected) denied.value = true
      if (rejected || (!membership && (verificationReady.value || !identity.authenticated.value)))
        invalidateEdits()
    },
    { flush: 'sync' },
  )
}

export const useMarketWidgetManagement = () => {
  const identity = usePlatformIdentity()
  const api = useMarketWidgetApi()
  const contextRevision = ref(0)
  const defaultDraft = ref<{ edit: MarketWidgetEditSnapshot; entries: string[] } | null>(null)
  const reads = useMarketWidgetManagementReads(api, identity)
  const { currentOwner, allowed, canRefresh, configuration, health, refresh, denied } = reads
  const snapshot = (expectedRevision: number): MarketWidgetEditSnapshot => ({
    expectedRevision,
    organizationVersion: identity.organizationVersion.value,
    ownerId: currentOwner.value,
    contextRevision: contextRevision.value,
  })
  const beginPresetEdit = (preset: MarketWidgetManagedPreset | null): MarketWidgetPresetEdit => ({
    ...snapshot(preset?.revision ?? 0),
    presetId: preset?.presetId ?? crypto.randomUUID(),
  })
  const beginWatchEdit = (profile: MarketWidgetHealthProfile): MarketWidgetWatchEdit => ({
    ...snapshot(profile.profile.revision),
    profileId: profile.profile.profileId,
  })
  const beginDefaultEdit = (dashboard: Configuration['defaultDashboard']) =>
    snapshot(dashboard.revision)
  const admitted = (edit: MarketWidgetEditSnapshot) =>
    import.meta.client &&
    allowed.value &&
    edit.organizationVersion === identity.organizationVersion.value &&
    edit.ownerId === currentOwner.value &&
    edit.contextRevision === contextRevision.value
  const { run, result, pending, outcome, resetOutcome } = createMarketWidgetCommandRunner(
    admitted,
    refresh,
    denied,
  )
  const savePreset = (
    edit: MarketWidgetPresetEdit,
    definition: MarketWidgetManagedPreset['definition'],
  ) =>
    run(
      edit,
      () =>
        api[':presetId'].$put({
          param: { presetId: edit.presetId },
          json: { expectedRevision: edit.expectedRevision, definition },
        }),
      'Preset saved.',
    )
  const deletePreset = (preset: MarketWidgetManagedPreset) => {
    const edit = beginPresetEdit(preset)
    return run(
      edit,
      () =>
        api[':presetId'].$delete({
          param: { presetId: edit.presetId },
          json: { expectedRevision: edit.expectedRevision },
        }),
      'Preset deleted.',
    )
  }
  const defaultEntries = computed(() =>
    allowed.value
      ? (defaultDraft.value?.entries ?? configuration.data.value?.defaultDashboard.entries ?? [])
      : [],
  )
  const selectDefault = (presetId: string, selected: boolean) => {
    const dashboard = configuration.data.value?.defaultDashboard
    if (!allowed.value || !dashboard) return
    const draft = defaultDraft.value ?? {
      edit: beginDefaultEdit(dashboard),
      entries: [...dashboard.entries],
    }
    const remaining = draft.entries.filter((id) => id !== presetId)
    defaultDraft.value = {
      edit: draft.edit,
      entries: selected ? [...remaining, presetId] : remaining,
    }
  }
  const discardDefaultEdit = () => {
    defaultDraft.value = null
  }
  const publishDefault = async () => {
    const dashboard = configuration.data.value?.defaultDashboard
    if (!dashboard) return result('failed', 'Default dashboard is unavailable.')
    const draft = defaultDraft.value ?? {
      edit: beginDefaultEdit(dashboard),
      entries: [...dashboard.entries],
    }
    const command = await run(
      draft.edit,
      () =>
        api['default-dashboard'].$put({
          json: { expectedRevision: draft.edit.expectedRevision, entries: draft.entries },
        }),
      'Default dashboard published.',
    )
    if (command.status === 'success' && defaultDraft.value === draft) discardDefaultEdit()
    return command
  }
  const replaceWatchList = (edit: MarketWidgetWatchEdit, watchedTypeIds: readonly number[]) =>
    run(
      edit,
      () =>
        api.profiles[':profileId']['watch-list'].$put({
          param: { profileId: edit.profileId },
          json: { expectedRevision: edit.expectedRevision, watchedTypeIds: [...watchedTypeIds] },
        }),
      'Watch list saved.',
    )
  const invalidateEdits = () => {
    contextRevision.value++
    defaultDraft.value = null
  }
  observeMarketWidgetEditScope(identity, reads, invalidateEdits, resetOutcome)
  return {
    allowed,
    canRefresh,
    editContext: computed(() => contextRevision.value),
    configuration,
    health,
    refresh,
    pending,
    outcome,
    beginPresetEdit,
    beginWatchEdit,
    savePreset,
    deletePreset,
    defaultEntries,
    selectDefault,
    discardDefaultEdit,
    publishDefault,
    replaceWatchList,
  }
}
export type MarketWidgetManagement = ReturnType<typeof useMarketWidgetManagement>
