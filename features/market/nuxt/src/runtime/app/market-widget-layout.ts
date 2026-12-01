import type { MarketWidgetDefinition } from './market-widget-adapters'

export const marketWidgetLayoutVersion = 2
export const marketWidgetLayoutKey = 'eve-space:market-widget-layouts'
export interface MarketWidgetEntry {
  readonly presetId: string
  readonly span: number
  readonly resolvedRevision: string | null
  readonly columns: readonly string[]
  readonly sort: string | null
  readonly direction: 'ASC' | 'DESC'
  readonly groupIds: readonly string[]
  readonly text: string
}
export interface MarketWidgetDashboard {
  readonly id: string
  readonly name: string
  readonly entries: readonly MarketWidgetEntry[]
}
export interface MarketWidgetLayouts {
  readonly version: 2
  readonly activeId: string
  readonly dashboards: readonly MarketWidgetDashboard[]
}
export interface MarketLayoutStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}
interface StoredLayoutCandidate {
  readonly version?: unknown
  readonly activeId?: unknown
  readonly dashboards?: unknown
  readonly id?: unknown
  readonly name?: unknown
  readonly entries?: unknown
  readonly presetId?: unknown
  readonly span?: unknown
  readonly resolvedRevision?: unknown
  readonly columns?: unknown
  readonly sort?: unknown
  readonly direction?: unknown
  readonly groupIds?: unknown
  readonly text?: unknown
}
const record = (value: unknown): value is StoredLayoutCandidate =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const strings = (value: unknown, maximum: number): value is string[] =>
  Array.isArray(value) &&
  value.length <= maximum &&
  value.every((item) => typeof item === 'string' && item.length <= 100) &&
  new Set(value).size === value.length
export const defaultMarketWidgetEntry = (presetId: string): MarketWidgetEntry => ({
  presetId,
  span: 2,
  resolvedRevision: null,
  columns: [],
  sort: null,
  direction: 'DESC',
  groupIds: [],
  text: '',
})
export const defaultMarketWidgetLayouts = (entries: readonly string[]): MarketWidgetLayouts => ({
  version: 2,
  activeId: 'default',
  dashboards: [
    {
      id: 'default',
      name: 'My dashboard',
      entries: [...new Set(entries)].slice(0, 24).map(defaultMarketWidgetEntry),
    },
  ],
})
const validEntry = (value: unknown): value is MarketWidgetEntry =>
  record(value) &&
  typeof value.presetId === 'string' &&
  value.presetId.length <= 100 &&
  [1, 2, 3, 4].includes(Number(value.span)) &&
  typeof value.span === 'number' &&
  (value.resolvedRevision === null || typeof value.resolvedRevision === 'string') &&
  strings(value.columns, 21) &&
  (value.sort === null || typeof value.sort === 'string') &&
  ['ASC', 'DESC'].includes(String(value.direction)) &&
  strings(value.groupIds, 100) &&
  typeof value.text === 'string' &&
  value.text.length <= 120
const validDashboard = (value: unknown): value is MarketWidgetDashboard =>
  record(value) &&
  typeof value.id === 'string' &&
  value.id.length <= 100 &&
  typeof value.name === 'string' &&
  value.name.length <= 120 &&
  Array.isArray(value.entries) &&
  value.entries.length <= 24 &&
  value.entries.every(validEntry) &&
  new Set(value.entries.map((entry) => entry.presetId)).size === value.entries.length
export const parseMarketWidgetLayouts = (raw: string | null): MarketWidgetLayouts | null => {
  if (!raw || raw.length > 262144) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (
      !record(value) ||
      (value.version !== 1 && value.version !== 2) ||
      typeof value.activeId !== 'string' ||
      !Array.isArray(value.dashboards) ||
      value.dashboards.length < 1 ||
      value.dashboards.length > 8
    )
      return null
    const dashboards =
      value.version === 1
        ? value.dashboards.map((dashboard) =>
            record(dashboard) && Array.isArray(dashboard.entries)
              ? {
                  ...dashboard,
                  entries: dashboard.entries.map((entry) =>
                    typeof entry === 'string' ? defaultMarketWidgetEntry(entry) : entry,
                  ),
                }
              : dashboard,
          )
        : value.dashboards
    if (
      !dashboards.every(validDashboard) ||
      new Set(dashboards.map((dashboard) => dashboard.id)).size !== dashboards.length ||
      !dashboards.some((dashboard) => dashboard.id === value.activeId)
    )
      return null
    return { version: 2, activeId: value.activeId, dashboards }
  } catch {
    return null
  }
}
export const reconcileMarketWidgetEntry = (
  entry: MarketWidgetEntry,
  definition: MarketWidgetDefinition,
  revision: string,
): MarketWidgetEntry => {
  const available = definition.parameters.availableColumns ?? []
  const columns = entry.columns.filter((column) => available.some((id) => id === column))
  const selectedGroups = definition.parameters.groupIds ?? []
  const reconciled = {
    ...entry,
    resolvedRevision: revision,
    columns: columns.length ? columns : [...(definition.parameters.defaultColumns ?? [])],
    sort: available.some((column) => column === entry.sort)
      ? entry.sort
      : definition.parameters.sort,
    direction:
      entry.resolvedRevision === null
        ? (definition.parameters.direction ?? 'DESC')
        : entry.direction,
    groupIds: selectedGroups.length
      ? entry.groupIds.filter((id) => selectedGroups.includes(id))
      : entry.groupIds,
  }
  return JSON.stringify(reconciled) === JSON.stringify(entry) ? entry : reconciled
}
export const moveMarketWidgetEntry = (
  entries: readonly MarketWidgetEntry[],
  key: string,
  target: string,
  after: boolean,
) => {
  const item = entries.find((entry) => entry.presetId === key)
  if (!item || key === target || !entries.some((entry) => entry.presetId === target)) return entries
  const remaining = entries.filter((entry) => entry.presetId !== key)
  const index = remaining.findIndex((entry) => entry.presetId === target)
  return [
    ...remaining.slice(0, index + Number(after)),
    item,
    ...remaining.slice(index + Number(after)),
  ]
}

