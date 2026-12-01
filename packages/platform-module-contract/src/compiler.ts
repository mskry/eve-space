import { CORE_DATA_PRODUCT_IDS } from '@eve-space/core-data-contract'
import {
  platformGraphQLStrategies,
  type PlatformGraphQLContribution,
  type PlatformGraphQLReadDeclaration,
} from './graphql.js'
import {
  platformInventoryContractVersion,
  type PlatformInventoryConsumerDeclaration,
  type PlatformInventoryProviderDeclaration,
} from './inventory.js'
import { validateInventoryDeclarations } from './inventory-validation.js'
import { validateGraphQLContributions } from './graphql-validation.js'
import type { PlatformActivityProviderContribution } from './activity.js'
import type {
  PlatformModuleManifest,
  PlatformReviewerContribution,
  PlatformRouteContribution,
} from './manifest.js'
import {
  platformPermissionSensitivities,
  type PlatformPermissionDeclaration,
  type PlatformPermissionProfileDeclaration,
} from './permissions.js'
import {
  platformIconTokens,
  platformReviewerPlacements,
  platformReviewerDirectoryActions,
  type PlatformNavigationContribution,
  type PlatformNuxtExposedContributions,
  type PlatformPageContribution,
} from './nuxt.js'
import {
  platformPersistenceOperationModes,
  isPlatformConfigurationAudit,
  canonicalizePlatformConfigurationAudit,
  type PlatformPersistenceContributionReferences,
  type PlatformPersistenceOperationContribution,
  type PlatformPersistenceOperationReference,
  type PlatformResourcePersistenceReferences,
} from './persistence.js'
import {
  platformResourceBatchModes,
  platformResourceFreshnessPolicies,
  platformSubjectKinds,
  type PlatformResourceBatchContribution,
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
  type PlatformModuleSectionContribution,
} from './server.js'
import {
  compareStable,
  PlatformModuleValidationError,
  validatePlatformModuleCandidates,
  type PlatformModuleValidationAuthorities,
} from './validation.js'

type ParsedManifestRecord = NonNullable<ReturnType<typeof readRecord>>

const parseInventoryBase = (record: ParsedManifestRecord, path: string, issues: string[]) => {
  const id = readString(record.id, `${path}.id`, issues)
  const contractVersion = readNumber(record.contractVersion, `${path}.contractVersion`, issues)
  const maximumSubjects = readNumber(record.maximumSubjects, `${path}.maximumSubjects`, issues)
  const maximumPageSize = readNumber(record.maximumPageSize, `${path}.maximumPageSize`, issues)
  if (contractVersion !== platformInventoryContractVersion)
    issues.push(`${path}: incompatible inventory contract version`)
  if (
    id === undefined ||
    contractVersion !== platformInventoryContractVersion ||
    maximumSubjects === undefined ||
    maximumPageSize === undefined
  )
    return undefined
  return {
    id,
    contractVersion: platformInventoryContractVersion,
    maximumSubjects,
    maximumPageSize,
  } as const
}

const parseInventoryProvider = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
): PlatformInventoryProviderDeclaration | undefined => {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'exportName',
      'contractVersion',
      'scope',
      'sectionId',
      'requiredPermission',
      'maximumSubjects',
      'maximumPageSize',
      'persistenceOperations',
    ],
    issues,
  )
  if (!record) return undefined
  const base = parseInventoryBase(record, path, issues)
  const scope = readDeclaredMember(record.scope, ['corporation'] as const, `${path}.scope`, issues)
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const sectionId = readString(record.sectionId, `${path}.sectionId`, issues)
  const requiredPermission = readString(
    record.requiredPermission,
    `${path}.requiredPermission`,
    issues,
  )
  const persistence = parsePersistenceReferences(record, path, issues)
  if (
    !base ||
    !scope ||
    exportName === undefined ||
    sectionId === undefined ||
    requiredPermission === undefined ||
    !persistence
  )
    return undefined
  return { ...base, scope, exportName, sectionId, requiredPermission, ...persistence }
}

const parseCorporationInventoryConsumer = (
  record: ParsedManifestRecord,
  path: string,
  issues: string[],
  base: NonNullable<ReturnType<typeof parseInventoryBase>>,
): PlatformInventoryConsumerDeclaration | undefined => {
  const provider = readRecord(
    record.provider,
    `${path}.provider`,
    ['moduleId', 'providerId', 'optional'],
    issues,
  )
  if (!provider) return undefined
  const moduleId = readString(provider.moduleId, `${path}.provider.moduleId`, issues)
  const providerId = readString(provider.providerId, `${path}.provider.providerId`, issues)
  const optional = readBoolean(provider.optional, `${path}.provider.optional`, issues)
  const requiredPermission = readString(
    record.requiredPermission,
    `${path}.requiredPermission`,
    issues,
  )
  const sourcePermission = readString(record.sourcePermission, `${path}.sourcePermission`, issues)
  if (
    moduleId === undefined ||
    providerId === undefined ||
    optional === undefined ||
    requiredPermission === undefined ||
    sourcePermission === undefined
  )
    return undefined
  return {
    ...base,
    scope: 'corporation',
    provider: { moduleId, providerId, optional },
    requiredPermission,
    sourcePermission,
  }
}

const parseInventoryConsumer = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
): PlatformInventoryConsumerDeclaration | undefined => {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'contractVersion',
      'scope',
      'provider',
      'maximumSubjects',
      'maximumPageSize',
      'requiredPermission',
      'sourcePermission',
    ],
    issues,
  )
  if (!record) return undefined
  const base = parseInventoryBase(record, path, issues)
  const scope = readDeclaredMember(
    record.scope,
    ['personal', 'corporation'] as const,
    `${path}.scope`,
    issues,
  )
  if (!base || !scope) return undefined
  if (scope === 'corporation') return parseCorporationInventoryConsumer(record, path, issues, base)
  if (record.requiredPermission !== undefined || record.sourcePermission !== undefined)
    issues.push(`${path}: personal inventory cannot declare corporation permissions`)
  const provider = readDeclaredMember(
    record.provider,
    ['core.character-assets'] as const,
    `${path}.provider`,
    issues,
  )
  return provider ? { ...base, scope, provider } : undefined
}

