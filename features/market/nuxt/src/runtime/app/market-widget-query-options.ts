import { definePlatformPublicQueryOptions } from '@eve-space/platform-module-nuxt/runtime'
import { marketGraphQLKey } from './market-query-options'

export const marketWidgetQueryOptions = <Result>(
  operation: 'MarketWidgetData' | 'MarketWidgetLibrary' | 'MarketWidgetDefinitions',
  selectors: readonly (string | number | null)[],
  enabled: boolean,
  query: ({ signal }: { signal: AbortSignal }) => Promise<Result>,
) =>
  definePlatformPublicQueryOptions(() => ({
    key: ['public', ...marketGraphQLKey(operation, selectors)],
    enabled,
    staleTime: 30000,
    retry: 0,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    esiPersistence: { kind: 'public-esi' },
    query,
  }))(undefined)
