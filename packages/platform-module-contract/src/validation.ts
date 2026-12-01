import type { CoreDataContributionContext } from '@eve-space/core-data-contract'
import {
  isPlatformContributionId,
  isPlatformExportName,
  isPlatformMigrationFilename,
  isPlatformPackageExport,
  isPlatformPackageName,
  isPlatformPermissionKey,
  isPlatformSemanticVersion,
  isPlatformSemanticVersionRange,
  platformModuleIdIssues,
  platformPersistenceOperationIdIssues,
} from './identifiers.js'
import type { PlatformModuleManifest, PlatformReviewerContribution } from './manifest.js'
import {
  platformPermissionSensitivities,
  type PlatformPermissionDeclaration,
} from './permissions.js'
import {
  platformNavigationAudiences,
  platformNavigationPlacements,
  platformPageExtensionPoints,
  platformIconTokens,
  platformReviewerPlacements,
  platformReviewerDirectoryActions,
} from './nuxt.js'
import {
  platformPersistenceOperationModes,
  type PlatformPersistenceOperationContribution,
  type PlatformPersistenceOperationMode,
  type PlatformPersistenceOperationReference,
} from './persistence.js'
import {
  platformResourceBatchModes,
  platformResourceFreshnessPolicies,
  type PlatformResourceContribution,
} from './resources.js'
import {
  platformAuthorizationStrategies,
  platformModuleSectionKinds,
  platformOrganizationAudiences,
  platformOrganizationCommandIds,
  platformRouteExposures,
  platformRouteTargets,
  platformReviewerTargetKinds,
  resolvePlatformModuleRoutePath,
  type PlatformModuleSectionContribution,
} from './server.js'

const resourceEligibilityBySubject = {
  alliance: 'current-managed-alliance',
  corporation: 'current-managed-corporation-source',
  deployment: 'current-deployment',
} as const
const characterResourceEligibilityKinds = new Set([
  'current-owned-character',
  'current-managed-member-character',
] as const)
const resourceEligibilityKinds = new Set([
  ...Object.values(resourceEligibilityBySubject),
  ...characterResourceEligibilityKinds,
])

type PlatformRouteContribution = PlatformModuleManifest['server']['routes'][number]

export interface PlatformModuleValidationAuthorities {
  reservedModuleIds: readonly string[]
  navigationIds: readonly string[]
  esiOperationIds: readonly string[]
  coreDataProductContracts: Readonly<
    Record<
      string,
      {
        readonly audience: 'installed-module' | 'core'
        readonly sensitivity: 'public' | 'protected'
        readonly permittedContexts: readonly CoreDataContributionContext[]
      }
    >
  >
}

interface PersistenceReferenceValidationContext {
  readonly moduleId: string
  readonly operations: ReadonlyMap<string, PlatformPersistenceOperationContribution>
  readonly owners: ReadonlyMap<string, ReadonlySet<string>>
  readonly issues: string[]
}

interface ReviewerContributionValidationContext {
  readonly manifest: PlatformModuleManifest
  readonly permissions: ReadonlyMap<string, PlatformPermissionDeclaration>
  readonly contributionIds: Map<string, string>
  readonly routeLinks: Map<string, string>
  readonly panelExports: Map<string, string>
  readonly orderPositions: Map<string, string>
  readonly issues: string[]
}

export function compareStable(left: string, right: string) {
  if (left < right) {
    return -1
  }
  if (left > right) {
    return 1
  }
  return 0
}

export class PlatformModuleValidationError extends Error {
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    const sortedIssues = issues.toSorted(compareStable)
    const issueList = sortedIssues.map((issue) => `- ${issue}`).join('\n')
    super(`Invalid platform module declarations:\n${issueList}`)
    this.name = 'PlatformModuleValidationError'
    this.issues = sortedIssues
  }
}

export function validatePlatformModuleCandidates<
  Candidate extends { readonly manifest: PlatformModuleManifest },
>(
  candidates: readonly Candidate[],
  authorities: PlatformModuleValidationAuthorities,
): readonly Candidate[] {
  const issues: string[] = []
  const sortedCandidates = candidates.toSorted((left, right) =>
    compareStable(left.manifest.id, right.manifest.id),
  )
  const sorted = sortedCandidates.map(({ manifest }) => manifest)

  const moduleIds = new Map<string, string>()
  const reservedModuleIds = new Set(authorities.reservedModuleIds.map((id) => id.toLowerCase()))
  const routeCoordinates = new Map<string, string>()
  const navigationIds = createOwnedValues(authorities.navigationIds, 'core')
  const esiOperationIds = createOwnedValues(authorities.esiOperationIds, 'core')
  const migrationIds = new Map<string, string>()
  const resourceIds = new Map<string, string>()
  const activityProviderIds = new Map<string, string>()
  const reviewerContributionIds = new Map<string, string>()
  const reviewerRouteLinks = new Map<string, string>()
  const reviewerPanelExports = new Map<string, string>()
  const reviewerOrderPositions = new Map<string, string>()
  const persistenceOperationOwners = indexPersistenceOperationOwners(sorted)

  for (const manifest of sorted) {
    claimValue(moduleIds, manifest.id, manifest.id, 'module ID', issues)
  }

  // Resources may reference an ESI operation declared by a module sorted after their own.
  for (const manifest of sorted) {
    for (const operation of manifest.server.esiOperations)
      claimValue(esiOperationIds, operation.id, manifest.id, 'ESI operation ID', issues)
  }

  for (const manifest of sorted) {
    validateManifestIdentity(manifest, reservedModuleIds, issues)
    validateRelease(manifest, issues)
    const sections = validateSections(manifest, issues)
    validateMember(
      manifest.icon,
      platformIconTokens,
      `module ${manifest.id} uses invalid default icon ${String(manifest.icon)}`,
      issues,
    )
    validateRouteNamespaceIntersections(manifest, issues)
    validateRoutes(
      manifest,
      sections,
      routeCoordinates,
      authorities.coreDataProductContracts,
      issues,
    )
    validateMigrations(manifest, migrationIds, issues)
    const persistenceOperations = validatePersistenceOperations(manifest, issues)
    validateEsiOperations(manifest, issues)
    validateResources(
      manifest,
      sections,
      esiOperationIds,
      resourceIds,
      authorities.coreDataProductContracts,
      issues,
    )
    validateActivityProviders(
      manifest,
      sections,
      activityProviderIds,
      authorities.coreDataProductContracts,
      issues,
    )
    validatePersistenceGrants(manifest, persistenceOperations, persistenceOperationOwners, issues)
    validatePages(manifest, sections, issues)
    validateNavigation(manifest, sections, navigationIds, issues)
    validateExposedContributions(manifest, issues)
    const permissions = validatePermissions(manifest, issues)
    validatePermissionProfiles(manifest, permissions, issues)
    validateCatalogedContributionPermissions(manifest, permissions, issues)
    validateReviewerContributions(
      manifest,
      permissions,
      reviewerContributionIds,
      reviewerRouteLinks,
      reviewerPanelExports,
      reviewerOrderPositions,
      issues,
    )
  }

  if (issues.length > 0) {
    throw new PlatformModuleValidationError(issues)
  }
  return sortedCandidates
}

function indexPersistenceOperationOwners(manifests: readonly PlatformModuleManifest[]) {
  const owners = new Map<string, Set<string>>()
  for (const manifest of manifests) {
    for (const operation of manifest.server.persistenceOperations) {
      if (typeof operation.id !== 'string') continue
      const key = normalizeIdentity(operation.id)
      const operationOwners = owners.get(key) ?? new Set<string>()
      operationOwners.add(manifest.id)
      owners.set(key, operationOwners)
    }
  }
  return owners
}

