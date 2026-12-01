import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Migration } from './migration-validation.js'

const migrationsDirectory = fileURLToPath(new URL('../../migrations/', import.meta.url))
const migrationNamePattern = /^\d{3}_[a-z0-9_]+\.sql$/
const sha256Pattern = /^[0-9a-f]{64}$/
const initialManifestLength = 1
const initialTailSequence = 1
const initialManifestSha256 = '8ea247ed3f0f99633c9778959dd56b38b219adb6bb2f7f2be0876ce01d6d73b1'
const acceptedManifestLength = 22
const acceptedManifestSha256 = '0eab482bfc0ddaec5518fe5136337f6e112ec036b64ea58ec9e0bd74c89df333'

export interface CoreMigrationIdentity {
  readonly name: string
  readonly sha256: string
}

export interface LoadedCoreMigration extends Migration {
  readonly sha256: string
}

export const activeCoreMigrationManifest = defineManifest(`
001_baseline.sql 7338ed545fe1c01087091667ae378e682405f673a9a30503165dfa7239b36c35
002_module_sections.sql 2ef3153d0b0b9fb528bddb79846e671f1dca0a2e1c611e0fd5530f1958866a06
003_reviewer_disclosure_acceptance.sql ec92c55f34ef0736269b00e2b9bbc77633f92760443b6c740f5102c116b94e71
004_managed_member_lifecycles.sql 12677ea8e410d43f731be1528eff0f72f0db4804c5ee14d8e18a94eea2a39955
005_sensitive_access_audit.sql 7b9f010c388a0d156a866ecc5920d9916d4722ff21f59c6e8d9c321cc4b05c19
006_platform_resource_purge_work.sql 9db7150e5368513816fc000937b62245fc753968cdf1d5674ac462dd3688c761
007_permission_bundle_ownership.sql 4b5bb72428043fafeeb002a94646eb2689d92c8572a975e91356588787b79f3b
008_multi_character_authority_sources.sql 599f6c9aeb36b38ebcda1a8317a852c1457e777bfab74dbef309c4e25a7b9bc6
009_corporation_role_observations.sql 4d47190019e8124b704e8387f4ad82b19b004dbde3c98ae3148b536470d9eb7d
010_rule_managed_organization_groups.sql 392f555216b3603b1150f44f9fdc2b95c3de42e9d13d2d9a989f67d9f1618148
011_rule_managed_organization_audit.sql 2e9e3a984956a62ce23741f23aea797ed3bede589e7d937f0a85863991c9266f
012_alliance_executor_observations.sql d8c3472ea1c614de9ca117d156f43942e3c0e46b98f2ee68976683abed4bc6ca
013_rule_audit_permission_identities.sql c7c687a0a4933a0a03aa8aca0610e5cc19e567b04cc320190683ee565c86aba6
014_sensitive_access_audit_context.sql f60cde47ed13e3ebd2a7d6fff659cb5215bdffc928503776db35de66ca8c28f8
015_pending_character_tokens.sql df92f674381efdcaff2b4e1f2c28a174aa24fb2741951ead0dabc1de89f625b3
016_oauth_lifecycle_intents.sql f6c04435a1508e7a88ef0c6fe1cb92d8acef171f46d29afddb2fbb8e0302b10b
017_platform_resource_expiry.sql 022cb1bcc8e2766aa57f478fabd2b0304e7f7273ee7ce7fa302a20ef894ff8fc
018_current_observation_audit.sql 663750bf4eda2e226e12afaf6671ba80f0aeeb5cafa2ef0f67c0cf39ad8d89af
019_market_group_icon.sql 2b1cd7be615d42293c26b613f041d19a8dc54271dbf4adfa72240c1fd36a8f41
020_sde_solar_system_region.sql f935fcb56a586cf9660f50e7807a848b31cd0c0cc4bae63c8988759b06605b8a
021_inventory_access_audit.sql e52457f012f7b15f4550b39c42db78ac48dfa07c4280ac672e47a149c64b68c8
022_module_configuration_audit.sql e7c8a432e04b3ca9507d75f91061d80d365037521d10d6b9f9211798cd48cbd4
`)

export const latestCoreMigrationName = activeCoreMigrationManifest.at(-1)!.name

export async function loadCoreMigrations(
  directory: string = migrationsDirectory,
  manifest: readonly CoreMigrationIdentity[] = activeCoreMigrationManifest,
): Promise<LoadedCoreMigration[]> {
  assertCoreMigrationManifest(manifest)
  const diskNames = (await readdir(directory)).filter((name) => name.endsWith('.sql'))
  assertCoreMigrationInventory(manifest, diskNames)

  return Promise.all(
    manifest.map(async ({ name, sha256 }) => {
      const contents = await readFile(`${directory}/${name}`)
      assertCoreMigrationContent({ name, sha256 }, contents)
      return { name, sha256, sql: contents.toString('utf8') }
    }),
  )
}

export function assertCoreMigrationInventory(
  manifest: readonly CoreMigrationIdentity[],
  diskNames: readonly string[],
) {
  const expectedNames = new Set(manifest.map(({ name }) => name))
  const missing = manifest.find(({ name }) => !diskNames.includes(name))
  if (missing) {
    throw new Error(`Core migration manifest is missing file ${missing.name}`)
  }
  const extra = diskNames.find((name) => !expectedNames.has(name))
  if (extra) {
    throw new Error(`Core migration file is absent from manifest: ${extra}`)
  }
}

export function assertCoreMigrationContent(
  migration: CoreMigrationIdentity,
  contents: Uint8Array | string,
) {
  if (migrationSha256(contents) !== migration.sha256) {
    throw new Error(`Core migration content identity mismatch: ${migration.name}`)
  }
}

export function assertCoreMigrationManifest(manifest: readonly CoreMigrationIdentity[]) {
  const names = new Set<string>()
  for (const entry of manifest) {
    if (!migrationNamePattern.test(entry.name)) {
      throw new Error(`Invalid core migration manifest name: ${entry.name}`)
    }
    if (!sha256Pattern.test(entry.sha256)) {
      throw new Error(`Invalid core migration content identity: ${entry.name}`)
    }
    if (names.has(entry.name)) {
      throw new Error(`Duplicate core migration manifest name: ${entry.name}`)
    }
    names.add(entry.name)
  }

  const initialManifest = manifest.slice(0, initialManifestLength)
  if (manifestSha256(initialManifest) !== initialManifestSha256) {
    throw new Error('Core migrations must preserve the reviewed canonical order')
  }

  let previousSequence = initialTailSequence
  for (const entry of manifest.slice(initialManifestLength)) {
    const sequence = Number(entry.name.slice(0, 3))
    if (sequence <= previousSequence) {
      throw new Error(
        `Core migration must append a unique sequence after ${previousSequence}: ${entry.name}`,
      )
    }
    previousSequence = sequence
  }

  if (
    manifest.length !== acceptedManifestLength ||
    manifestSha256(manifest) !== acceptedManifestSha256
  ) {
    throw new Error('Core migration manifest must match the accepted frozen inventory')
  }
}

export function migrationSha256(contents: Uint8Array | string) {
  return createHash('sha256').update(contents).digest('hex')
}

function defineManifest(source: string): readonly CoreMigrationIdentity[] {
  return source
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [name, sha256] = line.split(' ')
      return { name: name!, sha256: sha256! }
    })
}

function manifestSha256(manifest: readonly CoreMigrationIdentity[]) {
  return migrationSha256(manifest.map(({ name, sha256 }) => `${name}:${sha256}`).join('\n'))
}
