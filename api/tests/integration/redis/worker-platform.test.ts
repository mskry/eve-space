import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { JobPayloadByName } from '../../../src/queue/job-contracts.js'

const profileRefreshCommand = (payload: JobPayloadByName['module-profile-refresh']) => ({
  name: 'module-profile-refresh' as const,
  payload,
  materializationIntervalSeconds: 60,
  source: 'planner' as const,
})
const structureRefreshCommand = (payload: JobPayloadByName['module-structure-refresh']) => ({
  name: 'module-structure-refresh' as const,
  payload,
  source: 'on-demand' as const,
  materializationIntervalSeconds: 300,
})

let container: StartedTestContainer
let redisUrl: string
let containerRunning = false
let platforms: Array<{ close(timeoutMs?: number): Promise<unknown>; forceClose(): void }> = []

beforeAll(async () => {
  container = await new GenericContainer('redis:7.4.7-alpine')
    .withCommand(['redis-server', '--appendonly', 'yes', '--appendfsync', 'always'])
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
    .start()
  containerRunning = true
  redisUrl = `redis://${container.getHost()}:${container.getMappedPort(6379)}`
  await waitForRedis()
})

afterEach(async () => {
  await Promise.all(platforms.map((platform) => platform.close()))
  platforms = []
  vi.doUnmock('../../../src/queue/job-handlers.js')
  vi.doUnmock('../../../src/characters/affiliation-sync.js')
  vi.doUnmock('../../../src/queue/worker-lifecycle.js')
  vi.doUnmock('../../../src/auth/tokens.js')
  vi.doUnmock('../../../src/esi-gateway/platform-execution.js')
  vi.doUnmock('../../../src/generated/platform/installed-module-worker.js')
  vi.doUnmock('../../../src/platform/resource-eligibility.js')
  vi.doUnmock('../../../src/platform/resources.js')
  vi.resetModules()
  vi.restoreAllMocks()
})

afterAll(async () => {
  if (containerRunning) {
    await container.stop()
  }
})