const parseInventoryDeclarations = (
  server: ParsedManifestRecord,
  path: string,
  issues: string[],
) => ({
  inventoryProviders:
    readOptionalArray(
      server.inventoryProviders,
      `${path} server.inventoryProviders`,
      issues,
      parseInventoryProvider,
    ) ?? [],
  inventoryConsumers:
    readOptionalArray(
      server.inventoryConsumers,
      `${path} server.inventoryConsumers`,
      issues,
      parseInventoryConsumer,
    ) ?? [],
})

const parseGraphQLList = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
) => {
  if (value === undefined) return undefined
  const record = readRecord(value, path, ['argument', 'defaultSize', 'maximum'], issues)
  if (!record) return undefined
  const argument = readOptionalString(record.argument, `${path}.argument`, issues)
  const defaultSize = readNumber(record.defaultSize, `${path}.defaultSize`, issues)
  const maximum = readNumber(record.maximum, `${path}.maximum`, issues)
  if (defaultSize === undefined || maximum === undefined) return undefined
  return { argument, defaultSize, maximum }
}

const parseGraphQLOrganization = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
) => {
  if (value === undefined) return undefined
  const record = readRecord(
    value,
    path,
    ['audience', 'requiredPermission', 'additionalRequiredPermissions'],
    issues,
  )
  if (!record) return undefined
  const audience = readDeclaredMember(
    record.audience,
    platformOrganizationAudiences,
    `${path}.audience`,
    issues,
  )
  const requiredPermission = readString(
    record.requiredPermission,
    `${path}.requiredPermission`,
    issues,
  )
  const additionalRequiredPermissions = readOptionalArray(
    record.additionalRequiredPermissions,
    `${path}.additionalRequiredPermissions`,
    issues,
    readString,
  )
  if (audience === undefined || requiredPermission === undefined) return undefined
  return { audience, requiredPermission, additionalRequiredPermissions }
}

const parseGraphQLRead = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
): PlatformGraphQLReadDeclaration | undefined => {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'field',
      'strategy',
      'subjectArgument',
      'inventoryConsumerId',
      'requiredScope',
      'organization',
      'sectionId',
      'cost',
      'sourceCost',
      'list',
      'persistenceOperations',
      'coreDataProducts',
    ],
    issues,
  )
  if (!record) return undefined
  const id = readString(record.id, `${path}.id`, issues)
  const field = readString(record.field, `${path}.field`, issues)
  const strategy = readDeclaredMember(
    record.strategy,
    platformGraphQLStrategies,
    `${path}.strategy`,
    issues,
  )
  const cost = readNumber(record.cost, `${path}.cost`, issues)
  const sourceCost = readNumber(record.sourceCost, `${path}.sourceCost`, issues)
  const persistence = parsePersistenceReferences(record, path, issues)
  const coreDataProducts = readMembers(
    record.coreDataProducts,
    CORE_DATA_PRODUCT_IDS,
    `${path}.coreDataProducts`,
    issues,
  )
  const subjectArgument = readOptionalString(
    record.subjectArgument,
    `${path}.subjectArgument`,
    issues,
  )
  const requiredScope = readOptionalString(record.requiredScope, `${path}.requiredScope`, issues)
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  const organization = parseGraphQLOrganization(record.organization, `${path}.organization`, issues)
  const list = parseGraphQLList(record.list, `${path}.list`, issues)
  if (
    id === undefined ||
    field === undefined ||
    strategy === undefined ||
    cost === undefined ||
    sourceCost === undefined ||
    !persistence ||
    !coreDataProducts
  )
    return undefined
  return {
    id,
    field,
    strategy,
    cost,
    sourceCost,
    coreDataProducts,
    ...persistence,
    subjectArgument,
    inventoryConsumerId: readOptionalString(
      record.inventoryConsumerId,
      `${path}.inventoryConsumerId`,
      issues,
    ),
    requiredScope,
    sectionId,
    organization,
    list,
  }
}

const parseGraphQLContribution = (
  value: PlatformModuleCandidate['declaration'],
  path: string,
  issues: string[],
): PlatformGraphQLContribution | undefined => {
  const record = readRecord(
    value,
    path,
    ['id', 'exportName', 'rootField', 'types', 'reads'],
    issues,
  )
  if (!record) return undefined
  const id = readString(record.id, `${path}.id`, issues)
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const rootField = readString(record.rootField, `${path}.rootField`, issues)
  const types = readStringArray(record.types, `${path}.types`, issues)
  const reads = readArray(record.reads, `${path}.reads`, issues, parseGraphQLRead)
  if (id === undefined || exportName === undefined || rootField === undefined || !types || !reads)
    return undefined
  return { id, exportName, rootField, types, reads }
}

const compiledPlatformModulesBrand: unique symbol = Symbol('compiled-platform-modules')

export interface PlatformModuleCandidate {
  readonly expectedModuleId: string
  readonly expectedPublisherPackage?: string
  readonly declaration: unknown
}

export interface PlatformModulePolicyContext {
  readonly manifests: readonly PlatformModuleManifest[]
}

export interface PlatformModulePolicy {
  readonly moduleId: string
  evaluate(
    manifest: PlatformModuleManifest,
    context: PlatformModulePolicyContext,
  ): readonly string[]
}

export interface PlatformModuleCompilationAuthorities extends PlatformModuleValidationAuthorities {
  readonly policies: readonly PlatformModulePolicy[]
}

export interface CompiledPlatformModules {
  readonly modules: readonly PlatformModuleManifest[]
  readonly [compiledPlatformModulesBrand]: true
}

