import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import type { NormalizedOpenApiModel } from '../scripts/generate/normalize.ts';
import { resolveOperationMetadata } from '../scripts/generate/operation-metadata.ts';
import { renderOperationRegistryArtifacts } from '../scripts/generate/operation-registry.ts';
import {
  operationManifest,
  operationRegistry,
  type ExecutableOperationRegistry,
  type OperationParameterDescriptor,
  type OperationSuccessResponse,
  type SerializableOperationManifest,
} from '../src/operations.js';

const operationCount = 208;
const reviewedReadLikePostIds = new Set([
  'PostCharactersAffiliation',
  'PostCharactersCharacterIdAssetsLocations',
  'PostCharactersCharacterIdAssetsNames',
  'PostCharactersCharacterIdCspa',
  'PostCorporationsCorporationIdAssetsLocations',
  'PostCorporationsCorporationIdAssetsNames',
  'PostRoute',
  'PostUniverseIds',
  'PostUniverseNames',
]);
const forbiddenCredentialKeys = new Set([
  'accesstoken',
  'authorization',
  'providervalue',
  'token',
  'tokenprovider',
]);

describe('generated operation registry and manifest', () => {
  it('renders byte-stable modules from normalized operations and facade metadata', async () => {
    const model = await readNormalizedModel();
    const metadata = await resolveOperationMetadata(model);
    const provenance = await readProvenance();
    const first = renderOperationRegistryArtifacts(model, metadata, provenance);
    const second = renderOperationRegistryArtifacts(
      { ...model, operations: reversed(model.operations) },
      reversed(metadata),
      provenance,
    );

    expect(second).toStrictEqual(first);
    expect(first.registrySource).toContain(
      `// Compatibility date: ${provenance.compatibilityDate}.`,
    );
    expect(first.manifestSource).toContain(`// Specification SHA-256: ${provenance.sha256}.`);
    expect(first.indexSource).toContain("export * from './manifest.js';");
    expect(first.indexSource).toContain("export * from './registry.js';");
  });

  it('covers exactly all 208 normalized operations with matching executable descriptors', async () => {
    const model = await readNormalizedModel();
    const expectedIds = model.operations.map(({ operationId }) => operationId);
    const registryIds = Object.keys(operationRegistry);
    const manifestIds = operationManifest.operations.map(({ operationId }) => operationId);

    expect(expectedIds).toHaveLength(operationCount);
    expect(registryIds).toStrictEqual(expectedIds);
    expect(manifestIds).toStrictEqual(expectedIds);
    expect(new Set(manifestIds).size).toBe(operationCount);
    expect(operationManifest.schemaVersion).toBe(3);

    for (const contract of operationManifest.operations) {
      const runtime = Object.entries(operationRegistry).find(
        ([operationId]) => operationId === contract.operationId,
      )?.[1];
      if (runtime === undefined) {
        throw new Error(`Missing registry entry: ${contract.operationId}`);
      }

      expect(runtime.transport.operationId).toBe(contract.operationId);
      expect(runtime.transport.method).toBe(contract.http.method);
      expect(runtime.transport.path).toBe(contract.http.path);
      expect(runtime.classification).toBe(contract.classification);
      const expectedClassification =
        contract.http.method === 'GET' || reviewedReadLikePostIds.has(contract.operationId)
          ? 'read'
          : 'mutation';
      expect(contract.classification).toBe(expectedClassification);
      expect(contract.safety.readLike).toBe(expectedClassification === 'read');
      expect(contract.safety.generic).toStrictEqual({
        requiresClientMutationEnablement: expectedClassification === 'mutation',
        requiresConfirmation: expectedClassification === 'mutation',
      });
      expect(contract.safety.typed).toStrictEqual({
        expressesMutationIntent: expectedClassification === 'mutation',
        genericMutationGatesApply: false,
      });
      const reviewedReadLikePost = reviewedReadLikePostIds.has(contract.operationId);
      expect(contract.safety.readLikeOverride === null).toBe(!reviewedReadLikePost);
      expect(contract.safety.readLikeOverride?.reviewed).toBe(
        reviewedReadLikePost ? true : undefined,
      );
      expect(typeof contract.safety.readLikeOverride?.reason).toBe(
        reviewedReadLikePost ? 'string' : 'undefined',
      );
      expect(runtime.requestSchema).toBe(runtime.transport.requestSchema);
      expect(contract.requestType).toStrictEqual({
        export: `${contract.operationId}Data`,
        module: '@evespace/esi-client/types',
      });
      expect(contract.responseType).toStrictEqual({
        export: `${contract.operationId}Response`,
        module: '@evespace/esi-client/types',
      });
      expect(
        contract.requestSchemas.every(({ schema }) => schema.module === '@evespace/esi-client/zod'),
      ).toBe(true);
      expect(
        contract.responses.every(({ schema }) => schema.module === '@evespace/esi-client/zod'),
      ).toBe(true);
      expect(runtime.transport.authentication?.scopes ?? []).toStrictEqual(
        contract.authentication.scopes,
      );
      expect(runtime.transport.authentication !== null).toBe(contract.authentication.required);
      expect(runtime.transport.transport?.compatibilityDateOverride === true).toBe(
        contract.transport.compatibilityDateOverride,
      );
      expect(runtime.transport.protocol).toStrictEqual({
        cache: contract.cache,
        conditionalRequestValidators: contract.conditionalRequestValidators,
        maximumBatchSize: contract.maximumBatchSize,
        rateLimit: contract.rateLimit,
        requestArrayLimits: contract.requestArrayLimits,
      });
      expect(
        runtime.transport.parameters.map((parameter: OperationParameterDescriptor) => ({
          name: parameter.name,
          placement: parameter.placement,
          required: parameter.required,
        })),
      ).toStrictEqual(
        contract.parameters.map(({ name, placement, required }) => ({ name, placement, required })),
      );
      expect(Object.keys(runtime.responseSchemasByStatus)).toStrictEqual(
        contract.responses.map(({ status }) => status),
      );

      for (const response of contract.responses) {
        const schema = runtime.responseSchemasByStatus[response.status];
        expect(schema).toBeDefined();
        const transportResponse = runtime.transport.successResponses.find(
          (candidate: OperationSuccessResponse) => String(candidate.status) === response.status,
        );
        expect(transportResponse?.body).toBe(response.body);
        if (transportResponse?.body === 'json' && transportResponse.schema !== schema) {
          throw new Error(`Response schema mismatch: ${contract.operationId} ${response.status}`);
        }
      }
    }
  });

  it('exports a deeply immutable credential-free JSON-compatible manifest', () => {
    const registryType: ExecutableOperationRegistry = operationRegistry;
    const manifestType: SerializableOperationManifest = operationManifest;
    const serialized = JSON.stringify(manifestType);

    expect(registryType).toBe(operationRegistry);
    expect(serialized).not.toContain('super-secret-operation-registry-test-token');
    expect(JSON.parse(serialized)).toStrictEqual(operationManifest);
    assertFrozenJsonValue(operationManifest, '$', new WeakSet());
  });

  it('preserves the normalized offset-only pagination contract', async () => {
    const model = await readNormalizedModel();
    const offsetOperations = model.operations.filter(
      ({ pagination }) => pagination.kind === 'offset',
    );
    const unpaginatedOperations = model.operations.filter(
      ({ pagination }) => pagination.kind === 'none',
    );
    const cursorParameterOperations = model.operations.filter(({ parameters }) =>
      parameters.some(({ name }) => name === 'before' || name === 'after'),
    );

    expect(offsetOperations).toHaveLength(38);
    expect(unpaginatedOperations).toHaveLength(170);
    expect(cursorParameterOperations).toHaveLength(12);
    for (const operation of offsetOperations) {
      expect(operation.pagination).toStrictEqual({
        kind: 'offset',
        requestParameters: ['page'],
        responseHeaders: ['x-pages'],
      });
    }
    for (const operation of cursorParameterOperations) {
      expect(operation.pagination).toStrictEqual({
        kind: 'none',
        requestParameters: [],
        responseHeaders: [],
      });
    }
    expect(
      operationManifest.operations.map(({ operationId, pagination }) => ({
        operationId,
        pagination,
      })),
    ).toStrictEqual(
      model.operations.map(({ operationId, pagination }) => ({
        operationId,
        pagination,
      })),
    );
  });

  it('exposes complete corrected protocol facts without inferring conditional response support', async () => {
    const model = await readNormalizedModel();
    const manifestById = new Map(
      operationManifest.operations.map((operation) => [operation.operationId, operation]),
    );
    const allowedCacheExtensions = new Set([
      'x-cache-age',
      'x-cache-mode',
      'x-client-cache-ttl',
      'x-server-cache-mode',
      'x-server-cache-ttl',
      'x-tombstone-ttl',
    ]);

    expect(
      operationManifest.operations.filter(({ rateLimit }) => rateLimit.kind === 'declared'),
    ).toHaveLength(171);
    expect(
      operationManifest.operations.filter(({ rateLimit }) => rateLimit.kind === 'legacy-only'),
    ).toHaveLength(37);
    expect(
      operationManifest.operations.filter(
        ({ requestArrayLimits }) => requestArrayLimits.length > 0,
      ),
    ).toHaveLength(18);
    expect(
      operationManifest.operations.filter(({ maximumBatchSize }) => maximumBatchSize !== null),
    ).toHaveLength(15);

    for (const operation of model.operations) {
      const manifest = manifestById.get(operation.operationId);
      expect(manifest).toBeDefined();
      expect(manifest?.conditionalRequestValidators).toStrictEqual(
        operation.conditionalRequestValidators,
      );
      expect(manifest?.cache).toStrictEqual(operation.cache);
      expect(manifest?.rateLimit).toStrictEqual(operation.rateLimit);
      expect(manifest?.requestArrayLimits).toStrictEqual(operation.requestArrayLimits);
      expect(manifest?.maximumBatchSize).toBe(operation.maximumBatchSize);
      expect(
        Object.keys(operation.cache.extensions).every((name) => allowedCacheExtensions.has(name)),
      ).toBe(true);
    }

    expect(manifestById.get('GetStatus')).toMatchObject({
      cache: {
        extensions: {
          'x-cache-age': 30,
          'x-cache-mode': 'ttl-based',
          'x-client-cache-ttl': 30,
          'x-server-cache-mode': 'ttl-based',
          'x-server-cache-ttl': 30,
        },
      },
      conditionalRequestValidators: ['if-modified-since', 'if-none-match'],
      rateLimit: { group: 'status', kind: 'declared', maximumTokens: 600, window: '15m' },
    });
    expect(manifestById.get('GetAlliances')?.rateLimit).toStrictEqual({ kind: 'legacy-only' });
    expect(manifestById.get('PostUniverseNames')).toMatchObject({
      maximumBatchSize: 1000,
      requestArrayLimits: [{ location: 'body', maximumItems: 1000, path: [] }],
    });
    expect(manifestById.get('PostCharactersCharacterIdContacts')).toMatchObject({
      maximumBatchSize: null,
      requestArrayLimits: [
        { location: 'body', maximumItems: 100, path: [] },
        { location: 'query', maximumItems: 63, path: ['label_ids'] },
      ],
    });
  });
});

