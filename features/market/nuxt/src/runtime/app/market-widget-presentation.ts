import type { MarketWidgetResult, MarketWidgetBook } from './market-widget-adapters'
import type { MarketWidgetEntry } from './market-widget-layout'
import type { MarketWidgetChartPoint } from './market-widget-chart'
import type { MarketOrderPageFieldsFragment } from './market-graphql'

export const formatMarketWidgetDecimal = (value: string | null | undefined) => {
  if (value == null) return '—'
  const [integer, fraction] = value.split('.')
  const negative = integer!.startsWith('-')
  const digits = negative ? integer!.slice(1) : integer!
  const groups: string[] = []
  for (let end = digits.length; end > 0; end -= 3)
    groups.unshift(digits.slice(Math.max(0, end - 3), end))
  return `${negative ? '-' : ''}${groups.join(',')}${fraction ? '.' + fraction : ''}`
}
export const compareMarketWidgetDecimal = (left: string | null, right: string | null) => {
  if (left === right) return 0
  if (left === null) return 1
  if (right === null) return -1
  const leftParts = left.split('.'),
    rightParts = right.split('.')
  const places = Math.max(leftParts[1]?.length ?? 0, rightParts[1]?.length ?? 0)
  const scalar = (parts: string[]) =>
    BigInt(parts[0]!.replace('-', '') + (parts[1] ?? '').padEnd(places, '0')) *
    (parts[0]!.startsWith('-') ? -1n : 1n)
  const first = scalar(leftParts),
    second = scalar(rightParts)
  if (first === second) return 0
  return first < second ? -1 : 1
}
export const marketWidgetRows = (result: MarketWidgetResult, entry: MarketWidgetEntry) => {
  const rows = result.result?.rows ?? []
  const filtered = rows.filter(
    (row) =>
      row.name.toLocaleLowerCase().includes(entry.text.toLocaleLowerCase()) &&
      (!entry.groupIds.length || entry.groupIds.includes(row.groupId)),
  )
  const metric = [
    result.definition?.parameters.sort,
    ...(result.definition?.parameters.availableColumns ?? []),
  ].find((column) => column === entry.sort)
  return filtered.toSorted((left, right) => {
    if (!metric || !(metric in left.metrics) || !(metric in right.metrics))
      return left.name.localeCompare(right.name)
    const a = left.metrics[metric].value,
      b = right.metrics[metric].value
    if (a === null || b === null) return compareMarketWidgetDecimal(a, b)
    return (
      compareMarketWidgetDecimal(a, b) * (entry.direction === 'ASC' ? 1 : -1) ||
      left.typeId.localeCompare(right.typeId)
    )
  })
}
export const marketWidgetHistoryPoints = (
  days: readonly {
    readonly date: string
    readonly averageIsk: string
    readonly highIsk?: string
    readonly lowIsk?: string
    readonly volume?: string
    readonly orderCount?: string
  }[],
): readonly MarketWidgetChartPoint[] => {
  if (!days.length) return []
  const byDate = new Map(days.map((day) => [day.date, day]))
  const start = Math.min(...days.map((day) => Date.parse(day.date)))
  const end = Math.max(...days.map((day) => Date.parse(day.date)))
  const points: MarketWidgetChartPoint[] = []
  for (let time = start; time <= end && points.length < 1000; time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10)
    const day = byDate.get(date)
    points.push(
      day && day.volume !== undefined
        ? {
            date,
            value: day.averageIsk,
            high: day.highIsk ?? null,
            low: day.lowIsk ?? null,
            volume: day.volume,
            orders: day.orderCount ?? null,
          }
        : { date, value: day?.averageIsk ?? null },
    )
  }
  return points
}
export const marketWidgetBookMoved = (book: MarketWidgetBook, now: number, refreshSeconds = 60) =>
  Boolean(
    book.observation && now - Date.parse(book.observation.validatedAt) > refreshSeconds * 3000,
  )
export const acceptMarketWidgetBookPages = (
  book: MarketWidgetBook,
  sell: MarketOrderPageFieldsFragment | null,
  buy: MarketOrderPageFieldsFragment | null,
) => {
  const observationId = book.observation?.observationId
  if (
    !observationId ||
    !sell ||
    !buy ||
    book.summary?.observationId !== observationId ||
    sell.observationId !== observationId ||
    buy.observationId !== observationId ||
    sell.profileRevision !== book.profileRevision ||
    buy.profileRevision !== book.profileRevision ||
    sell.observation.profileId !== book.profileId ||
    buy.observation.profileId !== book.profileId
  )
    throw new Error('The complete book replacement is unavailable')
  return { book, sell, buy }
}
export const marketWidgetDepthPercent = (units: string, total: string) => {
  const maximum = BigInt(total)
  return maximum > 0n ? Math.min(100, Number((BigInt(units) * 10000n) / maximum) / 100) : 0
}
export const marketWidgetBuyRange = (range: string) => {
  if (range === 'station') return 'This station only'
  if (range === 'solarsystem') return 'Anywhere in this solar system'
  if (range === 'region') return 'Anywhere in this region'
  return `Within ${range} jumps`
}
export const marketWidgetShortPlace = (name: string | null, id: string) =>
  name?.split(' - ')[0] ?? `Location ${id}`