interface ManifestFreezeFrame {
  readonly value: object
  readonly properties: readonly PropertyKey[]
  position: number
}

export class PlatformModuleCompilationError extends Error {
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    const sortedIssues = issues.toSorted(compareStable)
    const issueList = sortedIssues.map((issue) => `- ${issue}`).join('\n')
    super(`Invalid platform module declarations:\n${issueList}`)
    this.name = 'PlatformModuleCompilationError'
    this.issues = sortedIssues
  }
}

const freezeCompiledPlatformModules = (compiled: CompiledPlatformModules): void => {
  const frames: ManifestFreezeFrame[] = [
    { position: 0, properties: Reflect.ownKeys(compiled), value: compiled },
  ]
  while (frames.length > 0) {
    const frame = frames.at(-1)!
    if (frame.position === frame.properties.length) {
      Object.freeze(frame.value)
      frames.pop()
      continue
    }
    const property = frame.properties[frame.position++]!
    const value = frame.value
    const child = Reflect.get(value, property)
    if (typeof child === 'object' && child !== null && !Object.isFrozen(child)) {
      frames.push({ position: 0, properties: Reflect.ownKeys(child), value: child })
    }
  }
}

export function compilePlatformModules(
  candidates: readonly PlatformModuleCandidate[],
  authorities: PlatformModuleCompilationAuthorities,
): CompiledPlatformModules {
  const issues: string[] = []
  const parsedCandidates = candidates
    .toSorted((left, right) => compareStable(left.expectedModuleId, right.expectedModuleId))
    .flatMap((candidate) => {
      const manifest = parseManifest(candidate.declaration, candidate.expectedModuleId, issues)
      if (!manifest) {
        return []
      }
      if (manifest.id !== candidate.expectedModuleId) {
        issues.push(
          `installed module ${candidate.expectedModuleId} descriptor declares mismatched ID ${manifest.id}`,
        )
      }
      if (
        candidate.expectedPublisherPackage !== undefined &&
        manifest.release.publisherPackage !== candidate.expectedPublisherPackage
      ) {
        issues.push(
          `installed module ${candidate.expectedModuleId} descriptor declares mismatched publisher package ${manifest.release.publisherPackage}; expected ${candidate.expectedPublisherPackage}`,
        )
      }
      return [
        { expectedModuleId: candidate.expectedModuleId, manifest: normalizeManifest(manifest) },
      ]
    })
  let validatedCandidates = parsedCandidates
  try {
    validatedCandidates = [...validatePlatformModuleCandidates(parsedCandidates, authorities)]
  } catch (error) {
    if (!(error instanceof PlatformModuleValidationError)) {
      throw error
    }
    issues.push(...error.issues)
  }

  const validated = validatedCandidates.map(({ manifest }) => manifest)
  issues.push(
    ...validateInventoryDeclarations(validated),
    ...validateGraphQLContributions(validated, authorities.coreDataProductContracts),
  )
  const policyContext = { manifests: validated } satisfies PlatformModulePolicyContext
  const policies = authorities.policies.toSorted((left, right) =>
    compareStable(left.moduleId, right.moduleId),
  )
  for (const { expectedModuleId, manifest } of validatedCandidates) {
    for (const policy of policies)
      if (policy.moduleId === expectedModuleId)
        issues.push(...policy.evaluate(manifest, policyContext))
  }

  if (issues.length > 0) {
    throw new PlatformModuleCompilationError(issues)
  }

  const compiled = {
    modules: validated,
    [compiledPlatformModulesBrand]: true,
  } satisfies CompiledPlatformModules
  freezeCompiledPlatformModules(compiled)
  return compiled
}

export function readCompiledPlatformModules(
  compiled: CompiledPlatformModules,
): readonly PlatformModuleManifest[] {
  if (compiled[compiledPlatformModulesBrand] !== true) {
    throw new TypeError('Registry generation requires compiled platform modules')
  }
  return compiled.modules
}

const normalizeGraphQLRead = (
  read: PlatformGraphQLReadDeclaration,
): PlatformGraphQLReadDeclaration => ({
  ...read,
  coreDataProducts: read.coreDataProducts.toSorted(compareStable),
  persistenceOperations: read.persistenceOperations.toSorted((left, right) =>
    compareStable(left.operationId, right.operationId),
  ),
})

const normalizeGraphQLContribution = (
  contribution: PlatformGraphQLContribution,
): PlatformGraphQLContribution => ({
  ...contribution,
  types: contribution.types.toSorted(compareStable),
  reads: contribution.reads
    .map(normalizeGraphQLRead)
    .toSorted((left, right) => compareStable(left.field, right.field)),
})

const normalizeInventoryProvider = (
  provider: PlatformInventoryProviderDeclaration,
): PlatformInventoryProviderDeclaration => ({
  ...provider,
  persistenceOperations: provider.persistenceOperations.toSorted((left, right) =>
    compareStable(left.operationId, right.operationId),
  ),
})

function normalizeManifest(manifest: PlatformModuleManifest): PlatformModuleManifest {
  return {
    ...manifest,
    server: {
      ...manifest.server,
      inventoryProviders: (manifest.server.inventoryProviders ?? [])
        .map(normalizeInventoryProvider)
        .toSorted((left, right) => compareStable(left.id, right.id)),
      inventoryConsumers: (manifest.server.inventoryConsumers ?? []).toSorted((left, right) =>
        compareStable(left.id, right.id),
      ),
      graphql: (manifest.server.graphql ?? [])
        .map(normalizeGraphQLContribution)
        .toSorted((left, right) => compareStable(left.id, right.id)),
    },
    permissionProfiles: manifest.permissionProfiles
      ?.map((profile) => ({
        ...profile,
        audiences: profile.audiences.toSorted(compareStable),
        permissions: profile.permissions.toSorted(compareStable),
      }))
      .toSorted((left, right) => compareStable(left.id, right.id)),
    permissions: manifest.permissions
      ?.map((permission) => ({
        ...permission,
        audiences: permission.audiences.toSorted(compareStable),
      }))
      .toSorted((left, right) => compareStable(left.key, right.key)),
    reviewerContributions: manifest.reviewerContributions?.toSorted(
      (left, right) => left.order - right.order || compareStable(left.id, right.id),
    ),
  }
}