function validatePersistenceOperations(
  manifest: PlatformModuleManifest,
  issues: string[],
): ReadonlyMap<string, PlatformPersistenceOperationContribution> {
  const operations = new Map<string, PlatformPersistenceOperationContribution>()
  const methods = new Map<string, string>()
  const exports = new Map<string, string>()
  const migrations = new Set(manifest.server.migrations.map(({ name }) => name))

  for (const operation of manifest.server.persistenceOperations) {
    const identity = `${manifest.id}/${String(operation.id)}`
    validatePersistenceOperationId(operation, identity, manifest.id, operations, issues)
    if (typeof operation.method !== 'string') {
      issues.push(`persistence operation ${identity} must declare a method name`)
    } else {
      validateExportName(operation.method, manifest.id, 'persistence operation method', issues)
      claimValue(methods, operation.method, identity, 'persistence operation method', issues)
    }
    if (typeof operation.exportName !== 'string') {
      issues.push(`persistence operation ${identity} must declare a definition export`)
    } else {
      validateExportName(operation.exportName, manifest.id, 'persistence operation', issues)
      claimValue(exports, operation.exportName, identity, 'persistence definition export', issues)
    }
    if (!Number.isSafeInteger(operation.revision) || operation.revision < 1) {
      issues.push(`persistence operation ${identity} must use a positive whole revision`)
    }
    validateMember(
      operation.mode,
      platformPersistenceOperationModes,
      `persistence operation ${identity} uses unsupported mode ${String(operation.mode)}`,
      issues,
    )
    if (typeof operation.migration !== 'string' || !migrations.has(operation.migration)) {
      issues.push(
        `persistence operation ${identity} references undeclared migration ${String(operation.migration)}`,
      )
    }
  }
  return operations
}

function validatePersistenceOperationId(
  operation: PlatformPersistenceOperationContribution,
  identity: string,
  moduleId: string,
  operations: Map<string, PlatformPersistenceOperationContribution>,
  issues: string[],
) {
  if (
    typeof operation.id !== 'string' ||
    platformPersistenceOperationIdIssues(operation.id).length > 0
  ) {
    issues.push(`persistence operation ${identity} must use a bounded lowercase kebab-case ID`)
    return
  }
  const key = normalizeIdentity(operation.id)
  if (operations.has(key)) {
    issues.push(`persistence operation ID ${operation.id} is duplicated in ${moduleId}`)
  } else {
    operations.set(key, operation)
  }
}

const validateConfigurationWriteGrants = (
  manifest: PlatformModuleManifest,
  operation: PlatformPersistenceOperationContribution,
  issues: string[],
) => {
  const identity = `${manifest.id}/${operation.id}`
  if (operation.mode !== 'write') issues.push(`configuration write ${identity} must use write mode`)
  const routes = manifest.server.routes.filter((route) =>
    route.persistenceOperations.some(({ operationId }) => operationId === operation.id),
  )
  if (routes.length === 0)
    issues.push(`configuration write ${identity} requires an exact route grant`)
  for (const route of routes) {
    if (
      route.authorization !== 'authenticated-session' ||
      route.audience !== 'member' ||
      (route.target && route.target !== 'caller') ||
      route.reviewerEvidenceResources ||
      route.organizationCommands?.length
    ) {
      issues.push(`configuration write ${identity} requires an authenticated member caller route`)
    }
  }
  const resources = manifest.server.resources.some((resource) =>
    [
      ...(resource.persistence?.projection ?? []),
      ...(resource.persistence?.materialization ?? []),
    ].some(({ operationId }) => operationId === operation.id),
  )
  const providers = manifest.server.activityProviders.some((provider) =>
    provider.persistenceOperations.some(({ operationId }) => operationId === operation.id),
  )
  if (resources || providers)
    issues.push(`configuration write ${identity} cannot grant background capabilities`)
}

function validatePersistenceGrants(
  manifest: PlatformModuleManifest,
  operations: ReadonlyMap<string, PlatformPersistenceOperationContribution>,
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  issues: string[],
) {
  const validationContext: PersistenceReferenceValidationContext = {
    issues,
    moduleId: manifest.id,
    operations,
    owners,
  }
  for (const operation of operations.values()) {
    if (operation.configurationAudit) validateConfigurationWriteGrants(manifest, operation, issues)
  }
  for (const route of manifest.server.routes) {
    validatePersistenceReferences(
      route.persistenceOperations,
      `route ${manifest.id}/${route.id}`,
      route.authorization === 'public' || route.reviewerEvidenceResources !== undefined
        ? 'read'
        : undefined,
      validationContext,
    )
  }
  for (const provider of manifest.server.activityProviders) {
    validatePersistenceReferences(
      provider.persistenceOperations,
      `activity provider ${manifest.id}/${provider.id}`,
      'read',
      validationContext,
    )
  }
  for (const resource of manifest.server.resources) {
    validatePersistenceReferences(
      resource.persistence?.projection,
      `resource projection ${manifest.id}/${resource.id}`,
      'read',
      validationContext,
    )
    validatePersistenceReferences(
      resource.persistence?.materialization,
      `resource materialization ${manifest.id}/${resource.id}`,
      'write',
      validationContext,
    )
  }
}

function validatePersistenceReferences(
  value: unknown,
  identity: string,
  expectedMode: PlatformPersistenceOperationMode | undefined,
  context: PersistenceReferenceValidationContext,
) {
  const { operations, issues } = context
  if (!Array.isArray(value)) {
    issues.push(`${identity} persistence operations must be an array`)
    return
  }
  const seen = new Set<string>()
  for (const reference of value as readonly PlatformPersistenceOperationReference[]) {
    if (!isRecord(reference) || typeof reference.operationId !== 'string') {
      issues.push(`${identity} contains an invalid persistence operation reference`)
      continue
    }
    const key = normalizeIdentity(reference.operationId)
    if (seen.has(key)) {
      issues.push(`${identity} declares duplicate persistence operation ${reference.operationId}`)
      continue
    }
    seen.add(key)
    const operation = operations.get(key)
    if (!operation) {
      reportMissingPersistenceOperation(reference.operationId, key, identity, context)
      continue
    }
    if (expectedMode && operation.mode !== expectedMode) {
      issues.push(
        `${identity} cannot use ${operation.mode} persistence operation ${reference.operationId}; expected ${expectedMode}`,
      )
    }
  }
}

function reportMissingPersistenceOperation(
  operationId: string,
  key: string,
  identity: string,
  context: PersistenceReferenceValidationContext,
) {
  const foreignOwners = [...(context.owners.get(key) ?? [])].filter(
    (owner) => owner !== context.moduleId,
  )
  if (foreignOwners.length > 0) {
    context.issues.push(
      `${identity} references cross-module persistence operation ${operationId} owned by ${foreignOwners.toSorted(compareStable).join(', ')}`,
    )
    return
  }
  context.issues.push(`${identity} references unknown persistence operation ${operationId}`)
}

const validateOnDemandProfileRoute = (
  manifest: PlatformModuleManifest,
  route: PlatformRouteContribution,
  identity: string,
  issues: string[],
) => {
  if (route.onDemandProfileResourceId === undefined) return
  const resource = manifest.server.resources.find(
    ({ id }) => id === route.onDemandProfileResourceId,
  )
  if (
    route.authorization !== 'public-mutation' ||
    resource?.subjectKind !== 'deployment' ||
    resource.eligibility.kind !== 'current-deployment' ||
    resource.profileKeyed !== true ||
    route.onDemandResourceId !== undefined
  ) {
    issues.push(
      `on-demand profile route ${identity} requires a public mutation and a deployment profile resource`,
    )
  }
}