export type MarketWidgetMetricUnit = 'isk' | 'percent' | 'ratio' | 'units' | 'days' | 'orders'
export interface MarketWidgetMetricMeta {
  readonly label: string
  readonly short: string
  readonly group: string
  readonly unit: MarketWidgetMetricUnit
  readonly tone: 'change' | 'underprice' | 'spike' | 'supply' | 'none'
}
const metricTable = {
  underpriceMonthPercent: {
    label: 'Lowest ask vs 30-date baseline',
    short: 'vs 30 dates',
    group: 'Underpricing',
    unit: 'percent',
    tone: 'underprice',
  },
  underpriceYearPercent: {
    label: 'Lowest ask vs 365-date baseline',
    short: 'vs 365 dates',
    group: 'Underpricing',
    unit: 'percent',
    tone: 'underprice',
  },
  weekPriceChangePercent: {
    label: '7-date price change',
    short: '7d change',
    group: 'Price movement',
    unit: 'percent',
    tone: 'change',
  },
  monthPriceChangePercent: {
    label: '30-date price change',
    short: '30d change',
    group: 'Price movement',
    unit: 'percent',
    tone: 'change',
  },
  quarterPriceChangePercent: {
    label: '90-date price change',
    short: '90d change',
    group: 'Price movement',
    unit: 'percent',
    tone: 'change',
  },
  yearPriceChangePercent: {
    label: '365-date price change',
    short: '365d change',
    group: 'Price movement',
    unit: 'percent',
    tone: 'change',
  },
  anchorTradedValueIsk: {
    label: 'Yesterday’s traded value',
    short: 'Traded yesterday',
    group: 'Trading activity',
    unit: 'isk',
    tone: 'none',
  },
  weekTradedValueIsk: {
    label: '7-date traded value',
    short: 'Traded 7 dates',
    group: 'Trading activity',
    unit: 'isk',
    tone: 'none',
  },
  averageDailyValueIsk: {
    label: 'Average daily value',
    short: 'Avg daily value',
    group: 'Trading activity',
    unit: 'isk',
    tone: 'none',
  },
  averageDailyOrders: {
    label: 'Average daily orders',
    short: 'Avg daily orders',
    group: 'Trading activity',
    unit: 'orders',
    tone: 'none',
  },
  anchorVolumeSpike: {
    label: 'Yesterday vs yearly volume',
    short: 'Volume vs year',
    group: 'Volume spikes',
    unit: 'ratio',
    tone: 'spike',
  },
  weekVolumeSpike: {
    label: '7-date vs yearly volume',
    short: '7d volume vs year',
    group: 'Volume spikes',
    unit: 'ratio',
    tone: 'spike',
  },
  bestBidIsk: {
    label: 'Best bid',
    short: 'Best bid',
    group: 'Prices and spread',
    unit: 'isk',
    tone: 'none',
  },
  bestAskIsk: {
    label: 'Best ask',
    short: 'Lowest ask',
    group: 'Prices and spread',
    unit: 'isk',
    tone: 'none',
  },
  spreadIsk: {
    label: 'Spread ISK',
    short: 'Spread',
    group: 'Prices and spread',
    unit: 'isk',
    tone: 'none',
  },
  spreadPercent: {
    label: 'Spread %',
    short: 'Spread %',
    group: 'Prices and spread',
    unit: 'percent',
    tone: 'none',
  },
  baselineWeekIsk: {
    label: '7-date baseline',
    short: 'Baseline 7',
    group: 'Baselines',
    unit: 'isk',
    tone: 'none',
  },
  baselineMonthIsk: {
    label: '30-date baseline',
    short: 'Baseline 30',
    group: 'Baselines',
    unit: 'isk',
    tone: 'none',
  },
  baselineYearIsk: {
    label: '365-date baseline',
    short: 'Baseline 365',
    group: 'Baselines',
    unit: 'isk',
    tone: 'none',
  },
  sellDepth: {
    label: 'Sell depth',
    short: 'Sell depth',
    group: 'Supply',
    unit: 'units',
    tone: 'none',
  },
  sellDepth5Percent: {
    label: 'Sell depth within 5%',
    short: 'Depth 5%',
    group: 'Supply',
    unit: 'units',
    tone: 'none',
  },
  sellDepth10Percent: {
    label: 'Sell depth within 10%',
    short: 'Depth 10%',
    group: 'Supply',
    unit: 'units',
    tone: 'none',
  },
  daysSupply: {
    label: 'Days of supply',
    short: 'Days supply',
    group: 'Supply',
    unit: 'days',
    tone: 'supply',
  },
  daysSupply10Percent: {
    label: 'Days of supply within 10%',
    short: 'Days supply 10%',
    group: 'Supply',
    unit: 'days',
    tone: 'supply',
  },
} satisfies Record<string, MarketWidgetMetricMeta>
const metricMeta = new Map<string, MarketWidgetMetricMeta>(Object.entries(metricTable))
export const marketWidgetMetricInfo = (id: string) => metricMeta.get(id)
export const marketWidgetMetricLabel = (id: string, short = true) =>
  (short ? metricMeta.get(id)?.short : metricMeta.get(id)?.label) ?? id