function parseManifest(
  value: unknown,
  expectedModuleId: string,
  issues: string[],
): PlatformModuleManifest | undefined {
  const path = `installed module ${expectedModuleId}`
  const record = readRecord(
    value,
    `${path} declaration`,
    [
      'id',
      'release',
      'icon',
      'defaultEnabled',
      'permissions',
      'permissionProfiles',
      'reviewerContributions',
      'sections',
      'server',
      'nuxt',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path} id`, issues)
  const icon = readDeclaredMember(record.icon, platformIconTokens, `${path} icon`, issues)
  const defaultEnabled = readBoolean(record.defaultEnabled, `${path} defaultEnabled`, issues)
  const release = parseRelease(record.release, `${path} release`, issues)
  const server = readRecord(
    record.server,
    `${path} server`,
    [
      'package',
      'routes',
      'migrations',
      'persistenceOperations',
      'resources',
      'esiOperations',
      'activityProviders',
      'graphql',
      'inventoryProviders',
      'inventoryConsumers',
    ],
    issues,
  )
  const nuxt = readRecord(
    record.nuxt,
    `${path} nuxt`,
    ['package', 'pages', 'navigation', 'exposed'],
    issues,
  )
  if (
    id === undefined ||
    release === undefined ||
    icon === undefined ||
    defaultEnabled === undefined ||
    !server ||
    !nuxt
  ) {
    return undefined
  }

  const permissions = readOptionalArray(
    record.permissions,
    `${path} permissions`,
    issues,
    parsePermission,
  )
  const permissionProfiles = readOptionalArray(
    record.permissionProfiles,
    `${path} permissionProfiles`,
    issues,
    parsePermissionProfile,
  )
  const reviewerContributions = readOptionalArray(
    record.reviewerContributions,
    `${path} reviewerContributions`,
    issues,
    parseReviewerContribution,
  )
  const sections = readOptionalArray(record.sections, `${path} sections`, issues, parseSection)
  const serverPackage = readString(server.package, `${path} server.package`, issues)
  const routes = readArray(server.routes, `${path} server.routes`, issues, parseRoute)
  const migrations = readArray(
    server.migrations,
    `${path} server.migrations`,
    issues,
    parseMigration,
  )
  const persistenceOperations = readArray(
    server.persistenceOperations,
    `${path} server.persistenceOperations`,
    issues,
    parsePersistenceOperation,
  )
  const resources = readArray(server.resources, `${path} server.resources`, issues, parseResource)
  const esiOperations = readArray(
    server.esiOperations,
    `${path} server.esiOperations`,
    issues,
    parseEsiOperation,
  )
  const activityProviders = readArray(
    server.activityProviders,
    `${path} server.activityProviders`,
    issues,
    parseActivityProvider,
  )
  const graphql = readOptionalArray(
    server.graphql,
    `${path} server.graphql`,
    issues,
    parseGraphQLContribution,
  )
  const nuxtPackage = readString(nuxt.package, `${path} nuxt.package`, issues)
  const pages = readArray(nuxt.pages, `${path} nuxt.pages`, issues, parsePage)
  const navigation = readArray(nuxt.navigation, `${path} nuxt.navigation`, issues, parseNavigation)
  const exposed = parseExposed(nuxt.exposed, `${path} nuxt.exposed`, issues)
  if (
    serverPackage === undefined ||
    routes === undefined ||
    migrations === undefined ||
    persistenceOperations === undefined ||
    resources === undefined ||
    esiOperations === undefined ||
    activityProviders === undefined ||
    nuxtPackage === undefined ||
    pages === undefined ||
    navigation === undefined
  ) {
    return undefined
  }

  return {
    defaultEnabled,
    icon,
    id,
    nuxt: { exposed, navigation, package: nuxtPackage, pages },
    permissionProfiles,
    permissions,
    release,
    reviewerContributions,
    sections,
    server: {
      activityProviders,
      graphql: graphql ?? [],
      ...parseInventoryDeclarations(server, path, issues),
      esiOperations,
      migrations,
      package: serverPackage,
      persistenceOperations,
      resources,
      routes,
    },
  }
}

function parseRelease(
  value: unknown,
  path: string,
  issues: string[],
): PlatformModuleManifest['release'] | undefined {
  const record = readRecord(
    value,
    path,
    ['publisherPackage', 'version', 'hostContractRange'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const publisherPackage = readString(record.publisherPackage, `${path}.publisherPackage`, issues)
  const version = readString(record.version, `${path}.version`, issues)
  const hostContractRange = readString(
    record.hostContractRange,
    `${path}.hostContractRange`,
    issues,
  )
  if (publisherPackage === undefined || version === undefined || hostContractRange === undefined) {
    return undefined
  }
  return { hostContractRange, publisherPackage, version }
}

function parsePermission(
  value: unknown,
  path: string,
  issues: string[],
): PlatformPermissionDeclaration | undefined {
  const record = readRecord(
    value,
    path,
    ['key', 'label', 'purpose', 'audiences', 'sensitivity', 'reviewAllowed'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const key = readString(record.key, `${path}.key`, issues)
  const label = readString(record.label, `${path}.label`, issues)
  const purpose = readString(record.purpose, `${path}.purpose`, issues)
  const audiences = readMembers(
    record.audiences,
    platformOrganizationAudiences,
    `${path}.audiences`,
    issues,
  )
  const sensitivity = readDeclaredMember(
    record.sensitivity,
    platformPermissionSensitivities,
    `${path}.sensitivity`,
    issues,
  )
  const reviewAllowed = readBoolean(record.reviewAllowed, `${path}.reviewAllowed`, issues)
  if (
    key === undefined ||
    label === undefined ||
    purpose === undefined ||
    audiences === undefined ||
    sensitivity === undefined ||
    reviewAllowed === undefined
  ) {
    return undefined
  }
  return { audiences, key, label, purpose, reviewAllowed, sensitivity }
}

function parsePermissionProfile(
  value: unknown,
  path: string,
  issues: string[],
): PlatformPermissionProfileDeclaration | undefined {
  const record = readRecord(
    value,
    path,
    ['id', 'label', 'description', 'audiences', 'permissions'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const label = readString(record.label, `${path}.label`, issues)
  const description = readString(record.description, `${path}.description`, issues)
  const audiences = readMembers(
    record.audiences,
    platformOrganizationAudiences,
    `${path}.audiences`,
    issues,
  )
  const permissions = readStringArray(record.permissions, `${path}.permissions`, issues)
  if (
    id === undefined ||
    label === undefined ||
    description === undefined ||
    audiences === undefined ||
    permissions === undefined
  ) {
    return undefined
  }
  return { audiences, description, id, label, permissions }
}

function parseReviewerContribution(
  value: unknown,
  path: string,
  issues: string[],
): PlatformReviewerContribution | undefined {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'routeId',
      'directoryPermission',
      'audience',
      'requiredPermission',
      'target',
      'panelExport',
      'label',
      'description',
      'icon',
      'order',
      'placement',
      'directoryAction',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const routeId = readString(record.routeId, `${path}.routeId`, issues)
  const directoryPermission = readOptionalString(
    record.directoryPermission,
    `${path}.directoryPermission`,
    issues,
  )
  const audience = readDeclaredMember(
    record.audience,
    platformOrganizationAudiences,
    `${path}.audience`,
    issues,
  )
  const requiredPermission = readString(
    record.requiredPermission,
    `${path}.requiredPermission`,
    issues,
  )
  const target = readDeclaredMember(
    record.target,
    platformReviewerTargetKinds,
    `${path}.target`,
    issues,
  )
  const panelExport = readString(record.panelExport, `${path}.panelExport`, issues)
  const label = readString(record.label, `${path}.label`, issues)
  const description = readString(record.description, `${path}.description`, issues)
  const icon = readDeclaredMember(record.icon, platformIconTokens, `${path}.icon`, issues)
  const order = readNumber(record.order, `${path}.order`, issues)
  const directoryAction = readOptionalMember(
    record.directoryAction,
    platformReviewerDirectoryActions,
    `${path}.directoryAction`,
    issues,
  )
  const placement = readOptionalMember(
    record.placement,
    platformReviewerPlacements,
    `${path}.placement`,
    issues,
  )
  if (
    id === undefined ||
    routeId === undefined ||
    audience === undefined ||
    requiredPermission === undefined ||
    target === undefined ||
    panelExport === undefined ||
    label === undefined ||
    description === undefined ||
    icon === undefined ||
    order === undefined
  ) {
    return undefined
  }
  return {
    audience,
    description,
    directoryPermission,
    icon,
    id,
    label,
    order,
    ...(placement && { placement }),
    ...(directoryAction && { directoryAction }),
    panelExport,
    requiredPermission,
    routeId,
    target,
  }
}

function parseSection(
  value: unknown,
  path: string,
  issues: string[],
): PlatformModuleSectionContribution | undefined {
  const record = readRecord(
    value,
    path,
    ['id', 'kind', 'defaultEnabled', 'disclosureRevision'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const kind = readDeclaredMember(record.kind, platformModuleSectionKinds, `${path}.kind`, issues)
  if (record.defaultEnabled !== false) {
    issues.push(`${path}.defaultEnabled must be false`)
  }
  if (id === undefined || kind === undefined || record.defaultEnabled !== false) {
    return undefined
  }
  if (kind === 'sensitive-evidence') {
    const disclosureRevision = readNumber(
      record.disclosureRevision,
      `${path}.disclosureRevision`,
      issues,
    )
    if (disclosureRevision === undefined) {
      return undefined
    }
    return { defaultEnabled: false, disclosureRevision, id, kind }
  }
  if (record.disclosureRevision !== undefined) {
    issues.push(`${path}.disclosureRevision is not allowed for ${kind}`)
  }
  return { defaultEnabled: false, id, kind }
}

function parseRoute(
  value: unknown,
  path: string,
  issues: string[],
): PlatformRouteContribution | undefined {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'namespace',
      'exportName',
      'authorization',
      'audience',
      'requiredPermission',
      'additionalRequiredPermissions',
      'coreDataProducts',
      'onDemandResourceId',
      'onDemandProfileResourceId',
      'persistenceOperations',
      'sectionId',
      'target',
      'exposure',
      'reviewerEvidenceResources',
      'organizationCommands',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const namespace = readString(record.namespace, `${path}.namespace`, issues)
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const authorization = readDeclaredMember(
    record.authorization,
    platformAuthorizationStrategies,
    `${path}.authorization`,
    issues,
  )
  if (
    authorization === 'public' ||
    authorization === 'public-mutation' ||
    authorization === 'deployment-administrator'
  ) {
    const forbidden = [
      'audience',
      'requiredPermission',
      'additionalRequiredPermissions',
      'sectionId',
      'target',
      'exposure',
      'reviewerEvidenceResources',
      'organizationCommands',
      'onDemandResourceId',
    ]
    for (const key of forbidden) {
      if (record[key] !== undefined)
        issues.push(`${path}.${key} is not allowed for a ${authorization} route`)
    }
    const persistence = parsePersistenceReferences(record, path, issues)
    const coreDataProducts = readOptionalMembers(
      record.coreDataProducts,
      CORE_DATA_PRODUCT_IDS,
      `${path} core-data products`,
      issues,
    )
    if (id === undefined || namespace === undefined || exportName === undefined || !persistence) {
      return undefined
    }
    return {
      authorization,
      coreDataProducts,
      exportName,
      id,
      namespace,
      onDemandProfileResourceId: readOptionalString(
        record.onDemandProfileResourceId,
        `${path}.onDemandProfileResourceId`,
        issues,
      ),
      persistenceOperations: persistence.persistenceOperations,
    }
  }
  const audience = readDeclaredMember(
    record.audience,
    platformOrganizationAudiences,
    `${path}.audience`,
    issues,
  )
  const requiredPermission =
    readString(record.requiredPermission, `${path}.requiredPermission`, issues) ?? ''
  const additionalRequiredPermissions = readOptionalStringArray(
    record.additionalRequiredPermissions,
    `${path}.additionalRequiredPermissions`,
    issues,
  )
  const coreDataProducts = readOptionalMembers(
    record.coreDataProducts,
    CORE_DATA_PRODUCT_IDS,
    `${path} core-data products`,
    issues,
  )
  const onDemandResourceId = readOptionalString(
    record.onDemandResourceId,
    `${path}.onDemandResourceId`,
    issues,
  )
  const persistence = parsePersistenceReferences(record, path, issues)
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  const target = readOptionalMember(record.target, platformRouteTargets, `${path}.target`, issues)
  const exposure = readOptionalMember(
    record.exposure,
    platformRouteExposures,
    `${path}.exposure`,
    issues,
  )
  const reviewerEvidenceResources = readOptionalArray(
    record.reviewerEvidenceResources,
    `${path}.reviewerEvidenceResources`,
    issues,
    (entryValue, entryPath, entryIssues) => {
      const entry = readRecord(entryValue, entryPath, ['resourceId', 'field'], entryIssues)
      if (!entry) return undefined
      const resourceId = readString(entry.resourceId, `${entryPath}.resourceId`, entryIssues)
      const field =
        entry.field === null ? null : readString(entry.field, `${entryPath}.field`, entryIssues)
      return resourceId === undefined || field === undefined ? undefined : { resourceId, field }
    },
  )
  const organizationCommands = readOptionalMembers(
    record.organizationCommands,
    platformOrganizationCommandIds,
    `${path}.organizationCommands`,
    issues,
  )
  if (
    id === undefined ||
    namespace === undefined ||
    exportName === undefined ||
    authorization === undefined ||
    audience === undefined ||
    persistence === undefined
  ) {
    return undefined
  }
  return {
    additionalRequiredPermissions,
    audience,
    authorization,
    coreDataProducts,
    onDemandResourceId,
    onDemandProfileResourceId: readOptionalString(
      record.onDemandProfileResourceId,
      `${path}.onDemandProfileResourceId`,
      issues,
    ),
    exportName,
    exposure,
    id,
    namespace,
    organizationCommands,
    persistenceOperations: persistence.persistenceOperations,
    requiredPermission,
    reviewerEvidenceResources,
    sectionId,
    target,
  }
}

function parseMigration(value: unknown, path: string, issues: string[]) {
  const record = readRecord(value, path, ['name'], issues)
  if (!record) {
    return
  }
  const name = readString(record.name, `${path}.name`, issues)
  return name === undefined ? undefined : { name }
}

function parsePersistenceOperation(
  value: unknown,
  path: string,
  issues: string[],
): PlatformPersistenceOperationContribution | undefined {
  const record = readRecord(
    value,
    path,
    ['id', 'method', 'revision', 'mode', 'exportName', 'migration', 'configurationAudit'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const method = readString(record.method, `${path}.method`, issues)
  const revision = readNumber(record.revision, `${path}.revision`, issues)
  const mode = readDeclaredMember(
    record.mode,
    platformPersistenceOperationModes,
    `${path}.mode`,
    issues,
  )
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const migration = readString(record.migration, `${path}.migration`, issues)
  if (
    id === undefined ||
    method === undefined ||
    revision === undefined ||
    mode === undefined ||
    exportName === undefined ||
    migration === undefined
  ) {
    return undefined
  }
  if (
    record.configurationAudit !== undefined &&
    !isPlatformConfigurationAudit(record.configurationAudit)
  ) {
    issues.push(`${path}.configurationAudit must declare a bounded configuration audit target`)
    return undefined
  }
  return {
    exportName,
    id,
    method,
    migration,
    mode,
    revision,
    ...(record.configurationAudit !== undefined && {
      configurationAudit: canonicalizePlatformConfigurationAudit(record.configurationAudit),
    }),
  }
}

function parseResource(
  value: unknown,
  path: string,
  issues: string[],
): PlatformResourceContribution | undefined {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'operationId',
      'materializationIntervalSeconds',
      'exportName',
      'subjectKind',
      'eligibility',
      'coreDataProducts',
      'dependentOperationIds',
      'persistence',
      'batch',
      'sectionId',
      'scheduled',
      'freshness',
      'profileKeyed',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const operationId = readString(record.operationId, `${path}.operationId`, issues)
  const materializationIntervalSeconds = readNumber(
    record.materializationIntervalSeconds,
    `${path}.materializationIntervalSeconds`,
    issues,
  )
  const freshness = readOptionalMember(
    record.freshness,
    platformResourceFreshnessPolicies,
    `${path}.freshness`,
    issues,
  )
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const subjectKind = readDeclaredMember(
    record.subjectKind,
    platformSubjectKinds,
    `${path}.subjectKind`,
    issues,
  )
  const eligibility = readRecord(record.eligibility, `${path}.eligibility`, ['kind'], issues)
  const eligibilityKind = eligibility
    ? readString(eligibility.kind, `${path}.eligibility.kind`, issues)
    : undefined
  const coreDataProducts = readOptionalMembers(
    record.coreDataProducts,
    CORE_DATA_PRODUCT_IDS,
    `${path} core-data products`,
    issues,
  )
  const dependentOperationIds = readOptionalStringArray(
    record.dependentOperationIds,
    `${path}.dependentOperationIds`,
    issues,
  )
  const persistence = parseResourcePersistence(record.persistence, `${path}.persistence`, issues)
  const batch = parseOptionalBatch(record.batch, `${path}.batch`, issues)
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  const scheduled =
    record.scheduled === undefined
      ? undefined
      : readBoolean(record.scheduled, `${path}.scheduled`, issues)
  const profileKeyed =
    record.profileKeyed === undefined
      ? undefined
      : readBoolean(record.profileKeyed, `${path}.profileKeyed`, issues)
  if (
    id === undefined ||
    operationId === undefined ||
    materializationIntervalSeconds === undefined ||
    exportName === undefined ||
    subjectKind === undefined ||
    eligibilityKind === undefined ||
    persistence === undefined
  ) {
    return undefined
  }
  const base = {
    coreDataProducts,
    dependentOperationIds,
    exportName,
    ...(freshness && { freshness }),
    id,
    materializationIntervalSeconds,
    operationId,
    persistence,
    profileKeyed,
    scheduled,
  }
  return {
    ...base,
    batch,
    eligibility: { kind: eligibilityKind },
    sectionId,
    subjectKind,
  } as PlatformResourceContribution
}

function parseResourcePersistence(
  value: unknown,
  path: string,
  issues: string[],
): PlatformResourcePersistenceReferences | undefined {
  const record = readRecord(value, path, ['projection', 'materialization'], issues)
  if (!record) {
    return undefined
  }
  const projection = readArray(
    record.projection,
    `${path}.projection`,
    issues,
    parsePersistenceReference,
  )
  const materialization = readArray(
    record.materialization,
    `${path}.materialization`,
    issues,
    parsePersistenceReference,
  )
  return projection && materialization ? { materialization, projection } : undefined
}

function parseOptionalBatch(
  value: unknown,
  path: string,
  issues: string[],
): PlatformResourceBatchContribution | undefined {
  if (value === undefined) {
    return undefined
  }
  const record = readRecord(value, path, ['mode', 'operationId'], issues)
  if (!record) {
    return undefined
  }
  const mode = readDeclaredMember(record.mode, platformResourceBatchModes, `${path}.mode`, issues)
  const operationId = readString(record.operationId, `${path}.operationId`, issues)
  return mode === undefined || operationId === undefined ? undefined : { mode, operationId }
}

function parseEsiOperation(value: unknown, path: string, issues: string[]) {
  const record = readRecord(value, path, ['id', 'exportName'], issues)
  if (!record) {
    return
  }
  const id = readString(record.id, `${path}.id`, issues)
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  return id === undefined || exportName === undefined ? undefined : { exportName, id }
}

function parseActivityProvider(
  value: unknown,
  path: string,
  issues: string[],
): PlatformActivityProviderContribution | undefined {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'exportName',
      'audience',
      'requiredPermission',
      'additionalRequiredPermissions',
      'sectionId',
      'coreDataProducts',
      'persistenceOperations',
      'freshness',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const exportName = readString(record.exportName, `${path}.exportName`, issues)
  const audience = readDeclaredMember(
    record.audience,
    platformOrganizationAudiences,
    `${path}.audience`,
    issues,
  )
  const requiredPermission =
    readString(record.requiredPermission, `${path}.requiredPermission`, issues) ?? ''
  const additionalRequiredPermissions = readOptionalStringArray(
    record.additionalRequiredPermissions,
    `${path}.additionalRequiredPermissions`,
    issues,
  )
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  const coreDataProducts = readOptionalMembers(
    record.coreDataProducts,
    CORE_DATA_PRODUCT_IDS,
    `${path} core-data products`,
    issues,
  )
  const persistence = parsePersistenceReferences(record, path, issues)
  const freshness = readRecord(record.freshness, `${path}.freshness`, ['staleAfterSeconds'], issues)
  const staleAfterSeconds = freshness
    ? readNumber(freshness.staleAfterSeconds, `${path}.freshness.staleAfterSeconds`, issues)
    : undefined
  if (
    id === undefined ||
    exportName === undefined ||
    audience === undefined ||
    persistence === undefined ||
    staleAfterSeconds === undefined
  ) {
    return undefined
  }
  return {
    additionalRequiredPermissions,
    audience,
    coreDataProducts,
    exportName,
    freshness: { staleAfterSeconds },
    id,
    persistenceOperations: persistence.persistenceOperations,
    requiredPermission,
    sectionId,
  }
}

function parsePage(
  value: unknown,
  path: string,
  issues: string[],
): PlatformPageContribution | undefined {
  const record = readRecord(
    value,
    path,
    ['id', 'name', 'path', 'file', 'extensionPoint', 'audience', 'sectionId'],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const name = readString(record.name, `${path}.name`, issues)
  const pagePath = readString(record.path, `${path}.path`, issues)
  const file = readString(record.file, `${path}.file`, issues)
  const extensionPoint = readDeclaredMember(
    record.extensionPoint,
    ['root', 'character-shell'] as const,
    `${path}.extensionPoint`,
    issues,
  )
  const audience = readDeclaredMember(
    record.audience,
    ['public', 'authenticated', 'admin', 'owned-character'] as const,
    `${path}.audience`,
    issues,
  )
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  if (
    id === undefined ||
    name === undefined ||
    pagePath === undefined ||
    file === undefined ||
    extensionPoint === undefined ||
    audience === undefined
  ) {
    return undefined
  }
  return { audience, extensionPoint, file, id, name, path: pagePath, sectionId }
}

function parseNavigation(
  value: unknown,
  path: string,
  issues: string[],
): PlatformNavigationContribution | undefined {
  const record = readRecord(
    value,
    path,
    [
      'id',
      'label',
      'description',
      'to',
      'icon',
      'audience',
      'placement',
      'order',
      'pageName',
      'sectionId',
    ],
    issues,
  )
  if (!record) {
    return undefined
  }
  const id = readString(record.id, `${path}.id`, issues)
  const label = readString(record.label, `${path}.label`, issues)
  const description = readString(record.description, `${path}.description`, issues)
  const to = readString(record.to, `${path}.to`, issues)
  const icon = readOptionalMember(record.icon, platformIconTokens, `${path}.icon`, issues)
  const audience = readDeclaredMember(
    record.audience,
    ['public', 'authenticated', 'admin', 'owned-character'] as const,
    `${path}.audience`,
    issues,
  )
  const placement = readDeclaredMember(
    record.placement,
    ['dashboard', 'character'] as const,
    `${path}.placement`,
    issues,
  )
  const order = readNumber(record.order, `${path}.order`, issues)
  const pageName = readString(record.pageName, `${path}.pageName`, issues)
  const sectionId = readOptionalString(record.sectionId, `${path}.sectionId`, issues)
  if (
    id === undefined ||
    label === undefined ||
    description === undefined ||
    to === undefined ||
    audience === undefined ||
    placement === undefined ||
    order === undefined ||
    pageName === undefined
  ) {
    return undefined
  }
  return { audience, description, icon, id, label, order, pageName, placement, sectionId, to }
}

function parseExposed(
  value: unknown,
  path: string,
  issues: string[],
): PlatformNuxtExposedContributions | undefined {
  if (value === undefined) {
    return undefined
  }
  const record = readRecord(
    value,
    path,
    ['components', 'composables', 'hooks', 'configurationKeys', 'virtualFiles'],
    issues,
  )
  if (!record) {
    return undefined
  }
  return {
    components: readOptionalStringArray(record.components, `${path}.components`, issues),
    composables: readOptionalStringArray(record.composables, `${path}.composables`, issues),
    configurationKeys: readOptionalStringArray(
      record.configurationKeys,
      `${path}.configurationKeys`,
      issues,
    ),
    hooks: readOptionalStringArray(record.hooks, `${path}.hooks`, issues),
    virtualFiles: readOptionalStringArray(record.virtualFiles, `${path}.virtualFiles`, issues),
  }
}

function parsePersistenceReferences(
  record: Record<string, unknown>,
  path: string,
  issues: string[],
): PlatformPersistenceContributionReferences | undefined {
  const persistenceOperations = readArray(
    record.persistenceOperations,
    `${path}.persistenceOperations`,
    issues,
    parsePersistenceReference,
  )
  return { persistenceOperations: persistenceOperations ?? [] }
}

function parsePersistenceReference(
  value: unknown,
  path: string,
  issues: string[],
): PlatformPersistenceOperationReference | undefined {
  const record = readRecord(value, path, ['operationId'], issues)
  if (!record) {
    return undefined
  }
  const operationId = readString(record.operationId, `${path}.operationId`, issues)
  return operationId === undefined ? undefined : { operationId }
}

function readRecord(
  value: unknown,
  path: string,
  allowedKeys: readonly string[],
  issues: string[],
): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`)
    return undefined
  }
  const allowed = new Set(allowedKeys)
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issues.push(`${path}.${key} is not allowed`)
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, path: string, issues: string[]) {
  if (typeof value === 'string') {
    return value
  }
  issues.push(`${path} must be a string`)
}