function validateRoutes(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  routeCoordinates: Map<string, string>,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  const routeIds = new Map<string, string>()
  for (const route of manifest.server.routes) {
    claimValue(routeIds, route.id, route.namespace, `route ID in module ${manifest.id}`, issues)
    validateRoute(manifest, sections, route, routeCoordinates, productContracts, issues)
  }
}

function validateRoute(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  route: PlatformRouteContribution,
  routeCoordinates: Map<string, string>,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  const identity = `${manifest.id}/${route.id}`
  validateContributionId(route.id, manifest.id, 'route', issues)
  validateExportName(route.exportName, manifest.id, 'route', issues)
  validateRouteNamespace(manifest.id, route, identity, routeCoordinates, issues)
  validateOnDemandProfileRoute(manifest, route, identity, issues)
  validateMember(
    route.authorization,
    platformAuthorizationStrategies,
    `route ${identity} uses unsupported authorization ${String(route.authorization)}`,
    issues,
  )
  if (route.authorization === 'public') {
    validatePublicRoute(route, identity, productContracts, issues)
    return
  }
  if (route.authorization === 'deployment-administrator') {
    validateAdministratorRoute(route, identity, productContracts, issues)
    return
  }
  if (route.authorization === 'public-mutation') {
    validateAdministratorRoute(route, identity, productContracts, issues)
    return
  }
  validateOrganizationAuthorization(route, `route ${identity}`, issues)
  const section = validateContributionSection(
    manifest,
    sections,
    route,
    `route ${identity}`,
    issues,
  )
  validateClassification(
    route.target,
    platformRouteTargets,
    `route ${identity} uses unsupported target classification ${String(route.target)}`,
    manifest.sections === undefined,
    issues,
  )
  validateClassification(
    route.exposure,
    platformRouteExposures,
    `route ${identity} uses unsupported exposure classification ${String(route.exposure)}`,
    manifest.sections === undefined,
    issues,
  )
  validateManagedReviewerRoute(route, manifest, identity, issues)
  validateRouteExposure(route, section, manifest.id, identity, issues)
  validateOrganizationCommands(route.organizationCommands, route.target, section, identity, issues)
  validateCoreDataProducts(route, `route ${identity}`, 'route', productContracts, issues)
  validateOwnedCharacterRoute(route, identity, issues)
  if (route.onDemandResourceId !== undefined) {
    const resource = manifest.server.resources.find(({ id }) => id === route.onDemandResourceId)
    if (
      route.authorization !== 'owned-character' ||
      route.audience !== 'member' ||
      (route.additionalRequiredPermissions?.length ?? 0) > 0 ||
      resource?.subjectKind !== 'character' ||
      resource.eligibility.kind !== 'current-owned-character' ||
      resource.scheduled !== false
    ) {
      issues.push(`on-demand route ${identity} requires an unscheduled owned-character resource`)
    }
  }
}

const validatePublicRoute = (
  route: PlatformRouteContribution,
  identity: string,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) => {
  for (const key of [
    'audience',
    'requiredPermission',
    'additionalRequiredPermissions',
    'sectionId',
    'target',
    'exposure',
    'reviewerEvidenceResources',
    'organizationCommands',
    'onDemandResourceId',
  ] as const) {
    if (route[key] !== undefined) issues.push(`public route ${identity} cannot declare ${key}`)
  }
  validateCoreDataProducts(route, `route ${identity}`, 'route', productContracts, issues)
}

const validateAdministratorRoute = (
  route: PlatformRouteContribution,
  identity: string,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) => {
  for (const key of [
    'audience',
    'requiredPermission',
    'additionalRequiredPermissions',
    'sectionId',
    'target',
    'exposure',
    'reviewerEvidenceResources',
    'organizationCommands',
    'onDemandResourceId',
  ] as const) {
    if (route[key] !== undefined)
      issues.push(`administrator route ${identity} cannot declare ${key}`)
  }
  validateCoreDataProducts(route, `route ${identity}`, 'route', productContracts, issues)
}

function validateRouteNamespace(
  moduleId: string,
  route: PlatformRouteContribution,
  identity: string,
  routeCoordinates: Map<string, string>,
  issues: string[],
) {
  const moduleNamespace = `/${moduleId}`
  if (route.namespace !== moduleNamespace && !route.namespace.startsWith(`${moduleNamespace}/`)) {
    issues.push(
      `route ${identity} namespace must be ${moduleNamespace} or begin with ${moduleNamespace}/`,
    )
  }
  if (!isNormalizedPath(route.namespace)) {
    issues.push(`route ${identity} has invalid namespace ${route.namespace}`)
  }
  claimValue(
    routeCoordinates,
    canonicalizePath(resolvePlatformModuleRoutePath(route.namespace)),
    moduleId,
    'module route coordinate',
    issues,
  )
}

function validateManagedReviewerRoute(
  route: PlatformRouteContribution,
  manifest: PlatformModuleManifest,
  identity: string,
  issues: string[],
) {
  const managedReviewerTarget = route.target !== undefined && route.target !== 'caller'
  if (managedReviewerTarget && route.authorization !== 'authenticated-session') {
    issues.push(`managed reviewer route ${identity} must use authenticated-session authorization`)
  }
  if (managedReviewerTarget && route.audience === 'member') {
    issues.push(`managed reviewer route ${identity} must require an HR or director audience`)
  }
  validateManagedReviewerSearchRoute(route, manifest.id, identity, issues)
  validateReviewerEvidenceRoute(route, manifest, identity, issues)
  validateManagedReviewerRouteParameters(route, identity, issues)
}

const validateReviewerEvidenceResource = (
  route: PlatformRouteContribution,
  manifest: PlatformModuleManifest,
  identity: string,
  resourceId: string,
  issues: string[],
) => {
  const resource = manifest.server.resources.find(({ id }) => id === resourceId)
  if (!resource) {
    issues.push(`reviewer evidence route ${identity} references unknown resource ${resourceId}`)
    return
  }
  if (resource.sectionId !== route.sectionId) {
    issues.push(
      `reviewer evidence route ${identity} resource ${resourceId} must belong to section ${String(route.sectionId)}`,
    )
    return
  }
  if (
    resource.subjectKind !== 'character' ||
    resource.eligibility.kind !== 'current-managed-member-character'
  ) {
    issues.push(
      `reviewer evidence route ${identity} resource ${resourceId} must be a character resource with current-managed-member-character eligibility`,
    )
  }
}

const validateReviewerEvidenceBindings = (
  route: PlatformRouteContribution,
  manifest: PlatformModuleManifest,
  identity: string,
  resources: NonNullable<PlatformRouteContribution['reviewerEvidenceResources']>,
  issues: string[],
) => {
  const seen = new Set<string>()
  for (const { resourceId, field } of resources) {
    if (seen.has(resourceId)) {
      issues.push(`reviewer evidence route ${identity} repeats resource ${resourceId}`)
    }
    seen.add(resourceId)
    if (field !== null && !field.trim()) {
      issues.push(`reviewer evidence route ${identity} resource ${resourceId} has an empty field`)
    }
    validateReviewerEvidenceResource(route, manifest, identity, resourceId, issues)
  }
}

