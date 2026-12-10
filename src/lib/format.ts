export type CurrencyId = 'USD' | 'CNY' | 'TWD';

export interface Currency {
  id: CurrencyId;
  symbol: string;
  label: string;
  /** 相對 USD 的參考匯率（可自訂，非即時） */
  defaultRate: number;
}

export const CURRENCIES: Currency[] = [
  { id: 'USD', symbol: '$', label: 'USD 美元', defaultRate: 1 },
  { id: 'CNY', symbol: '¥', label: 'CNY 人民幣', defaultRate: 7.1 },
  { id: 'TWD', symbol: 'NT$', label: 'TWD 新台幣', defaultRate: 31.5 },
];

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}:${max}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: min, maximumFractionDigits: max });
    nfCache.set(key, f);
  }
  return f;
}

export function fmtInt(v: number): string {
  return nf(0, 0).format(Math.round(v));
}

/** token 數量的精簡顯示：1.2M / 340K / 800 */
export function fmtTokens(v: number): string {
  if (v >= 1e6) return `${nf(0, 2).format(v / 1e6)}M`;
  if (v >= 1e3) return `${nf(0, 1).format(v / 1e3)}K`;
  return fmtInt(v);
}

/** 金額顯示：依數量級自動調整小數位 */
export function fmtMoney(usd: number, symbol: string, rate: number): string {
  const v = usd * rate;
  const a = Math.abs(v);
  let digits: number;
  if (a >= 100) digits = 2;
  else if (a >= 1) digits = 2;
  else if (a >= 0.01) digits = 4;
  else if (a > 0) digits = 6;
  else digits = 2;
  return `${symbol}${nf(digits, digits).format(v)}`;
}

/** 單價顯示（$/1M）：0.10 → 0.10、0.075 → 0.075、0.006 → 0.006 */
export function fmtRate(usdPerMillion: number, symbol: string, rate: number): string {
  const v = usdPerMillion * rate;
  const a = Math.abs(v);
  const digits = a >= 0.1 ? 2 : a >= 0.001 ? 3 : 4;
  return `${symbol}${nf(digits, digits).format(v)}`;
}

export function fmtPct(v: number): string {
  return `${nf(0, 1).format(v)}%`;
}
