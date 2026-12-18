const intFormatter = new Intl.NumberFormat('es-UY', { maximumFractionDigits: 0 });

/** 3450 → "3.450" */
export function formatInt(n: number): string {
  return intFormatter.format(Math.round(n));
}

/** 3450 → "3.450 m" */
export function formatMeters(m: number): string {
  return `${formatInt(m)} m`;
}

/**
 * 0.0734 → "7,3 %", 0.31 → "31 %", 0.004 → "0,4 %".
 * Trunca (no redondea) para que el número mostrado nunca cruce el umbral del
 * nivel: 11,96 % se muestra "11,9 %" (¡Algo brilla!) y no "12 %" (que sería Piedra nomás).
 */
export function formatShare(share: number): string {
  const pct = share * 100;
  if (pct <= 0) return '0 %';
  if (pct < 0.1) return '< 0,1 %';
  const digits = pct < 20 ? 1 : 0;
  const f = 10 ** digits;
  const truncated = Math.floor(pct * f + 1e-6) / f;
  return `${truncated.toLocaleString('es-UY', { maximumFractionDigits: digits, minimumFractionDigits: 0 })} %`;
}

/** ms → "05:12:33" */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}
