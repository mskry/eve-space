import { posix } from 'node:path'
import { findDependencyCycles } from '../dependency-cycles.js'
import { typescriptModuleSpecifiers } from '../typescript-module-specifiers.js'
import { isTransportDependency } from '../transport-dependency.js'

const modulesByTier = {
  adapter: [
    'module-configuration-write',
    'inventory-source-admission',
    'inventory-access-audit',
    'guarded-read-capabilities',
    'collection-state-store',
    'core-read-capabilities',
    'core-resource-materialization',
    'module-logging',
    'module-organization-command-capabilities',
    'module-persistence-capabilities',
    'module-reviewer-evidence-capabilities',
    'module-route-capabilities',
    'module-sensitive-access-audit',
    'module-settings',
    'resource-eligibility',
    'resource-purge',
    'resource-collection-context',
  ],
  application: [
    'profile-work',
    'resource-batch',
    'resource-maintenance',
    'resource-refresh',
    'structure-refresh',
  ],
  declaration: [
    'core-resources',
    'resource-classifier-input',
    'resource-declarations',
    'resources',
  ],
  entry: ['collection-state-repair'],
  representation: [
    'inventory-cursor',
    'collection-state',
    'current-observation-status',
    'module-navigation',
    'resource-batch-contract',
    'resource-id-list',
    'resource-identity',
    'resource-subject',
  ],
  service: [
    'inventory-browser-admission',
    'inventory-capabilities',
    'inventory-personal-read',
    'inventory-corporation-read',
    'inventory-admission',
    'module-context-capabilities',
    'read-enablement',
    'read-admission',
    'collection-status',
    'module-activity-provider-capabilities',
    'module-collection-status-capabilities',
    'module-reviewer-collection-status-capabilities',
    'module-reviewer-evidence-summary-capabilities',
    'resource-execution-guard',
    'resource-failures',
    'resource-operation-executor',
    'resource-planning',
    'structure-authority',
    'reviewer-contributions',
    'reviewer-profile-release',
    'reviewer-search-capabilities',
  ],
  state: ['module-runtime-cache', 'module-configuration-context'],
  transport: [
    'inventory-routes',
    'module-route-composition',
    'organization-review-routes',
    'routes',
  ],
} as const

type PlatformTier = keyof typeof modulesByTier

const tierByModule = new Map<string, PlatformTier>(
  Object.entries(modulesByTier).flatMap(([tier, modules]) =>
    modules.map((module) => [module, tier as PlatformTier]),
  ),
)

const allowedImportTiersBySourceTier: Record<PlatformTier, readonly PlatformTier[]> = {
  adapter: ['representation', 'declaration', 'state', 'adapter'],
  application: ['representation', 'declaration', 'state', 'adapter', 'service', 'application'],
  declaration: ['representation', 'declaration'],
  entry: ['representation', 'declaration', 'state', 'adapter', 'service', 'application', 'entry'],
  representation: ['representation'],
  service: ['representation', 'declaration', 'state', 'adapter', 'service'],
  state: ['representation', 'state'],
  transport: [
    'representation',
    'declaration',
    'state',
    'adapter',
    'service',
    'application',
    'transport',
  ],
}

const allowedRepresentationPackages = new Set([
  '../inventory-policy.js',
  '@eve-space/platform-module-contract/inventory',
  '@eve-space/platform-module-contract/identifiers',
  '@eve-space/platform-module-contract/nuxt',
  '@eve-space/platform-module-contract/resources',
  '@eve-space/platform-module-contract/server',
  'zod',
])

export interface PlatformSource {
  readonly path: string
  readonly source: string
}

export function platformImportViolations(sources: readonly PlatformSource[]) {
  return [...sources.flatMap(violationsForSource), ...dependencyCycleViolations(sources)].toSorted(
    (left, right) => left.localeCompare(right),
  )
}

function violationsForSource(source: PlatformSource) {
  const module = moduleName(source.path)
  const sourceTier = tierByModule.get(module)
  if (!sourceTier) {
    return [`${source.path}: Platform module ${module} has no declared tier`]
  }

  return typescriptModuleSpecifiers(source.path, source.source).flatMap((specifier) => {
    if (sourceTier !== 'transport' && isTransportDependency(specifier))
      return [
        `${source.path}: ${sourceTier} module ${module} cannot import transport dependency ${specifier}`,
      ]
    const importedPath = relativeImportPath(source.path, specifier)
    if (importedPath?.startsWith('api/src/queue/')) {
      return [`${source.path}: Platform module ${module} cannot import queue module ${specifier}`]
    }
    if (
      sourceTier === 'representation' &&
      !importedPath?.startsWith('api/src/platform/') &&
      !allowedRepresentationPackages.has(specifier)
    ) {
      return [
        `${source.path}: representation module ${module} cannot import runtime dependency ${specifier}`,
      ]
    }
    return violationsForImport(source.path, module, sourceTier, specifier)
  })
}

function violationsForImport(
  path: string,
  module: string,
  sourceTier: PlatformTier,
  specifier: string,
) {
  const importedModule = localModuleName(path, specifier)
  if (!importedModule) {
    return []
  }

  const importedTier = tierByModule.get(importedModule)
  if (!importedTier || allowedImportTiersBySourceTier[sourceTier].includes(importedTier)) {
    return []
  }
  return [
    `${path}: ${sourceTier} module ${module} cannot import ${importedTier} module ${importedModule}`,
  ]
}

function dependencyCycleViolations(sources: readonly PlatformSource[]) {
  return findDependencyCycles(
    sources,
    ({ path }) => moduleName(path),
    ({ path, source }) =>
      typescriptModuleSpecifiers(path, source).map((specifier) => localModuleName(path, specifier)),
  ).map((cycle) => `Platform dependency cycle: ${cycle}`)
}

function moduleName(path: string) {
  const normalized = path.replaceAll('\\', '/')
  const marker = 'api/src/platform/'
  const relativePath = normalized.includes(marker)
    ? normalized.slice(normalized.lastIndexOf(marker) + marker.length)
    : normalized
  const extension = posix.extname(relativePath)
  return relativePath.slice(0, extension ? -extension.length : undefined)
}

function localModuleName(sourcePath: string, specifier: string) {
  const importedPath = relativeImportPath(sourcePath, specifier)
  return importedPath?.startsWith('api/src/platform/') ? moduleName(importedPath) : undefined
}

function relativeImportPath(sourcePath: string, specifier: string) {
  if (!specifier.startsWith('.')) {
    return
  }
  const normalizedSource = sourcePath.replaceAll('\\', '/')
  return posix.normalize(posix.join(posix.dirname(normalizedSource), specifier))
}
