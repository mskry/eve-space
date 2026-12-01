import type { TooltipComponentOption } from 'echarts/components'

type TooltipFormatter = Exclude<NonNullable<TooltipComponentOption['formatter']>, string>
type MarketWidgetTooltipEntry = Pick<
  Exclude<Parameters<TooltipFormatter>[0], readonly unknown[]>,
  'dataIndex'
>

export interface MarketWidgetChartPoint {
  readonly date: string
  readonly value: string | null
  readonly high?: string | null
  readonly low?: string | null
  readonly volume?: string | null
  readonly orders?: string | null
}
export interface MarketWidgetChartColors {
  readonly text: string
  readonly muted: string
  readonly primary: string
  readonly border: string
  readonly surface: string
  readonly bars?: string
}
export interface MarketWidgetChartOptions {
  /** Exact baseline string; parsed only to position the mark line. */
  readonly baseline?: { readonly label: string; readonly value: string } | null
  /** Initial zoom window in dates; the slider still reaches the full range. */
  readonly window?: number
}
const groupDigits = (value: string) => {
  const [integer = '', fraction] = value.split('.')
  return `${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`
}
/** Contiguous runs of unknown dates, labelled as gaps rather than drawn as zero. */
export const marketWidgetUnknownRanges = (points: readonly MarketWidgetChartPoint[]) => {
  const ranges: { start: string; end: string; count: number }[] = []
  points.forEach((point, index) => {
    if (point.value !== null) return
    const last = ranges.at(-1)
    if (last && points[index - 1]?.value === null) {
      last.end = point.date
      last.count++
    } else ranges.push({ start: point.date, end: point.date, count: 1 })
  })
  return ranges
}
const tooltipText = (point: MarketWidgetChartPoint | undefined) => {
  if (!point) return ''
  if (point.value === null) return `${point.date} · completed UTC date\nUnknown: no trades reported`
  return [
    `${point.date} · completed UTC date`,
    `Average ${point.value}`,
    point.high != null && point.low != null ? `High / low ${point.high} / ${point.low}` : '',
    point.volume != null ? `Units ${groupDigits(point.volume)}` : '',
    point.orders != null ? `Orders ${groupDigits(point.orders)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}
const chartAxes = (
  dates: readonly string[],
  grids: readonly number[],
  colors: MarketWidgetChartColors,
) => {
  const axisLabel = { color: colors.muted }
  const split = grids.length > 1
  return {
    xAxis: grids.map((gridIndex) => ({
      type: 'category' as const,
      gridIndex,
      data: [...dates],
      axisLabel: gridIndex === 0 && split ? { show: false } : axisLabel,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: colors.border } },
    })),
    yAxis: grids.map((gridIndex) => ({
      type: 'value' as const,
      gridIndex,
      scale: gridIndex === 0,
      splitNumber: gridIndex === 0 ? 3 : 1,
      axisLabel: gridIndex === 0 ? axisLabel : { show: false },
      splitLine: { lineStyle: { color: colors.border } },
    })),
  }
}
const baselineMarkLine = (
  colors: MarketWidgetChartColors,
  baseline: MarketWidgetChartOptions['baseline'],
) =>
  baseline
    ? {
        silent: true,
        symbol: 'none',
        lineStyle: { color: colors.text, opacity: 0.6, type: 'dashed' as const },
        label: { color: colors.text, formatter: baseline.label, position: 'insideEndTop' as const },
        data: [{ yAxis: Number(baseline.value) }],
      }
    : undefined
export const marketWidgetChartOption = (
  points: readonly MarketWidgetChartPoint[],
  colors: MarketWidgetChartColors,
  options: MarketWidgetChartOptions = {},
) => {
  const dates = points.map((point) => point.date)
  const hasVolume = points.some((point) => point.volume != null)
  const window = options.window ?? 90
  const startValue = dates.length > window ? dates[dates.length - window] : undefined
  const grids = hasVolume ? [0, 1] : [0]
  return {
    animation: false,
    backgroundColor: 'transparent',
    color: [colors.primary],
    aria: { enabled: true },
    grid: hasVolume
      ? [
          { left: 64, right: 16, top: 12, height: '52%' },
          { left: 64, right: 16, bottom: 64, height: '18%' },
        ]
      : [{ left: 64, right: 16, top: 12, bottom: 64 }],
    ...chartAxes(dates, grids, colors),
    dataZoom: [
      { type: 'inside' as const, xAxisIndex: grids, startValue },
      {
        type: 'slider' as const,
        xAxisIndex: grids,
        startValue,
        height: 22,
        bottom: 8,
        borderColor: colors.border,
        fillerColor: colors.border,
        handleStyle: { color: colors.primary, borderColor: colors.primary },
        dataBackground: { lineStyle: { color: colors.muted }, areaStyle: { opacity: 0 } },
        textStyle: { color: colors.muted },
      },
    ],
    tooltip: {
      trigger: 'axis' as const,
      renderMode: 'richText' as const,
      backgroundColor: colors.surface,
      borderColor: colors.border,
      textStyle: { color: colors.text },
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      formatter: (parameters: MarketWidgetTooltipEntry | readonly MarketWidgetTooltipEntry[]) => {
        const entry = Array.isArray(parameters) ? parameters[0] : parameters
        return tooltipText(points[entry?.dataIndex ?? -1])
      },
    },
    series: [
      {
        type: 'line' as const,
        name: 'Daily average',
        connectNulls: false,
        showSymbol: false,
        lineStyle: { width: 1.8 },
        data: points.map((point) => (point.value === null ? null : Number(point.value))),
        markLine: baselineMarkLine(colors, options.baseline),
        markArea: {
          silent: true,
          itemStyle: {
            color: colors.border,
            borderColor: colors.muted,
            borderType: 'dashed' as const,
          },
          label: { color: colors.text, formatter: 'No data', position: 'insideTop' as const },
          data: marketWidgetUnknownRanges(points).map((range) => [
            { xAxis: range.start },
            { xAxis: range.end },
          ]),
        },
      },
      ...(hasVolume
        ? [
            {
              type: 'bar' as const,
              name: 'Traded units',
              xAxisIndex: 1,
              yAxisIndex: 1,
              itemStyle: { color: colors.bars ?? colors.border },
              data: points.map((point) => (point.volume == null ? null : Number(point.volume))),
            },
          ]
        : []),
    ],
  }
}
