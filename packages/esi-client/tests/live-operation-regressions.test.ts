import { describe, expect, test, vi } from 'vitest';

import { EsiHttpError } from '../src/client/errors.js';
import { createUniverseClient } from '../src/generated/domains/universe.js';

const postUniverseNamesCharacter90666561Fixture = {
  error: { error: 'Ensure all IDs are valid before resolving' },
  ids: [90_666_561],
} as const;

describe('live ESI operation regressions', () => {
  test('PostUniverseNames preserves the structured 90666561 live 404 error', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(postUniverseNamesCharacter90666561Fixture.error, { status: 404 }),
    );
    const client = createUniverseClient({ fetch });

    const error = await client
      .resolveNames({ body: [...postUniverseNamesCharacter90666561Fixture.ids] })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(EsiHttpError);
    expect(error).toMatchObject({
      body: postUniverseNamesCharacter90666561Fixture.error,
      bodyFormat: 'json',
      bodyTruncated: false,
      code: 'ESI_HTTP_ERROR',
      operationId: 'PostUniverseNames',
      status: 404,
    });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