function validateReviewerEvidenceRoute(
  route: PlatformRouteContribution,
  manifest: PlatformModuleManifest,
  identity: string,
  issues: string[],
) {
  const hasPersistence = route.persistenceOperations.length > 0
  const resources = route.reviewerEvidenceResources
  const managedReviewerTarget = route.target !== undefined && route.target !== 'caller'
  if (!managedReviewerTarget) {
    if (resources !== undefined) {
      issues.push(`non-reviewer route ${identity} cannot declare reviewerEvidenceResources`)
    }
    return
  }
  if (!hasPersistence && resources === undefined) {
    return
  }
  if (resources === undefined || resources.length === 0) {
    issues.push(
      `managed reviewer route ${identity} cannot receive generic route persistence; use a target-bound platform capability`,
    )
    return
  }
  if (
    route.target !== 'managed-organization-character' ||
    route.exposure !== 'sensitive-evidence'
  ) {
    issues.push(
      `reviewer evidence route ${identity} must target one managed character with sensitive-evidence exposure`,
    )
  }
  if (route.persistenceOperations.length !== 1) {
    issues.push(`reviewer evidence route ${identity} must declare exactly one read operation`)
  }
  validateReviewerEvidenceBindings(route, manifest, identity, resources, issues)
}

function validateManagedReviewerSearchRoute(
  route: PlatformRouteContribution,
  moduleId: string,
  identity: string,
  issues: string[],
) {
  if (route.target !== 'managed-organization-account-search') {
    return
  }
  if ((route.additionalRequiredPermissions?.length ?? 0) === 0) {
    issues.push(`managed reviewer search route ${identity} must require a summary permission`)
  }
  if (route.requiredPermission !== `${moduleId}.search`) {
    issues.push(`managed reviewer search route ${identity} must require ${moduleId}.search`)
  }
  if (!route.additionalRequiredPermissions?.includes(`${moduleId}.summary.read`)) {
    issues.push(
      `managed reviewer search route ${identity} must additionally require ${moduleId}.summary.read`,
    )
  }
}

function validateManagedReviewerRouteParameters(
  route: PlatformRouteContribution,
  identity: string,
  issues: string[],
) {
  const namespaceSegments = new Set(route.namespace.split('/'))
  if (
    (route.target === 'managed-organization-account' ||
      route.target === 'managed-organization-character') &&
    !namespaceSegments.has(':userId')
  ) {
    issues.push(`managed reviewer route ${identity} must include :userId in its namespace`)
  }
  if (route.target === 'managed-organization-character' && !namespaceSegments.has(':characterId')) {
    issues.push(
      `managed reviewer character route ${identity} must include :characterId in its namespace`,
    )
  }
}

function validateRouteExposure(
  route: PlatformRouteContribution,
  section: PlatformModuleSectionContribution | undefined,
  moduleId: string,
  identity: string,
  issues: string[],
) {
  if (route.exposure === 'sensitive-evidence') {
    validateSensitiveRouteExposure(route, section, moduleId, identity, issues)
    return
  }
  if (section?.kind === 'sensitive-evidence') {
    issues.push(`route ${identity} in a sensitive-evidence section must declare sensitive exposure`)
  }
}

function validateSensitiveRouteExposure(
  route: PlatformRouteContribution,
  section: PlatformModuleSectionContribution | undefined,
  moduleId: string,
  identity: string,
  issues: string[],
) {
  if (section?.kind !== 'sensitive-evidence') {
    issues.push(`sensitive route ${identity} must use a sensitive-evidence section`)
  }
  if (
    route.target !== 'managed-organization-account' &&
    route.target !== 'managed-organization-character'
  ) {
    issues.push(`sensitive route ${identity} must declare a managed reviewer target`)
  }
  if (section && route.requiredPermission !== `${moduleId}.${section.id}.read`) {
    issues.push(`sensitive route ${identity} must require ${moduleId}.${section.id}.read`)
  }
}

function validateOwnedCharacterRoute(
  route: PlatformRouteContribution,
  identity: string,
  issues: string[],
) {
  if (
    route.authorization === 'owned-character' &&
    !route.namespace.split('/').includes(':characterId')
  ) {
    issues.push(`owned-character route ${identity} must include :characterId in its namespace`)
  }
}

function validateOrganizationCommands(
  value: unknown,
  target: unknown,
  section: PlatformModuleSectionContribution | undefined,
  identity: string,
  issues: string[],
) {
  if (value === undefined) {
    return
  }
  if (!Array.isArray(value) || value.length === 0) {
    issues.push(`route ${identity} organization commands must be a non-empty array`)
    return
  }
  collectOrganizationCommandIds(value, identity, issues)
  if (target !== 'managed-organization-account' && target !== 'managed-organization-character') {
    issues.push(`route ${identity} organization commands require a managed reviewer target`)
  }
  if (section?.kind !== 'access-management') {
    issues.push(`route ${identity} organization commands require an access-management section`)
  }
}

function collectOrganizationCommandIds(
  value: readonly unknown[],
  identity: string,
  issues: string[],
) {
  const commandIds = new Set<string>()
  for (const commandId of value) {
    if (
      typeof commandId !== 'string' ||
      !(platformOrganizationCommandIds as readonly string[]).includes(commandId)
    ) {
      issues.push(
        `route ${identity} declares unsupported organization command ${String(commandId)}`,
      )
      continue
    }
    if (commandIds.has(commandId)) {
      issues.push(`route ${identity} declares duplicate organization command ${commandId}`)
    } else {
      commandIds.add(commandId)
    }
  }
}

function validateActivityProviders(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  providerIds: Map<string, string>,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  for (const provider of manifest.server.activityProviders) {
    const identity = `${manifest.id}/${provider.id}`
    validateContributionId(provider.id, manifest.id, 'activity provider', issues)
    validateExportName(provider.exportName, manifest.id, 'activity provider', issues)
    validateOrganizationAuthorization(provider, `activity provider ${identity}`, issues)
    const section = validateContributionSection(
      manifest,
      sections,
      provider,
      `activity provider ${identity}`,
      issues,
    )
    if (section?.kind === 'sensitive-evidence') {
      issues.push(
        `activity provider ${identity} cannot expose a sensitive-evidence section outside an audited reviewer route`,
      )
    }
    validateCoreDataProducts(
      provider,
      `activity provider ${identity}`,
      'activity-provider',
      productContracts,
      issues,
    )
    claimValue(providerIds, identity, manifest.id, 'activity provider identity', issues)
    if (
      !Number.isSafeInteger(provider.freshness?.staleAfterSeconds) ||
      provider.freshness.staleAfterSeconds <= 0
    ) {
      issues.push(`activity provider ${identity} must use a positive whole stale interval`)
    }
  }
}

function validateMigrations(
  manifest: PlatformModuleManifest,
  migrationIds: Map<string, string>,
  issues: string[],
) {
  for (const migration of manifest.server.migrations) {
    const identity = `${manifest.id}/${migration.name}`
    if (!migration.name.startsWith(`${manifest.id}-`) || !migration.name.endsWith('.sql')) {
      issues.push(`migration ${identity} must use ${manifest.id}-*.sql`)
    }
    if (!isPlatformMigrationFilename(migration.name)) {
      issues.push(`migration ${identity} must be a package-local filename`)
    }
    claimValue(migrationIds, identity, manifest.id, 'migration identity', issues)
  }
}

function validateEsiOperations(manifest: PlatformModuleManifest, issues: string[]) {
  for (const operation of manifest.server.esiOperations) {
    validateContributionId(operation.id, manifest.id, 'ESI operation', issues)
    validateExportName(operation.exportName, manifest.id, 'ESI operation', issues)
  }
}