const createMarketWidgetLayoutStorage = (
  storage: () => MarketLayoutStorage,
  defaults: readonly string[],
) => {
  let writable = true
  let value = defaultMarketWidgetLayouts(defaults)
  try {
    value = parseMarketWidgetLayouts(storage().getItem(marketWidgetLayoutKey)) ?? value
  } catch {
    writable = false
  }
  const persist = (next: MarketWidgetLayouts) => {
    const serialized = JSON.stringify(next)
    const checked = parseMarketWidgetLayouts(serialized)
    if (!checked) return value
    value = checked
    if (writable)
      try {
        storage().setItem(marketWidgetLayoutKey, serialized)
      } catch {
        writable = false
      }
    return value
  }
  return { read: () => value, persist, sessionOnly: () => !writable }
}

const updateActiveMarketWidgetDashboard = (
  value: MarketWidgetLayouts,
  changes: Partial<Pick<MarketWidgetDashboard, 'entries' | 'name'>>,
) => {
  const index = value.dashboards.findIndex((dashboard) => dashboard.id === value.activeId)
  const dashboard = value.dashboards[index]
  if (!dashboard) return value
  const dashboards = [...value.dashboards]
  dashboards[index] = { ...dashboard, ...changes }
  return { ...value, dashboards }
}

export const createMarketWidgetLayoutStore = (
  storage: () => MarketLayoutStorage,
  defaults: readonly string[],
) => {
  const { read, persist, sessionOnly } = createMarketWidgetLayoutStorage(storage, defaults)
  const active = () => {
    const value = read()
    return value.dashboards.find((dashboard) => dashboard.id === value.activeId)!
  }
  const entries = (next: readonly MarketWidgetEntry[]) =>
    persist(updateActiveMarketWidgetDashboard(read(), { entries: next }))
  const display = (entry: MarketWidgetEntry) => {
    const previous = active().entries.find((item) => item.presetId === entry.presetId)
    if (!previous || JSON.stringify(previous) === JSON.stringify(entry)) return read()
    return entries(
      active().entries.map((item) => (item.presetId === entry.presetId ? entry : item)),
    )
  }
  const move = (key: string, target: string, after: boolean) =>
    entries(moveMarketWidgetEntry(active().entries, key, target, after))
  return {
    read,
    active,
    sessionOnly,
    add: (presetId: string) => {
      if (
        active().entries.length >= 24 ||
        active().entries.some((entry) => entry.presetId === presetId)
      )
        return read()
      return entries([...active().entries, defaultMarketWidgetEntry(presetId)])
    },
    remove: (presetId: string) =>
      entries(active().entries.filter((entry) => entry.presetId !== presetId)),
    display,
    resize: (presetId: string, span: number) => {
      const entry = active().entries.find((item) => item.presetId === presetId)
      return entry ? display({ ...entry, span }) : read()
    },
    move,
    step: (presetId: string, offset: number) => {
      const list = active().entries
      const target = list[list.findIndex((entry) => entry.presetId === presetId) + offset]
      return target ? move(presetId, target.presetId, offset > 0) : read()
    },
    open: (id: string) => persist({ ...read(), activeId: id }),
    createDashboard: () => {
      const value = read()
      if (value.dashboards.length >= 8) return value
      const id = crypto.randomUUID()
      return persist({
        ...value,
        activeId: id,
        dashboards: [
          ...value.dashboards,
          { id, name: `Dashboard ${value.dashboards.length + 1}`, entries: [] },
        ],
      })
    },
    rename: (name: string) =>
      persist(updateActiveMarketWidgetDashboard(read(), { name: name.slice(0, 120) })),
    deleteDashboard: () => {
      const value = read()
      if (value.dashboards.length <= 1) return value
      const remaining = value.dashboards.filter((dashboard) => dashboard.id !== value.activeId)
      return persist({ ...value, dashboards: remaining, activeId: remaining[0]!.id })
    },
    reset: (presets: readonly string[]) =>
      entries(defaultMarketWidgetLayouts(presets).dashboards[0]!.entries),
  }
}
