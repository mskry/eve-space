import type { MarketWidgetHealthReads } from './widget-health-persistence.js'
import type { MarketWidgetConfigurationReads } from './widget-persistence.js'
import type { MarketBookReads } from './persistence.js'
import type { MarketIntelligenceReads } from './intelligence-read-persistence.js'
import { globalPlexMarketRegionId, plexMarketTypeId } from './market-bounds.js'
import { readMarketBookState } from './book-reads.js'
import { readMarketIntelligenceCoverage } from './intelligence-reads.js'

type HealthReads = MarketWidgetHealthReads &
  MarketWidgetConfigurationReads &
  Pick<
    MarketBookReads,
    'listMarketProfiles' | 'readMarketObservation' | 'readMarketReplacementStatus'
  > &
  Pick<MarketIntelligenceReads, 'readMarketIntelligenceCoverage'>
const bookTypeIds = (
  profile: Awaited<ReturnType<HealthReads['listMarketProfiles']>>[number],
  presets: Awaited<ReturnType<HealthReads['listMarketWidgetPresets']>>,
) => {
  const configured = presets.flatMap((preset) =>
    preset.definition.enabled &&
    preset.definition.profileId === profile.profileId &&
    preset.definition.kind !== 'ranked-report'
      ? [preset.definition.parameters.typeId]
      : [],
  )
  const types = [...new Set([...profile.watchedTypeIds, ...configured])]
  if (types.length) return types
  return [profile.regionId === globalPlexMarketRegionId ? plexMarketTypeId : 34]
}
export const readMarketWidgetHealth = async (persistence: HealthReads) => {
  const profiles = await persistence.listMarketProfiles({ enabledOnly: false })
  const presets = await persistence.listMarketWidgetPresets({ enabledOnly: false })
  return Promise.all(
    profiles.map(async (profile) => ({
      profile,
      presets: presets.filter((preset) => preset.definition.profileId === profile.profileId),
      books: await Promise.all(
        bookTypeIds(profile, presets).map(async (typeId) => ({
          typeId,
          state: await readMarketBookState(persistence, profile.profileId, typeId),
        })),
      ),
      coverage: profile.enabled
        ? await readMarketIntelligenceCoverage(persistence, { profileId: profile.profileId })
        : null,
      materializations: await persistence.readMarketWidgetHealth({ profileId: profile.profileId }),
    })),
  )
}