function validateResources(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  esiOperationIds: ReadonlyMap<string, string>,
  resourceIds: Map<string, string>,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  for (const resource of manifest.server.resources) {
    validateResource(
      manifest,
      sections,
      resource,
      esiOperationIds,
      resourceIds,
      productContracts,
      issues,
    )
  }
}

function validateResource(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  resource: PlatformResourceContribution,
  esiOperationIds: ReadonlyMap<string, string>,
  resourceIds: Map<string, string>,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  const identity = `${manifest.id}/${resource.id}`
  const profileKeyed = 'profileKeyed' in resource && resource.profileKeyed === true
  if (profileKeyed && (resource.subjectKind !== 'deployment' || resource.scheduled !== false)) {
    issues.push(`profile-keyed resource ${identity} must be an unscheduled deployment resource`)
  }
  if ('profileKeyed' in resource && resource.profileKeyed !== undefined && !profileKeyed) {
    issues.push(`resource ${identity} has invalid profile-keyed configuration`)
  }
  validateContributionId(resource.id, manifest.id, 'resource', issues)
  validateExportName(resource.exportName, manifest.id, 'resource', issues)
  const section = validateContributionSection(
    manifest,
    sections,
    resource,
    `resource ${identity}`,
    issues,
  )
  if (manifest.sections !== undefined && section?.kind !== 'sensitive-evidence') {
    issues.push(`resource ${identity} must use a sensitive-evidence section`)
  }
  claimValue(resourceIds, resource.id, manifest.id, 'resource ID', issues)
  const expectedEligibility = validateResourceSubjectKind(resource, identity, issues)
  validateResourceMaterializationInterval(resource, identity, issues)
  validateResourceEligibility(resource, section, expectedEligibility, identity, issues)
  if (!esiOperationIds.has(normalizeIdentity(resource.operationId))) {
    issues.push(`resource ${identity} references unknown ESI operation ${resource.operationId}`)
  }
  validateDependentEsiOperations(resource, identity, esiOperationIds, issues)
  validateResourceBatch(resource, identity, esiOperationIds, issues)
  validateCoreDataProducts(
    resource,
    `resource ${identity}`,
    'resource-projection',
    productContracts,
    issues,
  )
}

function validateResourceSubjectKind(
  resource: PlatformResourceContribution,
  identity: string,
  issues: string[],
) {
  if (resource.subjectKind === 'character') {
    return
  }
  const expectedEligibility = resourceEligibilityBySubject[resource.subjectKind]
  if (!expectedEligibility) {
    issues.push(
      `resource ${identity} uses unsupported subject kind ${String(resource.subjectKind)}`,
    )
  }
  return expectedEligibility
}

function validateResourceMaterializationInterval(
  resource: PlatformResourceContribution,
  identity: string,
  issues: string[],
) {
  if (resource.freshness !== undefined) {
    validateMember(
      resource.freshness,
      platformResourceFreshnessPolicies,
      `resource ${identity} uses invalid freshness policy`,
      issues,
    )
  }
  if (
    !Number.isSafeInteger(resource.materializationIntervalSeconds) ||
    resource.materializationIntervalSeconds <= 0
  ) {
    issues.push(`resource ${identity} must use a positive whole interval`)
  }
}

function validateResourceEligibility(
  resource: PlatformResourceContribution,
  section: PlatformModuleSectionContribution | undefined,
  expectedEligibility:
    | (typeof resourceEligibilityBySubject)[keyof typeof resourceEligibilityBySubject]
    | undefined,
  identity: string,
  issues: string[],
) {
  const eligibilityKind = resource.eligibility?.kind
  if (!resourceEligibilityKinds.has(eligibilityKind as never)) {
    issues.push(`resource ${identity} uses unsupported eligibility ${String(eligibilityKind)}`)
  } else if (
    resource.subjectKind === 'character' &&
    !characterResourceEligibilityKinds.has(eligibilityKind as never)
  ) {
    issues.push(
      `resource ${identity} eligibility ${String(eligibilityKind)} is incompatible with subject kind character`,
    )
  } else if (expectedEligibility && eligibilityKind !== expectedEligibility) {
    issues.push(
      `resource ${identity} eligibility ${String(eligibilityKind)} is incompatible with subject kind ${String(resource.subjectKind)}; expected ${expectedEligibility}`,
    )
  }
  if (
    eligibilityKind === 'current-managed-member-character' &&
    section?.kind !== 'sensitive-evidence'
  ) {
    issues.push(
      `resource ${identity} managed-member eligibility requires a sensitive-evidence section`,
    )
  }
  if (
    resource.subjectKind === 'character' &&
    section?.kind === 'sensitive-evidence' &&
    eligibilityKind !== 'current-managed-member-character'
  ) {
    issues.push(
      `resource ${identity} in a sensitive-evidence section must use current-managed-member-character eligibility`,
    )
  }
}

export function validateCoreDataProducts(
  contribution: { readonly coreDataProducts?: unknown },
  identity: string,
  context: CoreDataContributionContext,
  productContracts: PlatformModuleValidationAuthorities['coreDataProductContracts'],
  issues: string[],
) {
  const products = contribution.coreDataProducts
  if (products === undefined) {
    return
  }
  if (!Array.isArray(products)) {
    issues.push(`${identity} core-data products must be an array`)
    return
  }
  const seen = new Set<string>()
  for (const product of products) {
    if (typeof product !== 'string' || !Object.hasOwn(productContracts, product)) {
      issues.push(`${identity} references unknown core-data product ${String(product)}`)
      continue
    }
    if (seen.has(product)) {
      issues.push(`${identity} declares duplicate core-data product ${product}`)
      continue
    }
    seen.add(product)
    const contract = productContracts[product]!
    if (contract.sensitivity !== 'public') {
      issues.push(`${identity} cannot declare protected core-data product ${product}`)
    }
    if (contract.audience !== 'installed-module') {
      issues.push(`${identity} has incompatible audience for core-data product ${product}`)
    }
    if (!(contract.permittedContexts as readonly CoreDataContributionContext[]).includes(context)) {
      issues.push(`${identity} cannot use core-data product ${product} in ${context}`)
    }
  }
}

function validateDependentEsiOperations(
  resource: PlatformResourceContribution,
  identity: string,
  esiOperationIds: ReadonlyMap<string, string>,
  issues: string[],
) {
  for (const operationId of resource.dependentOperationIds ?? []) {
    if (!esiOperationIds.has(normalizeIdentity(operationId)))
      issues.push(
        `resource ${identity} references undeclared dependent ESI operation ${operationId}`,
      )
  }
}

function validateResourceBatch(
  resource: PlatformResourceContribution,
  identity: string,
  esiOperationIds: ReadonlyMap<string, string>,
  issues: string[],
) {
  if (resource.batch === undefined) {
    return
  }
  if (Array.isArray(resource.coreDataProducts) && resource.coreDataProducts.length > 0) {
    issues.push(`resource ${identity} cannot declare core-data products with batch execution`)
  }
  if (resource.subjectKind !== 'character') {
    issues.push(`resource ${identity} may only declare a batch for character subjects`)
  }
  validateMember(
    resource.batch.mode,
    platformResourceBatchModes,
    `resource ${identity} uses unsupported batch mode ${String(resource.batch.mode)}`,
    issues,
  )
  if (!esiOperationIds.has(normalizeIdentity(resource.batch.operationId))) {
    issues.push(
      `resource ${identity} references unknown batch ESI operation ${resource.batch.operationId}`,
    )
  }
}