function readOptionalString(value: unknown, path: string, issues: string[]) {
  return value === undefined ? undefined : readString(value, path, issues)
}

function readBoolean(value: unknown, path: string, issues: string[]) {
  if (typeof value === 'boolean') {
    return value
  }
  issues.push(`${path} must be a boolean`)
}

function readNumber(value: unknown, path: string, issues: string[]) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  issues.push(`${path} must be a finite number`)
}

function readArray<Value>(
  value: unknown,
  path: string,
  issues: string[],
  parse: (value: unknown, path: string, issues: string[]) => Value | undefined,
): readonly Value[] | undefined {
  if (!Array.isArray(value)) {
    issues.push(`${path} must be an array`)
    return undefined
  }
  const parsed: Value[] = []
  for (const [index, item] of value.entries()) {
    const result = parse(item, `${path}[${index}]`, issues)
    if (result !== undefined) {
      parsed.push(result)
    }
  }
  return parsed.length === value.length ? parsed : undefined
}

function readOptionalArray<Value>(
  value: unknown,
  path: string,
  issues: string[],
  parse: (value: unknown, path: string, issues: string[]) => Value | undefined,
) {
  return value === undefined ? undefined : readArray(value, path, issues, parse)
}

function readOptionalStringArray(value: unknown, path: string, issues: string[]) {
  return value === undefined
    ? undefined
    : readArray(value, path, issues, (item, itemPath, itemIssues) =>
        readString(item, itemPath, itemIssues),
      )
}

