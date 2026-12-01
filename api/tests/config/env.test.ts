import { describe, expect, test } from 'vitest'

import { parseEnvironment } from '../../src/env.js'

const databaseEnvironment = { DATABASE_URL: 'postgres://localhost:5432/eve_space' }

describe('environment configuration', () => {
  test('local Market access requires an exact user UUID and HTTP loopback development URLs', () => {
    const local = {
      ...databaseEnvironment,
      NODE_ENV: 'development',
      LOCAL_MARKET_MANAGEMENT_USER_ID: '00000000-0000-4000-8000-000000000001',
    }
    expect(parseEnvironment(local).LOCAL_MARKET_MANAGEMENT_USER_ID).toBe(
      local.LOCAL_MARKET_MANAGEMENT_USER_ID,
    )
    for (const values of [
      { NODE_ENV: 'production' },
      { NODE_ENV: 'test' },
      { WEB_ORIGIN: 'http://example.com' },
      { WEB_ORIGIN: 'http://localhost.example.com' },
      { EVE_CALLBACK_URL: 'https://localhost/auth/eve/callback' },
    ])
      expect(() => parseEnvironment({ ...local, ...values })).toThrow(
        'Local Market management requires development mode and HTTP loopback URLs',
      )
    expect(() => parseEnvironment({ ...local, LOCAL_MARKET_MANAGEMENT_USER_ID: '*' })).toThrow(
      'Invalid UUID',
    )
    expect(
      parseEnvironment({ ...databaseEnvironment, LOCAL_MARKET_MANAGEMENT_USER_ID: '' })
        .LOCAL_MARKET_MANAGEMENT_USER_ID,
    ).toBeUndefined()
  })
  test('provides safe durable queue defaults', () => {
    const env = parseEnvironment(databaseEnvironment)

    expect(env).toMatchObject({
      AFFILIATION_ACTIVE_INTERVAL_SECONDS: 3600,
      AFFILIATION_INACTIVE_INTERVAL_SECONDS: 86_400,
      API_SHUTDOWN_TIMEOUT_MS: 30_000,
      CACHE_REDIS_URL: 'redis://localhost:6380',
      DATABASE_POOL_MAX: 10,
      DOMAIN_EVENT_PUBLISHED_RETENTION_DAYS: 30,
      ESI_CACHE_L1_MAX_ENTRIES: 250,
      ESI_CACHE_MAX_RETENTION_SECONDS: 86_400,
      ESI_OPERATION_CONCURRENCY: 6,
      ESI_PRIVATE_RETENTION_SECONDS: 86_400,
      ESI_REQUEST_TIMEOUT_MS: 30_000,
      EVE_SSO_TIMEOUT_MS: 15_000,
      MODULE_RUNTIME_CACHE_TTL_MS: 5000,
      OUTBOX_LAG_DEGRADED_SECONDS: 300,
      OUTBOX_RELAY_BATCH_SIZE: 100,
      OUTBOX_RELAY_CLAIM_TTL_MS: 30_000,
      OUTBOX_RELAY_INTERVAL_MS: 5000,
      OUTBOX_RELAY_RETRY_DELAY_MS: 10_000,
      QUEUE_COMPLETED_RETENTION_AGE_SECONDS: 86_400,
      QUEUE_COMPLETED_RETENTION_COUNT: 1000,
      QUEUE_FAILED_RETENTION_AGE_SECONDS: 604_800,
      QUEUE_FAILED_RETENTION_COUNT: 5000,
      QUEUE_HIGH_WATER_MARK: 1000,
      QUEUE_LAG_DEGRADED_SECONDS: 300,
      QUEUE_OPERATION_CONCURRENCY: 10,
      QUEUE_PLANNER_INITIAL_DELAY_MAX_MS: 60_000,
      QUEUE_PLANNER_SCHEDULE: '*/15 * * * *',
      QUEUE_REDIS_URL: 'redis://localhost:6379',
      QUEUE_RESOURCE_PLANNER_PAGE_SIZE: 100,
      TOKEN_REFRESH_CONCURRENCY: 4,
      TOKEN_REFRESH_LOCK_TIMEOUT_MS: 45_000,
      TOKEN_REFRESH_QUEUE_TIMEOUT_MS: 30_000,
      WORKER_HEARTBEAT_INTERVAL_MS: 15_000,
      WORKER_SHUTDOWN_TIMEOUT_MS: 30_000,
    })
    expect(env.QUEUE_PLANNER_SCHEDULE_OFFSET_MS).toBeUndefined()
  })

  test.each([
    [
      'queue URL',
      { QUEUE_REDIS_URL: 'http://localhost:6379' },
      'Expected a redis:// or rediss:// URL',
    ],
    [
      'cache URL',
      { CACHE_REDIS_URL: 'http://localhost:6380' },
      'Expected a redis:// or rediss:// URL',
    ],
    [
      'retention count',
      { QUEUE_COMPLETED_RETENTION_COUNT: '0' },
      'Too small: expected number to be >0',
    ],
    [
      'planner schedule',
      { QUEUE_PLANNER_SCHEDULE: 'not a cron schedule' },
      'Expected a five- or six-field cron schedule',
    ],
    [
      'planner offset',
      { QUEUE_PLANNER_SCHEDULE_OFFSET_MS: '-1' },
      'Too small: expected number to be >=0',
    ],
    [
      'planner initial delay',
      { QUEUE_PLANNER_INITIAL_DELAY_MAX_MS: '0' },
      'Too small: expected number to be >0',
    ],
    [
      'resource planner page size',
      { QUEUE_RESOURCE_PLANNER_PAGE_SIZE: '0' },
      'Too small: expected number to be >0',
    ],
    [
      'module runtime cache lifetime',
      { MODULE_RUNTIME_CACHE_TTL_MS: '30001' },
      'Too big: expected number to be <=30000',
    ],
    [
      'private ESI retention',
      { ESI_PRIVATE_RETENTION_SECONDS: '0' },
      'Too small: expected number to be >0',
    ],
    ['ESI request timeout', { ESI_REQUEST_TIMEOUT_MS: '0' }, 'Too small: expected number to be >0'],
    [
      'token encryption key',
      { TOKEN_ENCRYPTION_KEY: 'not-a-base64-key' },
      'Expected a base64-encoded 32-byte key',
    ],
  ])('rejects an invalid %s', (_, values, message) => {
    expect(() => parseEnvironment({ ...databaseEnvironment, ...values })).toThrow(message)
  })

  test.each([
    [
      'a refresh lock that cannot outlast the SSO round-trip it protects',
      { EVE_SSO_TIMEOUT_MS: '10000', TOKEN_REFRESH_LOCK_TIMEOUT_MS: '20000' },
      'Expected more than 20000ms (2 x EVE_SSO_TIMEOUT_MS)',
    ],
    [
      'refresh concurrency that can consume the whole connection pool',
      { DATABASE_POOL_MAX: '10', TOKEN_REFRESH_CONCURRENCY: '10' },
      'Expected fewer than DATABASE_POOL_MAX (10)',
    ],
    [
      'an outbox batch larger than queue admission capacity',
      { OUTBOX_RELAY_BATCH_SIZE: '11', QUEUE_HIGH_WATER_MARK: '10' },
      'Expected no more than QUEUE_HIGH_WATER_MARK (10)',
    ],
    [
      'a resource planner page larger than queue admission capacity',
      { QUEUE_HIGH_WATER_MARK: '10', QUEUE_RESOURCE_PLANNER_PAGE_SIZE: '11' },
      'Expected no more than QUEUE_HIGH_WATER_MARK (10)',
    ],
    [
      'an outbox claim that can expire before the next relay pass',
      { OUTBOX_RELAY_CLAIM_TTL_MS: '5000', OUTBOX_RELAY_INTERVAL_MS: '5000' },
      'Expected more than OUTBOX_RELAY_INTERVAL_MS (5000)',
    ],
    [
      'an outbox retry delay shorter than the relay interval',
      { OUTBOX_RELAY_INTERVAL_MS: '5000', OUTBOX_RELAY_RETRY_DELAY_MS: '4999' },
      'Expected at least OUTBOX_RELAY_INTERVAL_MS (5000)',
    ],
    [
      'an outbox lag threshold no longer than claim recovery',
      { OUTBOX_LAG_DEGRADED_SECONDS: '30', OUTBOX_RELAY_CLAIM_TTL_MS: '30000' },
      'Expected a duration longer than OUTBOX_RELAY_CLAIM_TTL_MS (30000ms)',
    ],
    [
      'an inactive affiliation interval shorter than the active interval',
      {
        AFFILIATION_ACTIVE_INTERVAL_SECONDS: '3600',
        AFFILIATION_INACTIVE_INTERVAL_SECONDS: '3599',
      },
      'Expected AFFILIATION_INACTIVE_INTERVAL_SECONDS to be at least AFFILIATION_ACTIVE_INTERVAL_SECONDS',
    ],
  ])('rejects %s', (_, values, message) => {
    expect(() => parseEnvironment({ ...databaseEnvironment, ...values })).toThrow(message)
  })

  test('accepts scaling settings that keep both invariants', () => {
    expect(() =>
      parseEnvironment({
        ...databaseEnvironment,
        DATABASE_POOL_MAX: '40',
        EVE_SSO_TIMEOUT_MS: '15000',
        TOKEN_REFRESH_CONCURRENCY: '16',
        TOKEN_REFRESH_LOCK_TIMEOUT_MS: '45000',
      }),
    ).not.toThrow()
  })

  test('accepts a six-field planner schedule', () => {
    expect(
      parseEnvironment({
        ...databaseEnvironment,
        QUEUE_PLANNER_SCHEDULE: '0 */5 * * * *',
      }).QUEUE_PLANNER_SCHEDULE,
    ).toBe('0 */5 * * * *')
  })

  test('accepts a bounded module runtime cache lifetime', () => {
    expect(
      parseEnvironment({ ...databaseEnvironment, MODULE_RUNTIME_CACHE_TTL_MS: '10000' })
        .MODULE_RUNTIME_CACHE_TTL_MS,
    ).toBe(10_000)
  })

  test('accepts an explicit planner offset and treats an empty value as the persisted default', () => {
    expect(
      parseEnvironment({ ...databaseEnvironment, QUEUE_PLANNER_SCHEDULE_OFFSET_MS: '12345' })
        .QUEUE_PLANNER_SCHEDULE_OFFSET_MS,
    ).toBe(12_345)
    expect(
      parseEnvironment({ ...databaseEnvironment, QUEUE_PLANNER_SCHEDULE_OFFSET_MS: '' })
        .QUEUE_PLANNER_SCHEDULE_OFFSET_MS,
    ).toBeUndefined()
  })

  test('accepts a base64-encoded 32-byte token encryption key', () => {
    expect(
      parseEnvironment({
        ...databaseEnvironment,
        TOKEN_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      }).TOKEN_ENCRYPTION_KEY,
    ).toBe('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=')
  })
})