function validatePages(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  issues: string[],
) {
  for (const page of manifest.nuxt.pages) {
    const identity = `${manifest.id}/${page.id}`
    validateContributionId(page.id, manifest.id, 'page', issues)
    validateContributionSection(manifest, sections, page, `page ${identity}`, issues)
    if (!page.name.startsWith(`eve-${manifest.id}-`)) {
      issues.push(`page ${identity} name must begin with eve-${manifest.id}-`)
    }
    if (!isNormalizedPath(page.path)) {
      issues.push(`page ${identity} has invalid path ${page.path}`)
    }
    if (
      !page.file.startsWith('src/runtime/app/pages/') ||
      !page.file.endsWith('.vue') ||
      page.file.split('/').some((segment) => segment === '.' || segment === '..')
    ) {
      issues.push(`page ${identity} file must be a Vue file under src/runtime/app/pages`)
    }
    validateMember(
      page.extensionPoint,
      platformPageExtensionPoints,
      `page ${identity} uses unsupported extension point ${String(page.extensionPoint)}`,
      issues,
    )
    validateMember(
      page.audience,
      platformNavigationAudiences,
      `page ${identity} uses unsupported audience ${String(page.audience)}`,
      issues,
    )
  }
}

function validateNavigation(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  navigationIds: Map<string, string>,
  issues: string[],
) {
  for (const navigation of manifest.nuxt.navigation) {
    const identity = `${manifest.id}/${navigation.id}`
    validateContributionId(navigation.id, manifest.id, 'navigation', issues)
    validateContributionSection(manifest, sections, navigation, `navigation ${identity}`, issues)
    if (navigation.icon !== undefined) {
      validateMember(
        navigation.icon,
        platformIconTokens,
        `navigation ${identity} uses invalid icon ${String(navigation.icon)}`,
        issues,
      )
    }
    validateMember(
      navigation.audience,
      platformNavigationAudiences,
      `navigation ${identity} uses unsupported audience ${String(navigation.audience)}`,
      issues,
    )
    validateMember(
      navigation.placement,
      platformNavigationPlacements,
      `navigation ${identity} uses unsupported placement ${String(navigation.placement)}`,
      issues,
    )
    if (!Number.isSafeInteger(navigation.order)) {
      issues.push(`navigation ${identity} order must be a safe integer`)
    }
    if (!manifest.nuxt.pages.some((page) => page.name === navigation.pageName)) {
      issues.push(`navigation ${identity} references undeclared page ${navigation.pageName}`)
    }
    claimValue(navigationIds, navigation.id, manifest.id, 'navigation ID', issues)
  }
}

function validateRouteNamespaceIntersections(manifest: PlatformModuleManifest, issues: string[]) {
  const routes = manifest.server.routes.map((route) => ({
    canonical: canonicalizePath(route.namespace),
    namespace: route.namespace,
    segments: route.namespace.split('/').filter(Boolean),
  }))
  for (const [index, route] of routes.entries()) {
    for (const candidate of routes.slice(index + 1)) {
      if (route.canonical === candidate.canonical) {
        continue
      }
      if (routeSegmentsIntersect(route.segments, candidate.segments)) {
        issues.push(
          `module route coordinates ${resolvePlatformModuleRoutePath(route.namespace)} and ${resolvePlatformModuleRoutePath(candidate.namespace)} overlap in module ${manifest.id}`,
        )
      }
    }
  }
}

function routeSegmentsIntersect(left: readonly string[], right: readonly string[]) {
  const sharedLength = Math.min(left.length, right.length)
  for (let index = 0; index < sharedLength; index += 1) {
    const leftSegment = left[index] ?? ''
    const rightSegment = right[index] ?? ''
    if (leftSegment === '*' || rightSegment === '*') {
      return true
    }
    if (
      !leftSegment.startsWith(':') &&
      !rightSegment.startsWith(':') &&
      leftSegment !== rightSegment
    ) {
      return false
    }
  }
  return true
}

function validateManifestIdentity(
  manifest: PlatformModuleManifest,
  reservedModuleIds: ReadonlySet<string>,
  issues: string[],
) {
  const identifierIssues = platformModuleIdIssues(manifest.id)
  if (identifierIssues.includes('syntax')) {
    issues.push(`module ID ${manifest.id} must be lowercase kebab-case`)
  }
  if (identifierIssues.includes('too-long')) {
    issues.push(`module ID ${manifest.id} must be at most 44 characters`)
  }
  if (reservedModuleIds.has(manifest.id.toLowerCase())) {
    issues.push(`module ID ${manifest.id} is reserved`)
  }
  if (typeof manifest.defaultEnabled !== 'boolean') {
    issues.push(`module ${manifest.id} must declare a boolean defaultEnabled value`)
  }
}

function validateSections(manifest: PlatformModuleManifest, issues: string[]) {
  const sections = new Map<string, PlatformModuleSectionContribution>()
  if (manifest.sections === undefined) {
    return sections
  }
  if (!Array.isArray(manifest.sections) || manifest.sections.length === 0) {
    issues.push(`module ${manifest.id} sections must be a non-empty array when declared`)
    return sections
  }
  for (const section of manifest.sections) {
    validateSection(manifest.id, section, sections, issues)
  }
  return sections
}

function validateSection(
  moduleId: string,
  section: PlatformModuleSectionContribution | null | undefined,
  sections: Map<string, PlatformModuleSectionContribution>,
  issues: string[],
) {
  const identity = `${moduleId}/${String(section?.id)}`
  if (!section || typeof section.id !== 'string') {
    issues.push(`module ${moduleId} contains an invalid section declaration`)
    return
  }
  validateContributionId(section.id, moduleId, 'section', issues)
  const normalizedId = normalizeIdentity(section.id)
  if (sections.has(normalizedId)) {
    issues.push(`section ID ${section.id} is duplicated in ${moduleId}`)
  } else {
    sections.set(normalizedId, section)
  }
  validateMember(
    section.kind,
    platformModuleSectionKinds,
    `section ${identity} uses unsupported kind ${String(section.kind)}`,
    issues,
  )
  if (section.defaultEnabled !== false) {
    issues.push(`section ${identity} must default disabled`)
  }
  if (section.kind === 'sensitive-evidence') {
    if (!Number.isSafeInteger(section.disclosureRevision) || section.disclosureRevision < 1) {
      issues.push(`sensitive section ${identity} must declare a positive disclosure revision`)
    }
  } else if (section.disclosureRevision !== undefined) {
    issues.push(`non-evidence section ${identity} cannot declare a disclosure revision`)
  }
}

function validateContributionSection(
  manifest: PlatformModuleManifest,
  sections: ReadonlyMap<string, PlatformModuleSectionContribution>,
  contribution: { readonly sectionId?: unknown },
  identity: string,
  issues: string[],
) {
  if (manifest.sections === undefined) {
    if (contribution.sectionId !== undefined) {
      issues.push(`${identity} cannot declare a section when module ${manifest.id} has none`)
    }
    return
  }
  if (typeof contribution.sectionId !== 'string') {
    issues.push(`${identity} must declare exactly one section`)
    return
  }
  const section = sections.get(normalizeIdentity(contribution.sectionId))
  if (!section) {
    issues.push(`${identity} references unknown section ${contribution.sectionId}`)
  }
  return section
}

function validateClassification(
  value: unknown,
  allowed: readonly string[],
  message: string,
  optional: boolean,
  issues: string[],
) {
  if (optional && value === undefined) {
    return
  }
  if (typeof value !== 'string' || !allowed.includes(value)) {
    issues.push(message)
  }
}

