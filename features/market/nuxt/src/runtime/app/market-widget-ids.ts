export const parseMarketWidgetId = (value: string) => {
  if (!/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new TypeError('Use positive published IDs.')
  return Number(value)
}