describe('durable worker platform', () => {
  test('registers stable scheduler identities before processing mixed-version-compatible jobs', async () => {
    await flushQueueRedis()
    const sql = vi.fn().mockResolvedValue([{ ok: 1 }])
    const { startWorkerPlatform, enqueueDiagnostic } = await loadPlatform(sql)
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    const handle = await openQueue()
    try {
      for (const schedulerId of [
        'diagnostic-planner',
        'profile-work-planner',
        'outbox-relay',
        'domain-event-retention',
      ]) {
        expect(await handle.queue.getJobScheduler(schedulerId)).toBeDefined()
      }
      const { probeQueueStatus } = await import('../../../src/queue/status.js')
      await expect(probeQueueStatus()).resolves.toMatchObject({
        latestSchedulerOutcome: 'registered',
      })

      await expect(enqueueDiagnostic('on-demand')).resolves.toMatchObject({ status: 'accepted' })
      await handle.queue.add('diagnostic', { operationId: 'queue-diagnostic' })
      await waitFor(async () => (await countJobs(handle.queue, 'completed', 'diagnostic')) >= 2)
      expect(sql).toHaveBeenCalled()
    } finally {
      await handle.close()
    }
  })

  test('returns typed on-demand rejection and planner coalescing outcomes', async () => {
    await flushQueueRedis()
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const producer = createBullMqQueueProducer({ handle, highWaterMark: 1 })
    try {
      await handle.queue.add('held', {}, { delay: 60_000 })
      await expect(
        producer.enqueue({
          name: 'diagnostic',
          payload: { operationId: 'queue-diagnostic' },
          source: 'on-demand',
        }),
      ).resolves.toMatchObject({ reason: 'on-demand-rejected', status: 'rejected' })

      await handle.queue.drain(true)
      const plannerProducer = createBullMqQueueProducer({ handle, highWaterMark: 2 })
      await expect(
        plannerProducer.enqueue({
          name: 'diagnostic',
          payload: { operationId: 'queue-diagnostic' },
          source: 'planner',
        }),
      ).resolves.toMatchObject({ status: 'accepted' })
      await expect(
        plannerProducer.enqueue({
          name: 'diagnostic',
          payload: { operationId: 'queue-diagnostic' },
          source: 'planner',
        }),
      ).resolves.toMatchObject({ reason: 'coalesced', status: 'rejected' })
    } finally {
      await handle.queue.drain(true)
      await handle.close()
    }
  })

  test('admits role work as bounded delayed jobs and coalesces one binding', async () => {
    await flushQueueRedis()
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const producer = createBullMqQueueProducer({ handle })
    const payload = {
      affiliationPeriodRevision: '22c7e94c-9cd3-4dc0-a3af-43117426ebec',
      authorityCorporationId: 98_000_001,
      authorizationGeneration: 7,
      characterId: 1_404_328_063,
      expectedRoleRevision: null,
      organizationVersion: 3,
      subjectLifecycleId: '35acd527-9539-44ad-aacf-9f8e45232267',
      userId: '2c4b9cad-46ab-4a47-ac0c-d20c7d507b9c',
    }
    try {
      await expect(
        producer.enqueue({
          name: 'corporation-role-observation',
          notBefore: new Date(Date.now() + 10 * 60_000),
          payload,
          source: 'planner',
        }),
      ).resolves.toMatchObject({ status: 'accepted' })
      await expect(
        producer.enqueue({
          name: 'corporation-role-observation',
          notBefore: new Date(Date.now() + 24 * 60 * 60_000),
          payload: { ...payload, authorizationGeneration: 8 },
          source: 'planner',
        }),
      ).resolves.toMatchObject({ reason: 'coalesced', status: 'rejected' })

      const [delayed] = await handle.queue.getJobs(['delayed'])
      expect(delayed?.name).toBe('corporation-role-observation')
      expect(delayed?.opts.delay).toBeGreaterThan(9 * 60_000)
      expect(delayed?.opts.delay).toBeLessThanOrEqual(20 * 60_000)
      expect(JSON.stringify(delayed?.data)).not.toMatch(/Director|roles_at|token|etag/i)
    } finally {
      await handle.queue.drain(true)
      await handle.close()
    }
  })

  test('deduplicates profile work per identity and revision without storing market rows', async () => {
    await flushQueueRedis()
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const producer = createBullMqQueueProducer({ handle })
    const payload = {
      moduleId: 'market',
      resourceId: 'orders',
      subjectKind: 'deployment' as const,
      subjectId: '1',
      subjectLifecycleId: '35acd527-9539-44ad-aacf-9f8e45232267',
      profileId: '22c7e94c-9cd3-4dc0-a3af-43117426ebec',
      revision: 1,
      dueAt: '2026-09-28T12:00:00Z',
    }
    try {
      await expect(producer.enqueue(profileRefreshCommand(payload))).resolves.toMatchObject({
        status: 'accepted',
      })
      await expect(
        producer.enqueue(profileRefreshCommand({ ...payload, dueAt: '2026-09-28T12:05:00Z' })),
      ).resolves.toMatchObject({ status: 'rejected', reason: 'coalesced' })
      await expect(
        producer.enqueue(profileRefreshCommand({ ...payload, revision: 2 })),
      ).resolves.toMatchObject({
        status: 'accepted',
      })
      const jobs = await handle.queue.getJobs(['delayed', 'waiting', 'prioritized'])
      expect(jobs.filter((job) => job.name === 'module-profile-refresh')).toHaveLength(2)
      const immediate = createBullMqQueueProducer({ handle, plannerDelay: async () => 60_000 })
      await immediate.enqueue(profileRefreshCommand({ ...payload, revision: 3 }))
      const dispatched = (await handle.queue.getJobs(['waiting', 'prioritized'])).find(
        (job) => job.data.revision === 3,
      )
      expect(dispatched).toBeDefined()
      expect(dispatched?.opts.delay ?? 0).toBe(0)
      const requested = { ...payload, resourceId: 'daily-history', requestedTypeId: 34 }
      await expect(
        immediate.enqueue({ ...profileRefreshCommand(requested), source: 'on-demand' }),
      ).resolves.toMatchObject({ status: 'accepted' })
      await expect(
        immediate.enqueue({ ...profileRefreshCommand(requested), source: 'on-demand' }),
      ).resolves.toMatchObject({ status: 'rejected', reason: 'coalesced' })
      await expect(
        immediate.enqueue({
          ...profileRefreshCommand({ ...requested, requestedTypeId: 35 }),
          source: 'on-demand',
        }),
      ).resolves.toMatchObject({ status: 'accepted' })
      const onDemand = (await handle.queue.getJobs(['waiting', 'prioritized', 'delayed'])).filter(
        (job) => job.data.requestedTypeId,
      )
      expect(onDemand).toHaveLength(2)
      expect(onDemand.every((job) => !job.opts.delay)).toBe(true)
      expect(JSON.stringify(jobs.map((job) => job.data))).not.toMatch(
        /order_id|price|token|secret/i,
      )
    } finally {
      await handle.queue.drain(true)
      await handle.close()
    }
  })

  test('executes one profile work unit per one-second planner pass with a 250-ms handler', async () => {
    await flushQueueRedis()
    vi.stubEnv('QUEUE_PROFILE_WORK_PLANNER_INTERVAL_MS', '1000')
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const producer = createBullMqQueueProducer({ handle, plannerDelay: async () => 60_000 })
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null })
    let executed = 0
    const worker = new Worker(
      handle.queue.name,
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 250))
        executed++
      },
      { connection, prefix: handle.queue.opts.prefix },
    )
    const payload = {
      moduleId: 'market',
      resourceId: 'daily-history',
      subjectKind: 'deployment' as const,
      subjectId: '1',
      subjectLifecycleId: '35acd527-9539-44ad-aacf-9f8e45232267',
      profileId: '22c7e94c-9cd3-4dc0-a3af-43117426ebec',
      revision: 1,
      dueAt: '2026-09-28T12:00:00Z',
    }
    try {
      await worker.waitUntilReady()
      const outcomes: string[] = []
      for (let pass = 0; pass < 6; pass++) {
        outcomes.push((await producer.enqueue(profileRefreshCommand(payload))).status)
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      expect(outcomes).toEqual(Array.from({ length: 6 }, () => 'accepted'))
      expect(executed).toBe(6)
    } finally {
      await worker.close()
      await connection.quit()
      await handle.queue.drain(true)
      await handle.close()
      vi.unstubAllEnvs()
    }
  })

  test('deduplicates private structure requests by selected lifecycle, generation, and structure', async () => {
    await flushQueueRedis()
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const producer = createBullMqQueueProducer({ handle })
    const payload = {
      moduleId: 'market',
      resourceId: 'structure-orders',
      subjectKind: 'character' as const,
      subjectId: '90000001',
      subjectLifecycleId: '35acd527-9539-44ad-aacf-9f8e45232267',
      userId: '2c4b9cad-46ab-4a47-ac0c-d20c7d507b9c',
      routeId: 'private-structures',
      admissionScope: 'organization:v1:market:member:market.structure.read',
      organizationVersion: 7,
      structureId: 1020000000000,
      authorizationGeneration: 4,
    }
    try {
      await expect(producer.enqueue(structureRefreshCommand(payload))).resolves.toMatchObject({
        status: 'accepted',
      })
      await expect(producer.enqueue(structureRefreshCommand(payload))).resolves.toMatchObject({
        status: 'rejected',
        reason: 'coalesced',
      })
      await expect(
        producer.enqueue(structureRefreshCommand({ ...payload, authorizationGeneration: 5 })),
      ).resolves.toMatchObject({ status: 'accepted' })
      const jobs = await handle.queue.getJobs(['waiting', 'prioritized', 'delayed'])
      expect(jobs.filter(({ name }) => name === 'module-structure-refresh')).toHaveLength(2)
      expect(JSON.stringify(jobs.map(({ data }) => data))).not.toMatch(
        /price|order_id|token|secret/i,
      )
    } finally {
      await handle.queue.drain(true)
      await handle.close()
    }
  })

  test('persists and logs only sanitized dependency failures', async () => {
    await flushQueueRedis()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const sql = vi
      .fn()
      .mockRejectedValue(new Error('postgres://user:password@private-host/eve-space'))
    const { startWorkerPlatform, enqueueDiagnostic } = await loadPlatform(sql)
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    const handle = await openQueue()
    try {
      await enqueueDiagnostic('on-demand')
      await waitFor(async () => (await countJobs(handle.queue, 'failed', 'diagnostic')) === 1)
      const failed = (await handle.queue.getJobs(['failed'])).find(
        (job) => job.name === 'diagnostic',
      )

      expect(failed?.failedReason).toBe('retryable dependency failure')
      const serializedLogs = JSON.stringify(consoleError.mock.calls)
      expect(serializedLogs).not.toContain('private-host')
      expect(serializedLogs).not.toContain('password')
    } finally {
      await handle.close()
    }
  })

  test('defers cooldown dispositions without consuming an attempt', async () => {
    await flushQueueRedis()
    const retryAt = new Date(Date.now() + 30_000)
    vi.doMock('../../../src/characters/affiliation-sync.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/characters/affiliation-sync.js')>()),
      processAffiliationBatch: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('cooldown'), { retryAt })),
    }))
    const { startWorkerPlatform } = await loadPlatform(vi.fn())
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    const handle = await openQueue()
    try {
      await handle.queue.add('affiliation', {
        characterIds: [1],
        operationId: 'affiliation-1',
      })
      await waitFor(async () =>
        (await handle.queue.getJobs(['delayed'])).some((job) => job.name === 'affiliation'),
      )
      const delayed = (await handle.queue.getJobs(['delayed'])).find(
        (job) => job.name === 'affiliation',
      )
      expect(delayed?.attemptsMade).toBe(0)
    } finally {
      await handle.close()
    }
  })
})

