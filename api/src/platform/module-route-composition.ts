import {
  resolvePlatformModuleRoutePath,
  type PlatformAdministratorRouteEnv,
  type PlatformAuthenticatedSessionRouteEnv,
  type PlatformOrganizationCommandId,
  type PlatformOwnedCharacterRouteEnv,
  type PlatformOnDemandProfileRequester,
  type PlatformOnDemandStructureRequester,
  type PlatformPublicMutationRouteEnv,
  type PlatformPublicRouteEnv,
  type PlatformReviewerSearchRouteEnv,
  type PlatformReviewerTargetRouteEnv,
  type PlatformRouteSecurityClassification,
} from '@eve-space/platform-module-contract/server'
import type { CoreDataProductId } from '@eve-space/core-data-contract'
import type {
  PlatformInstalledOrganizationContributionAuthorization,
  PlatformInstalledReviewerContributionDescriptor,
} from '@eve-space/platform-module-contract/installed'
import { PlatformModuleHttpError } from '@eve-space/platform-module-server'
import { Hono, type Context, type MiddlewareHandler, type Schema } from 'hono'
import { compress } from 'hono/compress'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import {
  organizationSensitiveAccessSections,
  type OrganizationSensitiveAccessReason,
} from '../db/schema.js'
import { privateNoStore } from '../http/private-response.js'
import { createModuleReadGuard } from './read-admission.js'
import { withModuleConfigurationAuthority } from './module-configuration-context.js'
import { zValidator } from '../http/validation.js'
import { recordDiagnostic } from '../logging.js'
import { findSession } from '../auth/session-store.js'
import { readAuthCookie } from '../http/auth-cookie.js'
import { loadSession, requireSession, sessionCookie } from '../middleware/auth-session.js'
import {
  exposeAuthenticatedSessionModuleContext,
  exposeOwnedCharacterModuleContext,
  exposeReviewerSearchModuleContext,
  exposeReviewerTargetModuleContext,
  requireModuleOrganizationAuthorization,
  requireModuleReviewerAuthorization,
  type ModuleOrganizationAuthorizationEnv,
} from '../middleware/module-authorization.js'
import { requireInstalledModuleEnabled } from '../middleware/module-enablement.js'
import { loadOrganizationSession } from '../middleware/organization-session.js'
import { loadOrganizationSessionContext } from '../organization/session-context.js'
import { hasLocalMarketManagementAccess } from '../organization/local-market-management.js'
import { characterIdParams, loadOwnedCharacter } from '../middleware/owned-character.js'
import {
  loadOrganizationReviewerTarget,
  reviewerAccountParams,
  reviewerCharacterParams,
  type OrganizationReviewerTargetEnv,
} from '../middleware/reviewer-target.js'
import { recordModuleSensitiveAccessDecision } from './module-sensitive-access-audit.js'
import { requireInstalledReviewerContribution } from './reviewer-contributions.js'
import { isReviewerProfileReleaseCurrent } from './reviewer-profile-release.js'
import { loadAdminSession, requireAdminSession } from '../admin/session-middleware.js'
import { requireTrustedMutationOrigin } from '../http/trusted-origin.js'

const sensitiveAccessSections: ReadonlySet<string> = new Set(organizationSensitiveAccessSections)

const composePublicModuleRoute = <RouteSchema extends Schema, RouteBasePath extends string>(
  moduleId: string,
  route: Hono<PlatformPublicRouteEnv, RouteSchema, RouteBasePath>,
) =>
  new Hono()
    .use('*', requireInstalledModuleEnabled(moduleId))
    .use('*', compress({ encoding: 'gzip' }))
    .route('/', route)

const composeAdministratorModuleRoute = <RouteSchema extends Schema, RouteBasePath extends string>(
  moduleId: string,
  route: Hono<PlatformAdministratorRouteEnv, RouteSchema, RouteBasePath>,
) =>
  new Hono()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId))
    .use('*', requireTrustedMutationOrigin)
    .use('*', loadAdminSession)
    .use('*', requireAdminSession)
    .route('/', route)