async function readNormalizedModel(): Promise<NormalizedOpenApiModel> {
  const value: unknown = JSON.parse(
    await readFile(new URL('../openapi/generated/normalized-model.json', import.meta.url), 'utf8'),
  );
  if (value === null || typeof value !== 'object' || !('operations' in value)) {
    throw new TypeError('Invalid committed normalized model');
  }
  // The committed generator output is checked structurally above and exercised operation-by-operation.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return value as NormalizedOpenApiModel;
}

async function readProvenance(): Promise<{ compatibilityDate: string; sha256: string }> {
  const value: unknown = JSON.parse(
    await readFile(new URL('../openapi/generated/provenance.json', import.meta.url), 'utf8'),
  );
  if (
    value === null ||
    typeof value !== 'object' ||
    !('compatibilityDate' in value) ||
    typeof value.compatibilityDate !== 'string' ||
    !('sha256' in value) ||
    typeof value.sha256 !== 'string'
  ) {
    throw new TypeError('Invalid committed provenance');
  }
  return { compatibilityDate: value.compatibilityDate, sha256: value.sha256 };
}

function assertFrozenJsonValue(value: unknown, path: string, ancestors: WeakSet<object>): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return;
  }
  if (typeof value !== 'object') {
    throw new TypeError(`Non-JSON value at ${path}: ${typeof value}`);
  }
  if (ancestors.has(value)) {
    throw new TypeError(`Cyclic manifest value at ${path}`);
  }
  if (!Object.isFrozen(value)) {
    throw new TypeError(`Mutable manifest value at ${path}`);
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== Array.prototype) {
    throw new TypeError(`Non-plain manifest value at ${path}`);
  }

  ancestors.add(value);
  if (Array.isArray(value)) {
    assertFrozenJsonArray(value, path, ancestors);
    ancestors.delete(value);
    return;
  }
  assertFrozenJsonProperties(
    Reflect.ownKeys(value),
    (key) => Object.getOwnPropertyDescriptor(value, key),
    path,
    ancestors,
  );
  ancestors.delete(value);
}

