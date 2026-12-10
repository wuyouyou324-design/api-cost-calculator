// ============================================================
// 模型定價資料（USD / 1M tokens）
// 查核日期：2026-12-09，全部取自各供應商「官方」定價頁：
//   OpenAI    https://developers.openai.com/api/docs/pricing
//   Anthropic https://platform.claude.com/docs/en/about-claude/pricing
//   Google    https://ai.google.dev/gemini-api/docs/pricing
//   xAI       https://docs.grok.com/developers/pricing
//   DeepSeek  https://api-docs.deepseek.com/quick_start/pricing
// 僅收錄文字生成模型（Standard 方案）；音訊／圖像／影片模型不在此計算器範圍。
// ============================================================

export type ProviderId = 'openai' | 'anthropic' | 'google' | 'xai' | 'deepseek';

export interface Provider {
  id: ProviderId;
  name: string;
  color: string;
  pricingUrl: string;
}

/** 每 1M tokens 的單價（USD） */
export interface Rates {
  input: number;
  output: number;
  /** 快取命中（讀取）單價 */
  cached: number;
}

export interface LongContextTier {
  /** 門檻（以每次請求的總輸入 tokens 計，含快取部分） */
  threshold: number;
  /** gt：超過門檻才套用；gte：達到門檻即套用 */
  op: 'gt' | 'gte';
  rates: Rates;
}

export interface Promo {
  until: string;
  /** 優惠結束後（2027-01-01 起）的費率 */
  future: Rates;
}

export interface ModelDef {
  id: string;
  provider: ProviderId;
  name: string;
  /** 官方 API model id（若已確認） */
  apiId?: string;
  tag?: string;
  isNew?: boolean;
  /** 標準（短上下文）費率；DeepSeek 以此存尖峰價 */
  rates: Rates;
  longContext?: LongContextTier;
  /** 是否支援 Batch API（非同步，輸入輸出皆 −50%） */
  batch: boolean;
  /** DeepSeek 尖峰／離峰定價 */
  timeOfDay?: { peak: Rates; offPeak: Rates };
  /** Gemini Flash 限時優惠 */
  promo?: Promo;
  contextWindow?: number;
  notes?: string[];
}

export const DATA_DATE = '2026-12-09';