const composePublicMutationModuleRoute = <RouteSchema extends Schema, RouteBasePath extends string>(
  moduleId: string,
  route: Hono<PlatformPublicMutationRouteEnv, RouteSchema, RouteBasePath>,
  onDemandProfile?: PlatformOnDemandProfileRequester,
) =>
  new Hono<PlatformPublicMutationRouteEnv>()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId))
    .use('*', requireTrustedMutationOrigin)
    .use('*', async (context, next) => {
      context.set('onDemandProfile', onDemandProfile)
      return next()
    })
    .route('/', route)

function composeAuthenticatedSessionModuleRoute<
  RouteSchema extends Schema,
  RouteBasePath extends string,
>(
  moduleId: string,
  organization: PlatformInstalledOrganizationContributionAuthorization &
    PlatformRouteSecurityClassification,
  route: Hono<PlatformAuthenticatedSessionRouteEnv, RouteSchema, RouteBasePath>,
) {
  if (isManagedOrganizationTarget(organization.target)) {
    throw new Error('Reviewer target route requires the target-aware composer')
  }
  return new Hono()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId, organization.sectionId))
    .use('*', loadSession)
    .use('*', requireSession)
    .use('*', loadOrganizationSession)
    .use(
      '*',
      isManagedOrganizationTarget(organization.target)
        ? requireModuleReviewerAuthorization(organization)
        : requireModuleOrganizationAuthorization(organization),
    )
    .use('*', exposeAuthenticatedSessionModuleContext(moduleId, organization.sectionId))
    .use(
      '*',
      createMiddleware<ModuleOrganizationAuthorizationEnv>(async (context, next) => {
        if (organization.audience !== 'member') return next()
        const binding = {
          policy: {
            moduleId,
            contributionId: 'configuration',
            readId: 'configuration',
            sectionId: organization.sectionId,
            strategy: 'organization-member' as const,
            organization,
          },
          userId: context.var.session!.userId,
          organization: context.var.moduleOrganizationAuthorization!,
          owned: null,
        }
        const guard = createModuleReadGuard(binding, async () => {
          const cookie = readAuthCookie(context, sessionCookie)
          return cookie ? findSession(cookie) : null
        })
        await withModuleConfigurationAuthority(
          {
            moduleId,
            actorUserId: context.var.session!.userId,
            organizationVersion: binding.organization.organizationVersion,
            developmentOverride:
              moduleId === 'market' &&
              organization.requiredPermission === 'market.manage' &&
              hasLocalMarketManagementAccess(context.var.session!.userId, context.var.organization),
            assertCurrent: (transaction) => guard.assertCurrent(undefined, transaction),
          },
          next,
        )
      }),
    )
    .route('/', route)
}

function composeReviewerSearchModuleRoute<RouteSchema extends Schema, RouteBasePath extends string>(
  moduleId: string,
  organization: PlatformInstalledOrganizationContributionAuthorization &
    PlatformRouteSecurityClassification,
  route: Hono<PlatformReviewerSearchRouteEnv, RouteSchema, RouteBasePath>,
) {
  if (organization.target !== 'managed-organization-account-search') {
    throw new Error('Reviewer search route requires the account-search target')
  }
  return new Hono()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId, organization.sectionId))
    .use('*', loadSession)
    .use('*', requireSession)
    .use('*', loadOrganizationSession)
    .use('*', requireModuleReviewerAuthorization(organization))
    .use('*', exposeReviewerSearchModuleContext(moduleId))
    .route('/', route)
}

type ReviewerRouteCommandIds<Organization> = Organization extends {
  readonly organizationCommands: infer CommandIds extends readonly PlatformOrganizationCommandId[]
}
  ? CommandIds
  : readonly []

