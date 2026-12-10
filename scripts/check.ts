// 計算邏輯 sanity check：node 端執行 `npm run check`
import { MODELS, modelById } from '../src/data/models';
import { computeCost, compareAll, type Options, type Workload } from '../src/lib/calc';

const std: Options = { batch: false, deepseekPeak: true, geminiFuture: false };
const w = (input: number, output: number, cache = 0, req = 1, days = 30): Workload => ({
  inputTokens: input, outputTokens: output, cacheHitPct: cache, requestsPerDay: req, daysPerMonth: days,
});

let passed = 0;
function eq(label: string, actual: number, expected: number, eps = 1e-9): void {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`✗ ${label}: got ${actual}, expected ${expected}`);
  }
  passed++;
  console.log(`✓ ${label}`);
}

// 基本單價
eq('Sonnet 5.5：1M 輸入 = $2', computeCost(modelById('claude-sonnet-5-5'), w(1e6, 0), std).perRequest, 2);
eq('GPT-6.2 Sol：1M 輸出 = $10', computeCost(modelById('gpt-6.2-sol'), w(0, 1e6), std).perRequest, 10);

// Batch −50%
eq('Batch：Sonnet 5.5 1M 輸入 = $1', computeCost(modelById('claude-sonnet-5-5'), w(1e6, 0), { ...std, batch: true }).perRequest, 1);
eq('Batch 不支援（Grok 4.7）仍原價', computeCost(modelById('grok-4.7'), w(1e6, 0), { ...std, batch: true }).perRequest, 2 * 2); // 1M ≥ 200K → 長上下文 $4

// 長上下文門檻
eq('Grok 4.7：199,999 輸入仍短上下文', computeCost(modelById('grok-4.7'), w(199_999, 0), std).rates.input, 2);
eq('Grok 4.7：200,000 輸入觸發長上下文（gte）', computeCost(modelById('grok-4.7'), w(200_000, 0), std).rates.input, 4);
eq('Haiku 5.5：100,000 輸入仍短上下文', computeCost(modelById('claude-haiku-5-5'), w(100_000, 0), std).rates.input, 0.1);
eq('Haiku 5.5：100,001 輸入觸發長上下文（gt）', computeCost(modelById('claude-haiku-5-5'), w(100_001, 0), std).rates.input, 0.5);
eq('GPT-6.2 Sol：272,001 輸入 → 輸入 ×2 輸出 ×1.5', computeCost(modelById('gpt-6.2-sol'), w(272_001, 1e6), std).perRequest, (272_001 / 1e6) * 4 + 15);

// 快取
eq('Sonnet 5.5：50% 快取 1M 輸入 = 0.5×2 + 0.5×0.1', computeCost(modelById('claude-sonnet-5-5'), w(1e6, 0, 50), std).perRequest, 1.05);
eq('Fable 5.2：100% 快取 1M 輸入 = $0.20', computeCost(modelById('claude-fable-5-2'), w(1e6, 0, 100), std).perRequest, 0.2);

// DeepSeek 尖峰／離峰
eq('DeepSeek Flash 離峰 1M 輸出 = $0.60', computeCost(modelById('deepseek-flash'), w(0, 1e6), { ...std, deepseekPeak: false }).perRequest, 0.6);
eq('DeepSeek Flash 尖峰 1M 輸出 = $1.20', computeCost(modelById('deepseek-flash'), w(0, 1e6), std).perRequest, 1.2);
eq('DeepSeek V4 Pro 離峰 1M 輸入（miss）= $0.66', computeCost(modelById('deepseek-v4-pro'), w(1e6, 0), { ...std, deepseekPeak: false }).perRequest, 0.66);

// Gemini 限時優惠／2027 原價
eq('Gemini 3.8 Flash 優惠價 1M 輸入 = $0.75', computeCost(modelById('gemini-3.8-flash'), w(1e6, 0), std).perRequest, 0.75);
eq('Gemini 3.8 Flash 2027 原價 1M 輸入 = $1.50', computeCost(modelById('gemini-3.8-flash'), w(1e6, 0), { ...std, geminiFuture: true }).perRequest, 1.5);

// 月度彙總
eq('每月 = 每次 × 每日請求 × 天數', computeCost(modelById('gpt-5-nano'), w(1000, 500, 0, 2000, 30), std).perMonth, ((1000 / 1e6) * 0.05 + (500 / 1e6) * 0.4) * 2000 * 30);

// 比較排序
const rows = compareAll(MODELS, w(1500, 400, 60, 2000, 30), std);
eq('比較表依月成本遞增', rows.every((r, i) => i === 0 || rows[i - 1].result.perMonth <= r.result.perMonth) ? 1 : 0, 1);
eq('模型總數 = 26', MODELS.length, 26);

console.log(`\n全部通過：${passed} 項檢查 ✅`);