const splitDecimal = (value: string) => {
  const negative = value.startsWith('-')
  const [integer = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.')
  return { negative, integer: integer.replace(/^0+(?=\d)/, ''), fraction }
}
/** Rounds a decimal string half-up to `places` digits without converting it to a Number. */
export const roundMarketWidgetDecimal = (value: string, places: number) => {
  const { negative, integer, fraction } = splitDecimal(value)
  const padded = fraction.padEnd(places + 1, '0')
  let scaled = BigInt(integer + padded.slice(0, places))
  if (Number(padded[places]) >= 5) scaled += 1n
  const digits = scaled.toString().padStart(places + 1, '0')
  const whole = places ? digits.slice(0, -places) : digits
  const rounded = places ? `${whole}.${digits.slice(-places)}` : whole
  return negative && /[1-9]/.test(rounded) ? `-${rounded}` : rounded
}
const suffixes = ['', 'K', 'M', 'B', 'T', 'Q'] as const
/** Short cell form (“2.36B”); the exact grouped string belongs in a title or detail. */
export const compactMarketWidgetDecimal = (value: string | null | undefined, places = 2) => {
  if (value == null) return '—'
  const { negative, integer, fraction } = splitDecimal(value)
  const tier = Math.min(suffixes.length - 1, Math.floor((integer.length - 1) / 3))
  if (tier === 0) return formatMarketWidgetDecimal(roundMarketWidgetDecimal(value, places))
  const lead = integer.length - tier * 3
  const shifted = `${integer.slice(0, lead)}.${integer.slice(lead)}${fraction}`
  let rounded = roundMarketWidgetDecimal(shifted, lead >= 3 ? 1 : 2)
  let suffix = suffixes[tier]!
  if (rounded.split('.')[0]!.length > 3 && tier < suffixes.length - 1) {
    const [whole = '', part = ''] = rounded.split('.')
    rounded = roundMarketWidgetDecimal(`${whole.slice(0, -3)}.${whole.slice(-3)}${part}`, 2)
    suffix = suffixes[tier + 1]!
  }
  return `${negative ? '−' : ''}${rounded}${suffix}`
}
const signed = (value: string) => {
  if (value.startsWith('-')) return `−${value.slice(1)}`
  return /[1-9]/.test(value) ? `+${value}` : value
}
export const formatMarketWidgetMetric = (id: string, value: string | null | undefined) => {
  if (value == null) return '—'
  const unit = metricMeta.get(id)?.unit
  if (unit === 'percent') {
    const rounded = roundMarketWidgetDecimal(value, 2)
    return `${metricMeta.get(id)?.tone === 'none' ? rounded : signed(rounded)}%`
  }
  if (unit === 'ratio') return `×${roundMarketWidgetDecimal(value, 1)}`
  if (unit === 'days') return roundMarketWidgetDecimal(value, 1)
  return compactMarketWidgetDecimal(value)
}
export const formatMarketWidgetExact = (id: string, value: string | null | undefined) => {
  if (value == null) return undefined
  const unit = metricMeta.get(id)?.unit
  const exact = formatMarketWidgetDecimal(value)
  if (unit === 'isk') return `${exact} ISK`
  if (unit === 'units') return `${exact} units`
  if (unit === 'percent') return `${exact}%`
  if (unit === 'days') return `${exact} days`
  return exact
}
type MarketWidgetTone = 'good' | 'bad' | 'neutral' | 'muted'
const decimalSign = (value: string) => {
  if (!/[1-9]/.test(value)) return 0
  return value.startsWith('-') ? -1 : 1
}
/** Direction of a metric for color: `good` reads teal, `bad` orange. Never hue alone; the sign is printed too. */
export const marketWidgetMetricTone = (
  id: string,
  value: string | null | undefined,
): MarketWidgetTone => {
  if (value == null) return 'muted'
  const tone = metricMeta.get(id)?.tone
  if (tone === 'spike') return compareMarketWidgetDecimal(value, '1') > 0 ? 'bad' : 'neutral'
  if (tone !== 'change' && tone !== 'underprice') return 'neutral'
  const sign = decimalSign(value)
  if (sign === 0) return 'neutral'
  // A rising price change is good; a positive underprice (dearer than baseline) is not.
  return sign > 0 === (tone === 'change') ? 'good' : 'bad'
}
const nullReasons = new Map<string, readonly [string, string]>(
  Object.entries({
    NO_OBSERVATIONS: ['No trades', 'No completed date in this window has reported trades.'],
    SOURCE_UNAVAILABLE: ['Not collected', 'This market has not been collected for this item yet.'],
    NO_ANCHOR: [
      'No trades yesterday',
      'Yesterday has no reported trades, so there is no anchor value.',
    ],
    ZERO_DENOMINATOR: [
      'No baseline',
      'The comparison value is zero, so a ratio cannot be computed.',
    ],
    NO_BOOK: ['No order book', 'No complete order book is available for this item.'],
    NO_ASK: ['No sell orders', 'Nobody is selling this item in the current book.'],
    NO_BID: ['No buy orders', 'Nobody is buying this item in the current book.'],
  } satisfies Record<string, readonly [string, string]>),
)
export interface MarketWidgetMetricEvidence {
  readonly value: string | null
  readonly nullReason: string | null
  readonly observedDays: number | null
  readonly windowDays: number | null
  readonly complete: boolean | null
}
/** Plain wording for a metric without a value. Unknown data is never presented as zero. */
export const marketWidgetUnavailable = (metric: MarketWidgetMetricEvidence) => {
  const partial =
    metric.complete === false && metric.observedDays !== null && metric.windowDays !== null
  if (metric.nullReason === 'NO_OBSERVATIONS' && partial)
    return {
      label: 'Incomplete',
      detail: `Only ${metric.observedDays} of ${metric.windowDays} completed dates have reported trades. Dates without reports are unknown, not zero.`,
    }
  const known = metric.nullReason ? nullReasons.get(metric.nullReason) : undefined
  if (known) return { label: known[0], detail: known[1] }
  if (metric.nullReason)
    return { label: metric.nullReason, detail: `Unavailable: ${metric.nullReason}.` }
  return { label: 'Unknown', detail: 'This value is unknown.' }
}
/** “361/365” badge when a value exists but its window is only partly observed. */
export const marketWidgetPartialWindow = (metric: MarketWidgetMetricEvidence) =>
  metric.value !== null &&
  metric.complete === false &&
  metric.observedDays !== null &&
  metric.windowDays !== null
    ? `${metric.observedDays}/${metric.windowDays}`
    : null
export const marketWidgetAge = (iso: string | null | undefined, now: number) => {
  if (!iso || !now) return null
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h ${minutes % 60 ? `${minutes % 60} m ` : ''}ago`
  return `${Math.floor(hours / 24)} days ago`
}
/** Running share of `total` reached at each row, so shaded bars show depth up to that price. */
export const marketWidgetCumulativeDepth = (units: readonly string[], total: string) => {
  let running = 0n
  return units.map((value) => {
    running += BigInt(value)
    return marketWidgetDepthPercent(running.toString(), total)
  })
}
export const marketWidgetUtcDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const scaledDecimal = (value: string, places: number) => {
  const { negative, integer, fraction } = splitDecimal(value)
  const scaled = BigInt(integer + fraction.padEnd(places, '0').slice(0, places))
  return negative ? -scaled : scaled
}
const unscaledDecimal = (value: bigint, places: number) => {
  const negative = value < 0n
  const digits = (negative ? -value : value).toString().padStart(places + 1, '0')
  return `${negative ? '-' : ''}${digits.slice(0, -places) || '0'}.${digits.slice(-places)}`
}
/** Ask minus bid and its share of the ask, computed on scaled integers. */
export const marketWidgetSpread = (bid: string | null, ask: string | null) => {
  if (bid === null || ask === null) return null
  const places = 6
  const askScaled = scaledDecimal(ask, places)
  const difference = askScaled - scaledDecimal(bid, places)
  return {
    isk: roundMarketWidgetDecimal(unscaledDecimal(difference, places), 2),
    percent:
      askScaled === 0n ? null : unscaledDecimal((difference * 100n * 10n ** 6n) / askScaled, 6),
  }
}