interface ReviewerEvidenceBinding {
  readonly routeId: string
  readonly resources: readonly { readonly resourceId: string; readonly field: string | null }[]
  readonly operationId: string
}

interface ReviewerContributionRouteBinding
  extends
    PlatformInstalledOrganizationContributionAuthorization,
    PlatformRouteSecurityClassification {
  readonly routeId: string
  readonly namespace: string
  readonly target: 'managed-organization-account' | 'managed-organization-character'
  readonly reviewerEvidence?: ReviewerEvidenceBinding
  readonly reviewerResourceIds?: readonly string[]
}

export function composePlatformReviewerContributionRoute<
  const Organization extends ReviewerContributionRouteBinding,
  Evidence extends object,
  RouteSchema extends Schema,
  RouteBasePath extends string,
>(
  descriptor: PlatformInstalledReviewerContributionDescriptor,
  organization: Organization,
  route: Hono<
    PlatformReviewerTargetRouteEnv<ReviewerRouteCommandIds<Organization>, Evidence>,
    RouteSchema,
    RouteBasePath
  >,
  catalog?: readonly PlatformInstalledReviewerContributionDescriptor[],
) {
  const installed = requireInstalledReviewerContribution(descriptor, catalog)
  assertReviewerContributionRouteBinding(installed, organization)
  return composeReviewerTargetModuleRoute(installed.moduleId, organization, route, installed)
}

function composeReviewerTargetModuleRoute<
  const Organization extends PlatformInstalledOrganizationContributionAuthorization &
    PlatformRouteSecurityClassification & {
      readonly reviewerEvidence?: ReviewerEvidenceBinding
      readonly reviewerResourceIds?: readonly string[]
      readonly coreDataProducts?: readonly CoreDataProductId[]
    },
  Evidence extends object,
  RouteSchema extends Schema,
  RouteBasePath extends string,
>(
  moduleId: string,
  organization: Organization,
  route: Hono<
    PlatformReviewerTargetRouteEnv<ReviewerRouteCommandIds<Organization>, Evidence>,
    RouteSchema,
    RouteBasePath
  >,
  contribution?: PlatformInstalledReviewerContributionDescriptor,
) {
  const reviewerTargetKind = resolveReviewerTargetKind(organization.target)
  if (!reviewerTargetKind) {
    throw new Error('Reviewer target route requires an account target')
  }
  const sensitiveAccessAudit = organization.reviewerEvidence
    ? createReviewerEvidenceAccessAudit(moduleId, organization.sectionId)
    : undefined
  const composed = new Hono()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId, organization.sectionId))
    .use('*', loadSession)
    .use('*', requireSession)
    .use('*', loadOrganizationSession)
    .use('*', sensitiveAccessAudit?.denials ?? passThrough)
    .use('*', requireModuleReviewerAuthorization(organization))
    .use('*', reviewerTargetParamsValidator(reviewerTargetKind))
    .use('*', loadOrganizationReviewerTarget(reviewerTargetKind))
    .use('*', sensitiveAccessAudit?.allowed ?? passThrough)
    .use(
      '*',
      organization.coreDataProducts?.includes('public-character-profile')
        ? createReviewerProfileReleaseGate(organization)
        : passThrough,
    )
    .use(
      '*',
      exposeReviewerTargetModuleContext(
        organization.publisherPackage,
        moduleId,
        organization.sectionId,
        (organization.organizationCommands ?? []) as ReviewerRouteCommandIds<Organization>,
        organization.reviewerEvidence,
        contribution
          ? {
              contributionId: contribution.contributionId,
              resourceIds:
                organization.reviewerResourceIds ??
                (organization.reviewerEvidence
                  ? organization.reviewerEvidence.resources.map(({ resourceId }) => resourceId)
                  : []),
            }
          : undefined,
      ),
    )
    .route('/', route)
  if (!contribution) {
    return composed
  }
  return composed.onError((error, context) =>
    reviewerContributionFailureResponse(error, contribution, context),
  )
}