function readStringArray(value: unknown, path: string, issues: string[]) {
  return readArray(value, path, issues, (item, itemPath, itemIssues) =>
    readString(item, itemPath, itemIssues),
  )
}

function readDeclaredMember<const Member extends string>(
  value: unknown,
  _allowed: readonly Member[],
  path: string,
  issues: string[],
): Member | undefined {
  if (typeof value === 'string') {
    return value as Member
  }
  issues.push(`${path} must be a string`)
  return '' as Member
}

function readOptionalMember<const Member extends string>(
  value: unknown,
  allowed: readonly Member[],
  path: string,
  issues: string[],
) {
  return value === undefined ? undefined : readDeclaredMember(value, allowed, path, issues)
}

function readOptionalMembers<const Member extends string>(
  value: unknown,
  allowed: readonly Member[],
  path: string,
  issues: string[],
): readonly Member[] | undefined {
  return value === undefined
    ? undefined
    : readArray(value, path, issues, (item, itemPath, itemIssues) =>
        readDeclaredMember(item, allowed, itemPath, itemIssues),
      )
}

function readMembers<const Member extends string>(
  value: unknown,
  allowed: readonly Member[],
  path: string,
  issues: string[],
) {
  return readArray(value, path, issues, (item, itemPath, itemIssues) =>
    readDeclaredMember(item, allowed, itemPath, itemIssues),
  )
}