function validateRelease(manifest: PlatformModuleManifest, issues: string[]) {
  const { release } = manifest
  if (!isPlatformPackageName(release.publisherPackage)) {
    issues.push(`module ${manifest.id} publisher package must be a valid npm package name`)
  }
  if (!isPlatformPackageName(manifest.server.package)) {
    issues.push(`module ${manifest.id} server package must be a valid npm package name`)
  }
  if (!isPlatformPackageName(manifest.nuxt.package)) {
    issues.push(`module ${manifest.id} Nuxt package must be a valid npm package name`)
  }
  if (!isPlatformSemanticVersion(release.version)) {
    issues.push(`module ${manifest.id} release version must be a semantic version`)
  }
  if (!isPlatformSemanticVersionRange(release.hostContractRange)) {
    issues.push(`module ${manifest.id} host contract range must be a semantic version range`)
  }
  const packageNames = [release.publisherPackage, manifest.server.package, manifest.nuxt.package]
  if (new Set(packageNames).size !== packageNames.length) {
    issues.push(`module ${manifest.id} manifest, server, and Nuxt packages must be distinct`)
  }
}

function validatePermissions(manifest: PlatformModuleManifest, issues: string[]) {
  const permissions = new Map<string, PlatformPermissionDeclaration>()
  if (manifest.permissions === undefined) {
    return permissions
  }
  if (manifest.permissions.length === 0) {
    issues.push(`module ${manifest.id} permissions must be a non-empty array when declared`)
  }
  for (const permission of manifest.permissions) {
    const identity = `permission ${permission.key}`
    if (!isPlatformPermissionKey(permission.key) || !permission.key.startsWith(`${manifest.id}.`)) {
      issues.push(`${identity} must belong to module namespace ${manifest.id}.`)
    }
    const key = normalizeIdentity(permission.key)
    if (permissions.has(key)) {
      issues.push(`${identity} is duplicated in ${manifest.id}`)
    } else {
      permissions.set(key, permission)
    }
    validateDisplayText(permission.label, `${identity} label`, 80, issues)
    validateDisplayText(permission.purpose, `${identity} purpose`, 500, issues)
    validateAudienceList(permission.audiences, identity, issues)
    validateMember(
      permission.sensitivity,
      platformPermissionSensitivities,
      `${identity} uses unsupported sensitivity ${String(permission.sensitivity)}`,
      issues,
    )
    if (typeof permission.reviewAllowed !== 'boolean') {
      issues.push(`${identity} must declare a boolean reviewAllowed policy`)
    }
  }
  return permissions
}

function validatePermissionProfiles(
  manifest: PlatformModuleManifest,
  permissions: ReadonlyMap<string, PlatformPermissionDeclaration>,
  issues: string[],
) {
  if (manifest.permissionProfiles === undefined) {
    return
  }
  if (manifest.permissionProfiles.length === 0) {
    issues.push(`module ${manifest.id} permission profiles must be a non-empty array when declared`)
  }
  const profileIds = new Map<string, string>()
  for (const profile of manifest.permissionProfiles) {
    const identity = `permission profile ${manifest.id}/${profile.id}`
    validateContributionId(profile.id, manifest.id, 'permission profile', issues)
    claimValue(profileIds, profile.id, manifest.id, 'permission profile ID', issues)
    validateDisplayText(profile.label, `${identity} label`, 80, issues)
    validateDisplayText(profile.description, `${identity} description`, 500, issues)
    validateAudienceList(profile.audiences, identity, issues)
    validatePermissionReferences(profile.permissions, identity, permissions, undefined, issues)
  }
}

function validateCatalogedContributionPermissions(
  manifest: PlatformModuleManifest,
  permissions: ReadonlyMap<string, PlatformPermissionDeclaration>,
  issues: string[],
) {
  for (const route of manifest.server.routes) {
    if (
      route.authorization === 'public' ||
      route.authorization === 'public-mutation' ||
      route.authorization === 'deployment-administrator'
    )
      continue
    validatePermissionReferences(
      [route.requiredPermission, ...(route.additionalRequiredPermissions ?? [])],
      `route ${manifest.id}/${route.id}`,
      permissions,
      route.audience,
      issues,
    )
  }
  for (const provider of manifest.server.activityProviders) {
    validatePermissionReferences(
      [provider.requiredPermission, ...(provider.additionalRequiredPermissions ?? [])],
      `activity provider ${manifest.id}/${provider.id}`,
      permissions,
      provider.audience,
      issues,
    )
  }
}

function validateReviewerContributions(
  manifest: PlatformModuleManifest,
  permissions: ReadonlyMap<string, PlatformPermissionDeclaration>,
  contributionIds: Map<string, string>,
  routeLinks: Map<string, string>,
  panelExports: Map<string, string>,
  orderPositions: Map<string, string>,
  issues: string[],
) {
  const context: ReviewerContributionValidationContext = {
    contributionIds,
    issues,
    manifest,
    orderPositions,
    panelExports,
    permissions,
    routeLinks,
  }
  for (const contribution of manifest.reviewerContributions ?? []) {
    validateReviewerContribution(contribution, context)
  }
}

const validateReviewerDirectoryAction = (
  contribution: PlatformReviewerContribution,
  identity: string,
  issues: string[],
) => {
  if (contribution.directoryAction === undefined) return
  validateMember(
    contribution.directoryAction,
    platformReviewerDirectoryActions,
    `${identity} uses invalid directory action`,
    issues,
  )
  if (
    contribution.directoryAction === 'manage-account' &&
    contribution.target !== 'managed-organization-account'
  ) {
    issues.push(`${identity} directory action requires target managed-organization-account`)
  }
}

function validateReviewerContribution(
  contribution: PlatformReviewerContribution,
  context: ReviewerContributionValidationContext,
) {
  const {
    manifest,
    permissions,
    contributionIds,
    routeLinks,
    panelExports,
    orderPositions,
    issues,
  } = context
  const identity = `reviewer contribution ${manifest.id}/${contribution.id}`
  validateContributionId(contribution.id, manifest.id, 'reviewer contribution', issues)
  claimValue(contributionIds, contribution.id, manifest.id, 'reviewer contribution ID', issues)
  claimValue(
    routeLinks,
    `${manifest.id}/${contribution.routeId}`,
    identity,
    'reviewer route link',
    issues,
  )
  claimValue(
    panelExports,
    `${manifest.nuxt.package}:${contribution.panelExport}`,
    identity,
    'reviewer panel export',
    issues,
  )
  validateMember(
    contribution.target,
    platformReviewerTargetKinds,
    `${identity} uses unsupported target ${String(contribution.target)}`,
    issues,
  )
  if (contribution.placement !== undefined) {
    validateMember(
      contribution.placement,
      platformReviewerPlacements,
      `${identity} uses invalid placement ${String(contribution.placement)}`,
      issues,
    )
    if (contribution.target !== 'managed-organization-character') {
      issues.push(`${identity} placement requires an exact managed-organization character target`)
    }
  }
  if (contribution.audience !== 'hr' && contribution.audience !== 'director') {
    issues.push(`${identity} must require an HR or director audience`)
  }
  validatePermissionReferences(
    [
      contribution.requiredPermission,
      ...(contribution.directoryPermission ? [contribution.directoryPermission] : []),
    ],
    identity,
    permissions,
    contribution.audience,
    issues,
  )
  const route = manifest.server.routes.find(({ id }) => id === contribution.routeId)
  validateReviewerDirectoryAction(contribution, identity, issues)
  validateReviewerContributionRoute(contribution, route, identity, issues)
  if (!isPlatformPackageExport(contribution.panelExport)) {
    issues.push(`${identity} panel export must be a package subpath export`)
  }
  validateDisplayText(contribution.label, `${identity} label`, 80, issues)
  validateDisplayText(contribution.description, `${identity} description`, 500, issues)
  validateMember(
    contribution.icon,
    platformIconTokens,
    `${identity} uses invalid icon ${String(contribution.icon)}`,
    issues,
  )
  validateReviewerContributionOrder(contribution, manifest.id, orderPositions, identity, issues)
}