describe('durable worker platform lifecycle', () => {
  test('does not claim waiting work until schedulers and the first heartbeat are ready', async () => {
    await flushQueueRedis()
    const seed = await openQueue()
    await seed.queue.add('diagnostic', { operationId: 'queue-diagnostic' })
    await seed.close()

    let releaseHeartbeat: (() => void) | undefined
    const heartbeatReady = new Promise<void>((resolve) => (releaseHeartbeat = resolve))
    vi.doMock('../../../src/queue/worker-lifecycle.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/queue/worker-lifecycle.js')>()),
      startWorkerHeartbeat: vi.fn().mockImplementation(async () => {
        await heartbeatReady
        return () => {}
      }),
    }))
    const { startWorkerPlatform } = await loadPlatform(vi.fn().mockResolvedValue([{ ok: 1 }]))
    const starting = startWorkerPlatform()
    const inspection = await openQueue()
    try {
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(await countJobs(inspection.queue, 'waiting', 'diagnostic')).toBe(1)
      expect(await inspection.queue.getJobSchedulersCount()).toBe(4)
      releaseHeartbeat?.()
      const platform = await starting
      platforms.push(platform)
      await waitFor(
        async () => (await countJobs(inspection.queue, 'completed', 'diagnostic')) === 1,
      )
    } finally {
      await inspection.close()
    }
  })

  test('cancels platform startup before claiming waiting work and settles owned cleanup', async () => {
    await flushQueueRedis()
    const seed = await openQueue()
    await seed.queue.add('diagnostic', { operationId: 'queue-diagnostic' })
    await seed.close()
    let heartbeatStarted!: () => void
    const heartbeatStarting = new Promise<void>((resolve) => {
      heartbeatStarted = resolve
    })
    vi.doMock('../../../src/queue/worker-lifecycle.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/queue/worker-lifecycle.js')>()),
      startWorkerHeartbeat: vi.fn(() => {
        heartbeatStarted()
        return new Promise<() => void>(() => {})
      }),
    }))
    const workerClose = vi.spyOn(Worker.prototype, 'close')
    const queueClose = vi.spyOn(Queue.prototype, 'close')
    const { startWorkerPlatform } = await loadPlatform(vi.fn())
    const controller = new AbortController()
    const starting = startWorkerPlatform(controller.signal)
    await heartbeatStarting

    controller.abort(new Error('startup cancelled'))
    await expect(starting).rejects.toThrow('startup cancelled')

    const inspection = await openQueue()
    try {
      expect(await countJobs(inspection.queue, 'waiting', 'diagnostic')).toBe(1)
      expect(workerClose).toHaveBeenCalledWith(true)
      expect(queueClose).toHaveBeenCalled()
    } finally {
      await inspection.queue.drain(true)
      await inspection.close()
    }
  })

  test('awaits BullMQ cleanup when platform startup fails', async () => {
    await flushQueueRedis()
    const startupError = new Error('heartbeat failed')
    vi.doMock('../../../src/queue/worker-lifecycle.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/queue/worker-lifecycle.js')>()),
      startWorkerHeartbeat: vi.fn().mockRejectedValue(startupError),
    }))
    const originalWorkerClose = Worker.prototype.close
    let releaseCleanup!: () => void
    const cleanupHeld = new Promise<void>((resolve) => {
      releaseCleanup = resolve
    })
    const workerClose = vi.spyOn(Worker.prototype, 'close').mockImplementation(async function (
      this: Worker,
      force?: boolean,
    ) {
      await originalWorkerClose.call(this, force)
      await cleanupHeld
    })
    const queueClose = vi.spyOn(Queue.prototype, 'close')
    const { startWorkerPlatform } = await loadPlatform(vi.fn())
    const starting = startWorkerPlatform()
    let startupSettled = false
    void starting
      .finally(() => {
        startupSettled = true
      })
      .catch(() => {})

    await vi.waitFor(() => expect(workerClose).toHaveBeenCalledWith(true))
    expect(startupSettled).toBe(false)
    releaseCleanup()
    await expect(starting).rejects.toBe(startupError)

    expect(startupSettled).toBe(true)
    expect(workerClose).toHaveBeenCalledWith(true)
    expect(queueClose).toHaveBeenCalled()
  })

  test('reconstructs deterministic authoritative work after deliberate queue loss', async () => {
    await flushQueueRedis()
    process.env.QUEUE_REDIS_URL = redisUrl
    const handle = await openQueue()
    const { createBullMqQueueProducer } = await import('../../../src/queue/bullmq-producer.js')
    const { assertSelectedDomainEventJobsAbsent } =
      await import('../../../src/queue/domain-event-inspection.js')
    const producer = createBullMqQueueProducer({ handle })
    const command = {
      name: 'domain-event',
      payload: { eventId: 'a4fc5c0f-fb4d-4423-af88-9af3a8b60b86' },
      source: 'outbox',
    } as const
    try {
      await producer.enqueue(command)
      expect((await handle.queue.getWaiting())[0]?.id).toBe(
        `domain-event-${command.payload.eventId}`,
      )
      await expect(assertSelectedDomainEventJobsAbsent([command.payload.eventId])).rejects.toThrow(
        'selected domain-event jobs still exist',
      )
      await handle.queue.obliterate({ force: true })
      await expect(
        assertSelectedDomainEventJobsAbsent([command.payload.eventId]),
      ).resolves.toBeUndefined()
      await producer.enqueue(command)
      expect((await handle.queue.getWaiting())[0]?.id).toBe(
        `domain-event-${command.payload.eventId}`,
      )
    } finally {
      await handle.close()
    }
  })

  test('recovers accepted waiting and delayed jobs after an AOF Redis restart', async () => {
    await flushQueueRedis()
    const handle = await openQueue()
    await handle.queue.add('diagnostic', { operationId: 'queue-diagnostic' })
    await handle.queue.add('diagnostic', { operationId: 'queue-diagnostic' }, { delay: 60_000 })
    await handle.close()

    await container.restart()
    redisUrl = `redis://${container.getHost()}:${container.getMappedPort(6379)}`
    await waitForRedis()
    const recovered = await openQueue()
    try {
      await expect(recovered.queue.getJobCounts('waiting', 'delayed')).resolves.toMatchObject({
        delayed: 1,
        waiting: 1,
      })
    } finally {
      await recovered.queue.drain(true)
      await recovered.close()
    }
  })

  test('stops admission and drains an active job before closing worker resources', async () => {
    await flushQueueRedis()
    let markJobActive!: () => void
    let releaseJob!: () => void
    const jobActive = new Promise<void>((resolve) => {
      markJobActive = resolve
    })
    const heldJob = new Promise<Array<{ ok: number }>>((resolve) => {
      releaseJob = () => resolve([{ ok: 1 }])
    })
    const sql = vi.fn(() => {
      markJobActive()
      return heldJob
    })
    const { startWorkerPlatform, enqueueDiagnostic } = await loadPlatform(sql)
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    await enqueueDiagnostic('on-demand')
    await jobActive

    const closing = platform.close(5000)
    let closed = false
    void closing.then(() => {
      closed = true
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(closed).toBe(false)

    releaseJob()
    await expect(closing).resolves.toStrictEqual({ drained: true, timedOut: false })
  })

  test('aborts active response consumption when graceful drain reaches its deadline', async () => {
    await flushQueueRedis()
    let markResponseOpen!: () => void
    let markResponseAborted!: () => void
    let markResponseUnwound!: () => void
    const responseOpen = new Promise<void>((resolve) => {
      markResponseOpen = resolve
    })
    const responseAborted = new Promise<void>((resolve) => {
      markResponseAborted = resolve
    })
    const responseUnwound = new Promise<void>((resolve) => {
      markResponseUnwound = resolve
    })
    vi.doMock('../../../src/queue/job-handlers.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/queue/job-handlers.js')>()),
      executeJobHandler: vi.fn(
        async (_name, _payload, context: { signal: AbortSignal }) =>
          new Promise<{ type: 'completed' }>((resolve) => {
            markResponseOpen()
            context.signal.addEventListener(
              'abort',
              () => {
                expect(context.signal.reason).toMatchObject({ name: 'AbortError' })
                markResponseAborted()
                setTimeout(() => {
                  markResponseUnwound()
                  resolve({ type: 'completed' })
                }, 10)
              },
              { once: true },
            )
          }),
      ),
    }))
    const { startWorkerPlatform, enqueueDiagnostic } = await loadPlatform(vi.fn())
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    await enqueueDiagnostic('on-demand')
    await responseOpen

    const closing = platform.close(100)
    let closed = false
    void closing.then(() => {
      closed = true
    })
    await responseAborted
    expect(closed).toBe(false)
    await responseUnwound
    await expect(closing).resolves.toStrictEqual({ drained: false, timedOut: true })
  })

  test('completes obsolete scalar and batch lifecycle work before private resource effects', async () => {
    await flushQueueRedis()
    const loadAuthorization = vi.fn()
    const executeEsiOperation = vi.fn()
    const request = vi.fn()
    const map = vi.fn()
    const materialize = vi.fn()
    const batchRequest = vi.fn()
    const classify = vi.fn()
    const resource = {
      batch: { mode: 'change-hint', operationId: 'universe-resolve-names' },
      eligibility: { kind: 'current-owned-character' },
      implementation: {
        batch: {
          classify,
          mode: 'change-hint',
          operation: 'universe-resolve-names',
          request: batchRequest,
        },
        map,
        materialize,
        operation: 'wallet-balance',
        request,
      },
      materializationIntervalSeconds: 900,
      moduleId: 'worker-test',
      operationId: 'wallet-balance',
      resourceId: 'wallet-balance',
      subjectKind: 'character',
    } as const
    vi.doMock('../../../src/auth/tokens.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/auth/tokens.js')>()),
      getCharacterAuthorizationForLifecycle: loadAuthorization,
      getCharacterCacheAuthorizationForLifecycle: loadAuthorization,
    }))
    vi.doMock('../../../src/esi-gateway/platform-execution.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/esi-gateway/platform-execution.js')>()),
      executePlatformEsiOperation: executeEsiOperation,
    }))
    vi.doMock('../../../src/generated/platform/installed-module-worker.js', () => ({
      installedModuleResources: [resource],
    }))
    vi.doMock('../../../src/platform/resource-eligibility.js', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../../../src/platform/resource-eligibility.js')>()),
      resolveInstalledResourceEligibility: vi.fn().mockResolvedValue({ status: 'obsolete' }),
    }))
    vi.doMock('../../../src/platform/resources.js', () => ({ platformResources: [resource] }))

    const { startWorkerPlatform } = await loadPlatform(vi.fn())
    const platform = await startWorkerPlatform()
    platforms.push(platform)
    const handle = await openQueue()
    const identity = {
      moduleId: resource.moduleId,
      resourceId: resource.resourceId,
      subjectId: '90000001',
      subjectKind: resource.subjectKind,
      subjectLifecycleId: '11111111-1111-4111-8111-111111111111',
    }
    try {
      await handle.queue.add('resource-refresh', identity)
      await handle.queue.add('resource-batch', {
        moduleId: resource.moduleId,
        resourceId: resource.resourceId,
        subjectKind: resource.subjectKind,
        subjects: [
          {
            subjectId: identity.subjectId,
            subjectLifecycleId: identity.subjectLifecycleId,
          },
        ],
      })
      await waitFor(
        async () =>
          (await countJobs(handle.queue, 'completed', 'resource-refresh')) === 1 &&
          (await countJobs(handle.queue, 'completed', 'resource-batch')) === 1,
      )

      expect(loadAuthorization).not.toHaveBeenCalled()
      expect(executeEsiOperation).not.toHaveBeenCalled()
      expect(request).not.toHaveBeenCalled()
      expect(batchRequest).not.toHaveBeenCalled()
      expect(classify).not.toHaveBeenCalled()
      expect(map).not.toHaveBeenCalled()
      expect(materialize).not.toHaveBeenCalled()
      expect(await countJobs(handle.queue, 'completed', 'resource-refresh')).toBe(1)
      expect(
        (await handle.queue.getJobs(['failed', 'waiting', 'delayed', 'prioritized'])).filter(
          (job) => job.name === 'resource-refresh' || job.name === 'resource-batch',
        ),
      ).toStrictEqual([])
    } finally {
      await handle.close()
    }
  })

  // Must stay last because it stops the suite's shared Redis container.
  test('bounds shutdown when queue Redis stops answering', async () => {
    await flushQueueRedis()
    const workerClose = vi
      .spyOn(Worker.prototype, 'close')
      .mockReturnValue(new Promise<void>(() => {}))
    const { startWorkerPlatform } = await loadPlatform(vi.fn().mockResolvedValue([{ ok: 1 }]))
    const platform = await startWorkerPlatform()

    await container.stop()
    containerRunning = false
    const workerPause = vi
      .spyOn(Worker.prototype, 'pause')
      .mockReturnValue(new Promise<void>(() => {}))
    const startedAt = Date.now()
    await expect(platform.close(1000)).resolves.toStrictEqual({ drained: false, timedOut: true })
    expect(Date.now() - startedAt).toBeLessThan(3000)
    expect(workerClose).toHaveBeenCalledWith(true)
    platform.forceClose()
    expect(workerClose).toHaveBeenCalledOnce()
    workerPause.mockRestore()
  })
})