const createReviewerProfileReleaseGate = (
  declaration: PlatformInstalledOrganizationContributionAuthorization &
    PlatformRouteSecurityClassification,
) =>
  createMiddleware<OrganizationReviewerTargetEnv>(async (context, next) => {
    const initial = context.var.organizationReviewerTarget
    const actor = context.var.session
    await next()
    if (context.res.status !== 200) return
    const bearer = readAuthCookie(context, sessionCookie)
    const currentSession = bearer ? await findSession(bearer) : null
    if (!initial || !actor || currentSession?.userId !== actor.userId) {
      context.res = context.json(
        { code: 'REVIEW_TARGET_NOT_FOUND', message: 'Review target not found.' },
        404,
      )
      return
    }
    const organization = await loadOrganizationSessionContext(actor.userId)
    const admitted = await isReviewerProfileReleaseCurrent({
      actorUserId: actor.userId,
      organization,
      initial,
      declaration,
      sectionId: declaration.sectionId,
    })
    if (!admitted) {
      context.res = context.json(
        { code: 'REVIEW_TARGET_NOT_FOUND', message: 'Review target not found.' },
        404,
      )
    }
  })

function assertReviewerContributionRouteBinding(
  contribution: PlatformInstalledReviewerContributionDescriptor,
  route: ReviewerContributionRouteBinding,
) {
  if (
    route.publisherPackage !== contribution.publisherPackage ||
    route.moduleId !== contribution.moduleId ||
    route.routeId !== contribution.routeId ||
    resolvePlatformModuleRoutePath(route.namespace) !== contribution.routePath ||
    route.sectionId !== contribution.sectionId ||
    route.audience !== contribution.audience ||
    route.requiredPermission !== contribution.requiredPermission ||
    route.target !== contribution.target ||
    (route.additionalRequiredPermissions?.length ?? 0) > 0
  ) {
    throw new Error('Reviewer contribution route binding does not match its installed descriptor')
  }
}

function reviewerContributionFailureResponse(
  error: Error,
  contribution: PlatformInstalledReviewerContributionDescriptor,
  context: Context,
) {
  if (error instanceof PlatformModuleHttpError) {
    return context.json(error.body, error.status)
  }
  if (error instanceof HTTPException) {
    const message = error.message || (error.status === 403 ? 'Forbidden' : 'Request failed.')
    return context.json({ message }, error.status)
  }
  recordDiagnostic('platform.module.error', {
    context: {
      moduleEvent: `reviewer.${contribution.contributionId}.failed`,
      moduleId: contribution.moduleId,
    },
    error,
  })
  return context.json(
    {
      code: 'REVIEWER_CONTRIBUTION_UNAVAILABLE',
      message: 'This reviewer contribution is temporarily unavailable.',
    },
    503,
  )
}

function composeOwnedCharacterModuleRoute<RouteSchema extends Schema, RouteBasePath extends string>(
  moduleId: string,
  organization: PlatformInstalledOrganizationContributionAuthorization &
    PlatformRouteSecurityClassification,
  route: Hono<PlatformOwnedCharacterRouteEnv, RouteSchema, RouteBasePath>,
  onDemand?: PlatformOnDemandStructureRequester,
) {
  return new Hono()
    .use('*', privateNoStore)
    .use('*', requireInstalledModuleEnabled(moduleId, organization.sectionId))
    .use('*', loadSession)
    .use('*', requireSession)
    .use('*', loadOrganizationSession)
    .use('*', requireModuleOrganizationAuthorization(organization))
    .use('*', zValidator('param', characterIdParams))
    .use('*', loadOwnedCharacter)
    .use('*', exposeOwnedCharacterModuleContext(moduleId, organization.sectionId, onDemand))
    .route('/', route)
}

