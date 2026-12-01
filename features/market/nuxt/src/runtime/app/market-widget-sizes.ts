/** Stored layout spans (1–4) and the 12-column widths they render at. */
export const marketWidgetSizes = [
  { span: 1, columns: 4, label: 'Compact' },
  { span: 2, columns: 6, label: 'Medium' },
  { span: 3, columns: 8, label: 'Wide' },
  { span: 4, columns: 12, label: 'Full' },
] as const
export const marketWidgetColumns = (span: number) =>
  marketWidgetSizes.find((size) => size.span === span)?.columns ?? 6
export const marketWidgetSpan = (columns: number) =>
  marketWidgetSizes.find((size) => size.columns === columns)?.span ?? 2
export const marketWidgetSizeLabel = (columns: number) => {
  const size = marketWidgetSizes.find((value) => value.columns === columns)
  return size ? `${size.label}, ${size.columns} columns` : `${columns} columns`
}
export const marketWidgetKindLabel = (kind: string) =>
  ({ 'ranked-report': 'Ranked report', 'item-watch': 'Item watch', 'order-book': 'Order book' })[
    kind
  ] ?? kind