export const PROVIDERS: Provider[] = [
  { id: 'openai', name: 'OpenAI', color: '#10a37f', pricingUrl: 'https://developers.openai.com/api/docs/pricing' },
  { id: 'anthropic', name: 'Anthropic', color: '#d97757', pricingUrl: 'https://platform.claude.com/docs/en/about-claude/pricing' },
  { id: 'google', name: 'Google', color: '#4f8ef7', pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing' },
  { id: 'xai', name: 'xAI', color: '#c3ced9', pricingUrl: 'https://docs.grok.com/developers/pricing' },
  { id: 'deepseek', name: 'DeepSeek', color: '#6c8cff', pricingUrl: 'https://api-docs.deepseek.com/quick_start/pricing' },
];

export const providerById = (id: ProviderId): Provider =>
  PROVIDERS.find((p) => p.id === id)!;

const OPENAI_LONG_NOTE = '輸入 >272K：輸入／快取 ×2、輸出 ×1.5（整段請求）';
const ANTHROPIC_TOKENIZER_NOTE = 'Claude 4.7+ 新 tokenizer：同文字約多 30% tokens';

export const MODELS: ModelDef[] = [
  // ---------------- OpenAI（Standard；Batch −50%） ----------------
  {
    id: 'gpt-6.2-astra', provider: 'openai', name: 'GPT-6.2 Astra', apiId: 'gpt-6.2-astra',
    tag: '旗艦・最強推理', isNew: true,
    rates: { input: 8, output: 40, cached: 0.4 },
    longContext: { threshold: 272_000, op: 'gt', rates: { input: 16, output: 60, cached: 0.8 } },
    batch: true, notes: [OPENAI_LONG_NOTE],
  },
  {
    id: 'gpt-6.2-sol', provider: 'openai', name: 'GPT-6.2 Sol', apiId: 'gpt-6.2-sol',
    tag: '效能／價格平衡', isNew: true,
    rates: { input: 2, output: 10, cached: 0.1 },
    longContext: { threshold: 272_000, op: 'gt', rates: { input: 4, output: 15, cached: 0.2 } },
    batch: true, contextWindow: 1_050_000, notes: [OPENAI_LONG_NOTE, '1.05M 上下文'],
  },
  {
    id: 'gpt-6.1-terra', provider: 'openai', name: 'GPT-6.1 Terra', apiId: 'gpt-6.1-terra',
    tag: '輕量快速',
    rates: { input: 1, output: 5, cached: 0.05 },
    longContext: { threshold: 272_000, op: 'gt', rates: { input: 2, output: 7.5, cached: 0.1 } },
    batch: true, notes: [OPENAI_LONG_NOTE],
  },
  {
    id: 'gpt-6-luna', provider: 'openai', name: 'GPT-6 Luna', apiId: 'gpt-6-luna',
    tag: '大量低成本',
    rates: { input: 0.1, output: 0.5, cached: 0.01 },
    longContext: { threshold: 272_000, op: 'gt', rates: { input: 0.2, output: 0.75, cached: 0.02 } },
    batch: true, notes: [OPENAI_LONG_NOTE],
  },
  {
    id: 'gpt-6-astra', provider: 'openai', name: 'GPT-6 Astra', apiId: 'gpt-6-astra',
    tag: '上一代旗艦',
    rates: { input: 10, output: 50, cached: 1 },
    longContext: { threshold: 272_000, op: 'gt', rates: { input: 20, output: 75, cached: 2 } },
    batch: true, notes: [OPENAI_LONG_NOTE],
  },
  {
    id: 'gpt-5.2', provider: 'openai', name: 'GPT-5.2', apiId: 'gpt-5.2',
    tag: '上一代主力',
    rates: { input: 1.75, output: 14, cached: 0.175 },
    batch: true,
  },
  {
    id: 'gpt-5-mini', provider: 'openai', name: 'GPT-5 mini', apiId: 'gpt-5-mini',
    tag: '上一代輕量',
    rates: { input: 0.25, output: 2, cached: 0.025 },
    batch: true,
  },
  {
    id: 'gpt-5-nano', provider: 'openai', name: 'GPT-5 nano', apiId: 'gpt-5-nano',
    tag: '上一代極低成本',
    rates: { input: 0.05, output: 0.4, cached: 0.005 },
    batch: true,
  },

  // ---------------- Anthropic（Batch −50%） ----------------
  {
    id: 'claude-fable-5-2', provider: 'anthropic', name: 'Claude Fable 5.2',
    tag: '旗艦・深度推理／長程 Agent', isNew: true,
    rates: { input: 8, output: 40, cached: 0.2 },
    batch: true, notes: [ANTHROPIC_TOKENIZER_NOTE, '快取寫入：5m 1.25×／1h 2×'],
  },
  {
    id: 'claude-opus-5-5', provider: 'anthropic', name: 'Claude Opus 5.5',
    tag: '長程 Agent 編程／知識工作', isNew: true,
    rates: { input: 4, output: 20, cached: 0.2 },
    batch: true, notes: [ANTHROPIC_TOKENIZER_NOTE],
  },
  {
    id: 'claude-sonnet-5-5', provider: 'anthropic', name: 'Claude Sonnet 5.5',
    tag: '速度 × 智能最佳平衡', isNew: true,
    rates: { input: 2, output: 10, cached: 0.1 },
    batch: true, notes: [ANTHROPIC_TOKENIZER_NOTE],
  },
  {
    id: 'claude-haiku-5-5', provider: 'anthropic', name: 'Claude Haiku 5.5',
    tag: '高量低延遲', isNew: true,
    rates: { input: 0.1, output: 0.5, cached: 0.01 },
    longContext: { threshold: 100_000, op: 'gt', rates: { input: 0.5, output: 2.5, cached: 0.05 } },
    batch: true, notes: ['輸入 >100K：$0.50／$2.50（快取 $0.05）', ANTHROPIC_TOKENIZER_NOTE],
  },
  {
    id: 'claude-opus-4-5', provider: 'anthropic', name: 'Claude Opus 4.5',
    tag: '上一代旗艦',
    rates: { input: 5, output: 25, cached: 0.5 },
    batch: true,
  },
  {
    id: 'claude-sonnet-4-5', provider: 'anthropic', name: 'Claude Sonnet 4.5',
    tag: '上一代主力',
    rates: { input: 3, output: 15, cached: 0.3 },
    batch: true,
  },
  {
    id: 'claude-haiku-4-5', provider: 'anthropic', name: 'Claude Haiku 4.5',
    tag: '上一代輕量',
    rates: { input: 1, output: 5, cached: 0.1 },
    batch: true,
  },

  // ---------------- Google（Batch −50%；思考 token 計入輸出） ----------------
  {
    id: 'gemini-4-carbon', provider: 'google', name: 'Gemini 4 Carbon', apiId: 'gemini-4-carbon',
    tag: '最強推理', isNew: true,
    rates: { input: 4, output: 20, cached: 0.2 },
    batch: true, contextWindow: 1_000_000, notes: ['1M 上下文', '僅隱式快取', '思考 tokens 以輸出價計'],
  },
  {
    id: 'gemini-4-neon', provider: 'google', name: 'Gemini 4 Neon', apiId: 'gemini-4-neon',
    tag: '前沿智能・快速', isNew: true,
    rates: { input: 3, output: 15, cached: 0.15 },
    batch: true, contextWindow: 1_000_000, notes: ['1M 上下文', '僅隱式快取'],
  },
  {
    id: 'gemini-4-hydrogen', provider: 'google', name: 'Gemini 4 Hydrogen', apiId: 'gemini-4-hydrogen',
    tag: '日常編程／Agent', isNew: true,
    rates: { input: 1.5, output: 7.5, cached: 0.075 },
    batch: true, contextWindow: 1_000_000, notes: ['1M 上下文', '僅隱式快取'],
  },
  {
    id: 'gemini-3.8-flash', provider: 'google', name: 'Gemini 3.8 Flash', apiId: 'gemini-3.8-flash',
    tag: '最智能 Flash', isNew: true,
    rates: { input: 0.75, output: 3.75, cached: 0.075 },
    promo: { until: '2026-12-31', future: { input: 1.5, output: 7.5, cached: 0.15 } },
    batch: true, notes: ['限時優惠至 2026-12-31；2027-01-01 起 $1.50／$7.50'],
  },
  {
    id: 'gemini-3.6-flash', provider: 'google', name: 'Gemini 3.6 Flash', apiId: 'gemini-3.6-flash',
    tag: '上一代 Flash',
    rates: { input: 0.75, output: 3.75, cached: 0.075 },
    promo: { until: '2026-12-31', future: { input: 1.5, output: 7.5, cached: 0.15 } },
    batch: true, notes: ['限時優惠至 2026-12-31；2027-01-01 起 $1.50／$7.50'],
  },
  {
    id: 'gemini-3.5-flash-lite', provider: 'google', name: 'Gemini 3.5 Flash-Lite', apiId: 'gemini-3.5-flash-lite',
    tag: '極低成本・高量任務',
    rates: { input: 0.3, output: 2.5, cached: 0.03 },
    batch: true, notes: ['快取儲存費 $1／1M tokens／小時 另計'],
  },

  // ---------------- xAI（長上下文 ≥200K 整段請求加倍） ----------------
  {
    id: 'grok-4.7', provider: 'xai', name: 'Grok 4.7', apiId: 'grok-4.7',
    tag: '旗艦・可調推理', isNew: true,
    rates: { input: 2, output: 6, cached: 0.5 },
    longContext: { threshold: 200_000, op: 'gte', rates: { input: 4, output: 12, cached: 1 } },
    batch: false, contextWindow: 500_000, notes: ['500K 上下文', '輸入 ≥200K：整段請求以長上下文價計'],
  },
  {
    id: 'grok-4.5', provider: 'xai', name: 'Grok 4.5', apiId: 'grok-4.5',
    tag: '上一代旗艦',
    rates: { input: 2, output: 6, cached: 0.3 },
    longContext: { threshold: 200_000, op: 'gte', rates: { input: 4, output: 12, cached: 0.6 } },
    batch: false, contextWindow: 500_000, notes: ['500K 上下文', '輸入 ≥200K：長上下文價'],
  },
  {
    id: 'grok-4.3', provider: 'xai', name: 'Grok 4.3', apiId: 'grok-4.3',
    tag: '高 CP 值',
    rates: { input: 1.25, output: 2.5, cached: 0.2 },
    longContext: { threshold: 200_000, op: 'gte', rates: { input: 2.5, output: 5, cached: 0.4 } },
    batch: false, contextWindow: 1_000_000, notes: ['1M 上下文', '輸入 ≥200K：長上下文價'],
  },

  // ---------------- DeepSeek（尖峰／離峰；離峰＝尖峰半價） ----------------
  {
    id: 'deepseek-flash', provider: 'deepseek', name: 'DeepSeek V4.1 Flash', apiId: 'deepseek-flash',
    tag: '1M 上下文・支援視覺', isNew: true,
    rates: { input: 0.3, output: 1.2, cached: 0.006 },
    timeOfDay: {
      peak: { input: 0.3, output: 1.2, cached: 0.006 },
      offPeak: { input: 0.15, output: 0.6, cached: 0.003 },
    },
    batch: false, contextWindow: 1_000_000,
    notes: ['1M 上下文／最大輸出 384K', '離峰＝尖峰半價（詳見假設說明）'],
  },
  {
    id: 'deepseek-v4-pro', provider: 'deepseek', name: 'DeepSeek V4 Pro', apiId: 'deepseek-v4-pro',
    tag: '旗艦推理', isNew: true,
    rates: { input: 1.32, output: 3.96, cached: 0.044 },
    timeOfDay: {
      peak: { input: 1.32, output: 3.96, cached: 0.044 },
      offPeak: { input: 0.66, output: 1.98, cached: 0.022 },
    },
    batch: false, contextWindow: 1_000_000,
    notes: ['1M 上下文／最大輸出 384K', '離峰＝尖峰半價'],
  },
];

export const modelById = (id: string): ModelDef => MODELS.find((m) => m.id === id)!;