export const platformModuleRouteComposers = {
  public: composePublicModuleRoute,
  'public-mutation': composePublicMutationModuleRoute,
  'deployment-administrator': composeAdministratorModuleRoute,
  'authenticated-session': composeAuthenticatedSessionModuleRoute,
  'managed-organization-account': composeReviewerTargetModuleRoute,
  'managed-organization-account-search': composeReviewerSearchModuleRoute,
  'managed-organization-character': composeReviewerTargetModuleRoute,
  'owned-character': composeOwnedCharacterModuleRoute,
} as const

function isManagedOrganizationTarget(target: PlatformRouteSecurityClassification['target']) {
  return target !== undefined && target !== 'caller'
}

function resolveReviewerTargetKind(
  target: PlatformRouteSecurityClassification['target'],
): 'account' | 'character' | null {
  if (target === 'managed-organization-account') {
    return 'account'
  }
  if (target === 'managed-organization-character') {
    return 'character'
  }
  return null
}

function reviewerTargetParamsValidator(targetKind: 'account' | 'character'): MiddlewareHandler {
  if (targetKind === 'account') {
    return zValidator('param', reviewerAccountParams)
  }
  return zValidator('param', reviewerCharacterParams)
}

const passThrough = createMiddleware(async (_context, next) => next())

function createReviewerEvidenceAccessAudit(moduleId: string, sectionId: string | undefined) {
  if (!isSensitiveAccessSection(sectionId)) {
    throw new Error('Reviewer evidence route requires an auditable sensitive section')
  }
  return {
    allowed: createMiddleware(async (context, next) => {
      const target = context.var.organizationReviewerTarget
      if (!target) {
        throw new Error('Sensitive access target is unavailable')
      }
      await recordReviewerEvidenceAccess(context, {
        moduleId,
        sectionId,
        decision: 'allowed',
        reason: 'authorized',
        targetUserId: target.account.userId,
        targetCharacterId:
          target.selection.kind === 'character' ? target.selection.characterId : null,
      })
      await next()
    }),
    denials: createMiddleware(async (context, next) => {
      await next()
      const target = context.var.organizationReviewerTarget
      if (target) {
        return
      }
      const authorizationDenial = context.var.moduleOrganizationAuthorizationDenialReason
      await recordReviewerEvidenceAccess(context, {
        moduleId,
        sectionId,
        decision: 'denied',
        reason: authorizationDenial
          ? sensitiveAccessDenialReason(authorizationDenial)
          : 'target-not-authorized',
        targetUserId: null,
        targetCharacterId: null,
      })
    }),
  }
}

async function recordReviewerEvidenceAccess(
  context: Context<{
    Variables: ModuleOrganizationAuthorizationEnv['Variables'] &
      OrganizationReviewerTargetEnv['Variables']
  }>,
  decision: Omit<
    Parameters<typeof recordModuleSensitiveAccessDecision>[0],
    'actorUserId' | 'organizationVersion'
  >,
) {
  const session = context.var.session
  const organization = context.var.organization
  if (!session || !organization) {
    throw new Error('Sensitive access audit context is unavailable')
  }
  await recordModuleSensitiveAccessDecision({
    ...decision,
    actorUserId: session.userId,
    organizationVersion: organization.organizationVersion,
  })
}

function isSensitiveAccessSection(
  sectionId: string | undefined,
): sectionId is (typeof organizationSensitiveAccessSections)[number] {
  return sectionId !== undefined && sensitiveAccessSections.has(sectionId)
}

function sensitiveAccessDenialReason(
  reason: 'blocked' | 'compliance' | 'audience' | 'permission',
): OrganizationSensitiveAccessReason {
  if (reason === 'blocked') {
    return 'reviewer-blocked'
  }
  if (reason === 'compliance') {
    return 'reviewer-compliance-required'
  }
  if (reason === 'audience') {
    return 'reviewer-authority-required'
  }
  return 'reviewer-permission-required'
}