async function openQueue() {
  const { createCoordinationRedisConnection } = await import('../../../src/coordination-redis.js')
  const { createOperationsQueueHandle } = await import('../../../src/queue/operations-queue.js')
  return createOperationsQueueHandle({ connection: createCoordinationRedisConnection(redisUrl) })
}

async function loadPlatform(sql: ReturnType<typeof vi.fn>) {
  process.env.QUEUE_REDIS_URL = redisUrl
  vi.doMock('../../../src/db/client.js', () => ({ sql }))
  vi.doMock('../../../src/domain-events/store.js', () => ({
    claimPendingDomainEvents: vi.fn().mockResolvedValue([]),
    deletePublishedDomainEvents: vi.fn().mockResolvedValue(0),
    loadDomainEvent: vi.fn().mockResolvedValue(null),
    markDomainEventPublished: vi.fn().mockResolvedValue(true),
    recordDomainEventPublishFailure: vi.fn().mockResolvedValue(true),
  }))
  vi.doMock('../../../src/deployment/installation-settings.js', () => ({
    loadPlannerScheduleOffset: vi.fn().mockResolvedValue(30_000),
  }))
  return import('../../../src/queue/platform.js')
}

async function flushQueueRedis() {
  const connection = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 })
  connection.on('error', () => {})
  try {
    await connection.connect()
    await connection.flushdb()
  } finally {
    connection.disconnect()
  }
}

async function waitForRedis() {
  await waitFor(async () => {
    const connection = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    })
    connection.on('error', () => {})
    try {
      await connection.connect()
      return (await connection.ping()) === 'PONG'
    } catch {
      return false
    } finally {
      connection.disconnect()
    }
  }, 20_000)
}

async function countJobs(queue: Queue, state: 'waiting' | 'completed' | 'failed', name: string) {
  return (await queue.getJobs([state])).filter((job) => job.name === name).length
}

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await condition()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for queue state')
}
