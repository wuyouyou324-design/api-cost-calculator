import type { ModelDef, Rates } from '../data/models';

export interface Workload {
  /** 每次請求的總輸入 tokens（含快取命中部分） */
  inputTokens: number;
  /** 每次請求的輸出 tokens（含推理／思考 tokens） */
  outputTokens: number;
  /** 輸入中命中快取的比例 0–100 */
  cacheHitPct: number;
  requestsPerDay: number;
  daysPerMonth: number;
}

export interface Options {
  /** Batch API（非同步）−50%，僅適用支援的供應商 */
  batch: boolean;
  /** DeepSeek 尖峰時段（true）或離峰（false） */
  deepseekPeak: boolean;
  /** Gemini Flash 採 2027-01-01 起原價（true）或目前限時優惠（false） */
  geminiFuture: boolean;
}

export interface CostResult {
  /** 套用所有條件後的有效單價（USD / 1M tokens） */
  rates: Rates;
  tier: 'standard' | 'long';
  batchApplied: boolean;
  timeBand?: 'peak' | 'offpeak';
  promoState?: 'promo' | 'future';
  /** 每次請求成本（USD） */
  freshInputCost: number;
  cachedInputCost: number;
  outputCost: number;
  perRequest: number;
  perDay: number;
  perMonth: number;
  /** 有效混合單價（USD / 1M 總 tokens） */
  blendedPerMillion: number;
  freshTokens: number;
  cachedTokens: number;
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export function sanitizeWorkload(w: Workload): Workload {
  return {
    inputTokens: clamp(Math.round(w.inputTokens), 0, 100_000_000),
    outputTokens: clamp(Math.round(w.outputTokens), 0, 100_000_000),
    cacheHitPct: clamp(w.cacheHitPct, 0, 100),
    requestsPerDay: clamp(Math.round(w.requestsPerDay), 0, 1_000_000_000),
    daysPerMonth: clamp(Math.round(w.daysPerMonth), 1, 31),
  };
}

/** 依用量與選項決定有效費率 */
export function effectiveRates(m: ModelDef, w: Workload, o: Options): {
  rates: Rates;
  tier: 'standard' | 'long';
  batchApplied: boolean;
  timeBand?: 'peak' | 'offpeak';
  promoState?: 'promo' | 'future';
} {
  let rates: Rates = m.rates;
  let timeBand: 'peak' | 'offpeak' | undefined;
  let promoState: 'promo' | 'future' | undefined;

  if (m.timeOfDay) {
    timeBand = o.deepseekPeak ? 'peak' : 'offpeak';
    rates = o.deepseekPeak ? m.timeOfDay.peak : m.timeOfDay.offPeak;
  } else if (m.promo) {
    promoState = o.geminiFuture ? 'future' : 'promo';
    rates = o.geminiFuture ? m.promo.future : m.rates;
  }

  let tier: 'standard' | 'long' = 'standard';
  if (m.longContext) {
    const { threshold, op } = m.longContext;
    const hit = op === 'gt' ? w.inputTokens > threshold : w.inputTokens >= threshold;
    if (hit) {
      tier = 'long';
      rates = m.longContext.rates;
    }
  }

  const batchApplied = o.batch && m.batch;
  if (batchApplied) {
    rates = { input: rates.input * 0.5, output: rates.output * 0.5, cached: rates.cached * 0.5 };
  }
  return { rates, tier, batchApplied, timeBand, promoState };
}

export function computeCost(m: ModelDef, rawW: Workload, o: Options): CostResult {
  const w = sanitizeWorkload(rawW);
  const { rates, tier, batchApplied, timeBand, promoState } = effectiveRates(m, w, o);

  const cachedTokens = Math.round(w.inputTokens * (w.cacheHitPct / 100));
  const freshTokens = w.inputTokens - cachedTokens;

  const freshInputCost = (freshTokens / 1e6) * rates.input;
  const cachedInputCost = (cachedTokens / 1e6) * rates.cached;
  const outputCost = (w.outputTokens / 1e6) * rates.output;
  const perRequest = freshInputCost + cachedInputCost + outputCost;
  const perDay = perRequest * w.requestsPerDay;
  const perMonth = perDay * w.daysPerMonth;
  const totalTokens = w.inputTokens + w.outputTokens;
  const blendedPerMillion = totalTokens > 0 ? perRequest / (totalTokens / 1e6) : 0;

  return {
    rates, tier, batchApplied, timeBand, promoState,
    freshInputCost, cachedInputCost, outputCost,
    perRequest, perDay, perMonth, blendedPerMillion,
    freshTokens, cachedTokens,
  };
}

export interface ComparisonRow {
  model: ModelDef;
  result: CostResult;
}

export function compareAll(models: ModelDef[], w: Workload, o: Options): ComparisonRow[] {
  return models
    .map((model) => ({ model, result: computeCost(model, w, o) }))
    .sort((a, b) => a.result.perMonth - b.result.perMonth);
}

/** 快取帶來的每月節省（相對 0% 快取） */
export function cacheSavingsPerMonth(m: ModelDef, w: Workload, o: Options): number {
  if (w.cacheHitPct <= 0) return 0;
  const withCache = computeCost(m, w, o).perMonth;
  const without = computeCost(m, { ...w, cacheHitPct: 0 }, o).perMonth;
  return Math.max(0, without - withCache);
}