function assertFrozenJsonProperties(
  keys: readonly PropertyKey[],
  descriptorFor: (key: PropertyKey) => PropertyDescriptor | undefined,
  path: string,
  ancestors: WeakSet<object>,
): void {
  for (const key of keys) {
    if (typeof key !== 'string') {
      throw new TypeError(`Symbol manifest key at ${path}`);
    }
    const normalizedKey = key.replaceAll(/[^A-Za-z]/gu, '').toLowerCase();
    if (forbiddenCredentialKeys.has(normalizedKey)) {
      throw new TypeError(`Credential-bearing manifest key at ${path}.${key}`);
    }
    const descriptor = descriptorFor(key);
    if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
      throw new TypeError(`Non-data manifest property at ${path}.${key}`);
    }
    assertFrozenJsonValue(descriptor.value, `${path}.${key}`, ancestors);
  }
}

function assertFrozenJsonArray(value: unknown[], path: string, ancestors: WeakSet<object>): void {
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') {
      continue;
    }
    if (typeof key !== 'string' || !/^(?:0|[1-9]\d*)$/u.test(key)) {
      throw new TypeError(`Non-index manifest array key at ${path}`);
    }
  }
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) {
      throw new TypeError(`Sparse manifest array at ${path}`);
    }
    assertFrozenJsonValue(value[index], `${path}.${index}`, ancestors);
  }
}

function reversed<Value>(values: readonly Value[]): Value[] {
  const result: Value[] = [];
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value !== undefined) {
      result.push(value);
    }
  }
  return result;
}