function validateReviewerContributionRoute(
  contribution: PlatformReviewerContribution,
  route: PlatformRouteContribution | undefined,
  identity: string,
  issues: string[],
) {
  if (!route) {
    issues.push(`${identity} references unknown route ${contribution.routeId}`)
    return
  }
  if (route.target !== contribution.target) {
    issues.push(`${identity} target must match route ${contribution.routeId}`)
  }
  if (contribution.placement && !route.sectionId) {
    issues.push(`${identity} landing placement requires a section-bound route`)
  }
  if (route.audience !== contribution.audience) {
    issues.push(`${identity} audience must match route ${contribution.routeId}`)
  }
  if (route.requiredPermission !== contribution.requiredPermission) {
    issues.push(`${identity} permission must match route ${contribution.routeId}`)
  }
  if ((route.additionalRequiredPermissions?.length ?? 0) > 0) {
    issues.push(
      `${identity} route ${contribution.routeId} cannot require additional permissions not represented by the contribution`,
    )
  }
}

function validateReviewerContributionOrder(
  contribution: PlatformReviewerContribution,
  moduleId: string,
  orderPositions: Map<string, string>,
  identity: string,
  issues: string[],
) {
  if (!Number.isSafeInteger(contribution.order) || contribution.order < 0) {
    issues.push(`${identity} order must be a non-negative safe integer`)
    return
  }
  claimValue(
    orderPositions,
    String(contribution.order),
    `${moduleId}/${contribution.id}`,
    'reviewer contribution order',
    issues,
  )
}

function validatePermissionReferences(
  permissionKeys: readonly string[],
  identity: string,
  permissions: ReadonlyMap<string, PlatformPermissionDeclaration>,
  audience: string | undefined,
  issues: string[],
) {
  if (permissionKeys.length === 0) {
    issues.push(`${identity} must reference at least one cataloged permission`)
    return
  }
  const seen = new Set<string>()
  for (const permissionKey of permissionKeys) {
    const key = normalizeIdentity(permissionKey)
    if (seen.has(key)) {
      issues.push(`${identity} references duplicate permission ${permissionKey}`)
      continue
    }
    seen.add(key)
    const permission = permissions.get(key)
    if (!permission) {
      issues.push(`${identity} references unknown catalog permission ${permissionKey}`)
      continue
    }
    if (audience !== undefined && !permission.audiences.includes(audience as never)) {
      issues.push(
        `${identity} audience ${audience} is not eligible for permission ${permissionKey}`,
      )
    }
  }
}

function validateAudienceList(value: readonly string[], identity: string, issues: string[]) {
  if (value.length === 0) {
    issues.push(`${identity} audiences must be non-empty`)
  }
  const seen = new Set<string>()
  for (const audience of value) {
    validateMember(
      audience,
      platformOrganizationAudiences,
      `${identity} uses unsupported audience ${String(audience)}`,
      issues,
    )
    if (seen.has(audience)) {
      issues.push(`${identity} declares duplicate audience ${audience}`)
    } else {
      seen.add(audience)
    }
  }
}

function validateDisplayText(value: string, identity: string, maxLength: number, issues: string[]) {
  if (value.trim().length === 0 || value !== value.trim() || value.length > maxLength) {
    issues.push(`${identity} must be non-empty, trimmed, and at most ${maxLength} characters`)
  }
}

function validateContributionId(value: string, moduleId: string, kind: string, issues: string[]) {
  if (!isPlatformContributionId(value)) {
    issues.push(`${kind} ${moduleId}/${value} must use a lowercase kebab-case ID`)
  }
}

function validateExportName(value: string, moduleId: string, kind: string, issues: string[]) {
  if (!isPlatformExportName(value)) {
    issues.push(`${kind} ${moduleId} export ${value} is not a valid JavaScript export name`)
  }
}

function validateOrganizationAuthorization(
  contribution: {
    readonly audience: unknown
    readonly requiredPermission: unknown
    readonly additionalRequiredPermissions?: unknown
  },
  identity: string,
  issues: string[],
) {
  if (!platformOrganizationAudiences.includes(contribution.audience as never)) {
    issues.push(
      `${identity} uses unsupported organization audience ${String(contribution.audience)}`,
    )
  }
  if (!isValidPermissionKey(contribution.requiredPermission)) {
    issues.push(`${identity} must declare a valid required permission`)
  }
  if (contribution.additionalRequiredPermissions !== undefined) {
    if (
      !Array.isArray(contribution.additionalRequiredPermissions) ||
      contribution.additionalRequiredPermissions.length === 0 ||
      !contribution.additionalRequiredPermissions.every(isValidPermissionKey)
    ) {
      issues.push(`${identity} must declare valid additional required permissions`)
    } else if (
      new Set([contribution.requiredPermission, ...contribution.additionalRequiredPermissions])
        .size !==
      contribution.additionalRequiredPermissions.length + 1
    ) {
      issues.push(`${identity} must not declare duplicate required permissions`)
    }
  }
}

function isValidPermissionKey(value: unknown): value is string {
  return typeof value === 'string' && isPlatformPermissionKey(value)
}

function validateMember(
  value: string,
  allowed: readonly string[],
  message: string,
  issues: string[],
) {
  if (!allowed.includes(value)) {
    issues.push(message)
  }
}

function validateExposedContributions(manifest: PlatformModuleManifest, issues: string[]) {
  const exposed = manifest.nuxt.exposed
  if (!exposed) {
    return
  }
  const pascalId = manifest.id
    .split('-')
    .map((segment) => `${segment[0]?.toUpperCase() ?? ''}${segment.slice(1)}`)
    .join('')
  const prefixes = {
    components: `Eve${pascalId}`,
    composables: `useEve${pascalId}`,
    configurationKeys: `eve${pascalId}`,
    hooks: `eve-${manifest.id}:`,
    virtualFiles: `#eve-${manifest.id}/`,
  } as const

  for (const category of Object.keys(prefixes) as (keyof typeof prefixes)[]) {
    for (const value of exposed[category] ?? []) {
      if (!value.startsWith(prefixes[category])) {
        issues.push(
          `module ${manifest.id} exposed ${category} value ${value} must begin with ${prefixes[category]}`,
        )
      }
    }
  }
}

function createOwnedValues(values: readonly string[], owner: string) {
  return new Map(values.map((value) => [normalizeIdentity(value), owner]))
}

function claimValue(
  values: Map<string, string>,
  value: string,
  owner: string,
  kind: string,
  issues: string[],
) {
  const key = normalizeIdentity(value)
  const existingOwner = values.get(key)
  if (existingOwner) {
    issues.push(`${kind} ${value} conflicts between ${existingOwner} and ${owner}`)
  } else {
    values.set(key, owner)
  }
}

function normalizeIdentity(value: string) {
  return value.normalize('NFKC').toLowerCase()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function canonicalizePath(path: string) {
  return path.replace(/:\w+/g, ':parameter').replace(/\/$/, '') || '/'
}

function isNormalizedPath(path: string) {
  return (
    path.startsWith('/') &&
    path.length > 1 &&
    !path.endsWith('/') &&
    !path.includes('//') &&
    !path.includes('?') &&
    !path.includes('#') &&
    !path.split('/').some((segment) => segment === '.' || segment === '..')
  )
}
