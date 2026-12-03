const rateFormat = new Intl.NumberFormat('zh-TW', { maximumSignificantDigits: 8 });

export function formatRate(value) {
  if (value == null) return '—';
  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude < 1e-5 || magnitude >= 1e10)) return value.toExponential(5);
  return rateFormat.format(value);
}
