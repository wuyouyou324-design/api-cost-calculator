import './style.css';
import {
  DATA_DATE, MODELS, PROVIDERS, modelById, providerById,
  type ModelDef, type ProviderId,
} from './data/models';
import {
  cacheSavingsPerMonth, compareAll, computeCost, sanitizeWorkload,
  type Options, type Workload,
} from './lib/calc';
import {
  CURRENCIES, fmtInt, fmtMoney, fmtPct, fmtRate, fmtTokens,
  type Currency, type CurrencyId,
} from './lib/format';

// ---------------- state ----------------

interface Preset {
  id: string; name: string;
  inputTokens: number; cacheHitPct: number; outputTokens: number; requestsPerDay: number;
}

const PRESETS: Preset[] = [
  { id: 'chat', name: '客服聊天', inputTokens: 1500, cacheHitPct: 60, outputTokens: 400, requestsPerDay: 2000 },
  { id: 'rag', name: 'RAG 文件問答', inputTokens: 12000, cacheHitPct: 30, outputTokens: 800, requestsPerDay: 500 },
  { id: 'agent', name: '程式碼 Agent', inputTokens: 30000, cacheHitPct: 70, outputTokens: 4000, requestsPerDay: 300 },
  { id: 'classify', name: '大量分類', inputTokens: 800, cacheHitPct: 0, outputTokens: 50, requestsPerDay: 50000 },
  { id: 'longdoc', name: '長文件分析', inputTokens: 250000, cacheHitPct: 0, outputTokens: 2000, requestsPerDay: 20 },
  { id: 'enterprise', name: '企業高頻多工', inputTokens: 5000, cacheHitPct: 50, outputTokens: 1500, requestsPerDay: 15000 },
];

type SortKey = 'default' | 'input' | 'cached' | 'output';

const state = {
  modelId: 'claude-sonnet-5-5',
  compareModelId: 'gpt-6.2-sol',
  showCompare: true,
  workload: {
    inputTokens: 1500, outputTokens: 400, cacheHitPct: 60,
    requestsPerDay: 2000, daysPerMonth: 30,
  } as Workload,
  options: { batch: false, deepseekPeak: true, geminiFuture: false } as Options,
  currency: 'USD' as CurrencyId,
  fx: { CNY: 7.1, TWD: 31.5 } as Record<'CNY' | 'TWD', number>,
  filter: 'all' as ProviderId | 'all',
  sortKey: 'default' as SortKey,
  sortDir: 1,
  activePreset: 'chat' as string | null,
  modalModelId: null as string | null,
};

const cur = (): Currency => CURRENCIES.find((c) => c.id === state.currency)!;
const fxRate = (): number => (state.currency === 'USD' ? 1 : state.fx[state.currency]);
const money = (usd: number): string => fmtMoney(usd, cur().symbol, fxRate());
const rate = (usd: number): string => fmtRate(usd, cur().symbol, fxRate());

const el = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const n = document.getElementById(id);
  if (!n) throw new Error(`missing #${id}`);
  return n as T;
};
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------------- log sliders ----------------

const SLIDERS = {
  input: { min: 2, max: 6.1 },     // 100 → ~1.26M tokens
  output: { min: 1, max: 5.2 },    // 10 → ~158K tokens
  req: { min: 0, max: 6.5 },       // 1 → ~3.16M requests
} as const;

const toSlider = (v: number, cfg: { min: number; max: number }): number =>
  Math.min(cfg.max, Math.max(cfg.min, Math.log10(Math.max(v, 1))));
const fromSlider = (pos: number): number => Number(Math.pow(10, pos).toPrecision(3));

// ---------------- shell ----------------

function buildModelOptions(selectedId: string): string {
  return PROVIDERS.map((p) => {
    const opts = MODELS.filter((m) => m.provider === p.id)
      .map((m) => `<option value="${m.id}" ${m.id === selectedId ? 'selected' : ''}>${esc(m.name)} — $${m.rates.input}／$${m.rates.output}</option>`)
      .join('');
    return `<optgroup label="${esc(p.name)}">${opts}</optgroup>`;
  }).join('');
}

function buildShell(): void {
  el('app').innerHTML = `
  <div class="hero-banner">
    <div class="banner-glow" aria-hidden="true"></div>
    <div class="banner-content">
      <div class="banner-badge-row">
        <span class="date-badge">⚡ 官方定價查核 ${DATA_DATE}</span>
        <span class="badge b-blue">${MODELS.length} 個最新文字模型</span>
        <span class="badge b-green">支援快取與長上下文規則</span>
      </div>
      <h1 class="banner-title">AI API 成本計算器</h1>
      <p class="banner-sub">OpenAI · Anthropic Claude · Google Gemini · xAI Grok · DeepSeek 旗艦模型比較、每月預算規劃與長程算力成本推估</p>
    </div>
    <div class="banner-actions">
      <a class="btn ghost" href="#sources">📋 計算假設與來源</a>
      <button class="btn" id="banner-csv-btn" type="button">📥 匯出完整 CSV</button>
    </div>
  </div>

  <div class="grid-top">
    <div class="col-left">
      <section class="card">
        <h2><span class="step">1</span>設定用量<span class="h2-note">點選情境快速套用，或自由微調</span></h2>
        <div class="chips" id="preset-chips"></div>
        <div class="field">
          <label for="model-select">主模型選擇</label>
          <select id="model-select">${buildModelOptions(state.modelId)}</select>
        </div>
        <div class="field">
          <label for="in-input">每次請求・輸入 tokens<span class="val" id="input-val"></span></label>
          <input type="number" id="in-input" min="0" step="100" />
          <input type="range" id="sl-input" min="${SLIDERS.input.min}" max="${SLIDERS.input.max}" step="0.01" aria-label="輸入 tokens 滑桿" />
          <div class="range-caps"><span>100</span><span>對數刻度</span><span>~1.2M</span></div>
        </div>
        <div class="field">
          <label for="in-cache">輸入快取命中率<span class="val" id="cache-val"></span></label>
          <input type="range" id="in-cache" min="0" max="100" step="5" />
          <div class="hint">命中部分以「快取讀取」價計（約原價 1%–10%）；未含快取寫入溢價</div>
        </div>
        <div class="field">
          <label for="in-output">每次請求・輸出 tokens<span class="val" id="output-val"></span></label>
          <input type="number" id="in-output" min="0" step="50" />
          <input type="range" id="sl-output" min="${SLIDERS.output.min}" max="${SLIDERS.output.max}" step="0.01" aria-label="輸出 tokens 滑桿" />
          <div class="range-caps"><span>10</span><span>含推理／思考 tokens</span><span>~158K</span></div>
        </div>
        <div class="row-2">
          <div class="field">
            <label for="in-req">每日請求數</label>
            <input type="number" id="in-req" min="0" step="100" />
            <input type="range" id="sl-req" min="${SLIDERS.req.min}" max="${SLIDERS.req.max}" step="0.01" aria-label="每日請求數滑桿" />
          </div>
          <div class="field">
            <label for="in-days">每月天數</label>
            <input type="number" id="in-days" min="1" max="31" step="1" />
            <div class="hint">預設 30 天</div>
          </div>
        </div>
      </section>

      <section class="card">
        <h2><span class="step">2</span>進階計費與選項</h2>
        <div class="opt-row">
          <div>
            <div class="opt-label">Batch API（非同步）−50%</div>
            <div class="opt-sub" id="batch-hint">適用 OpenAI／Anthropic／Google；通常 24h 內完成</div>
          </div>
          <label class="switch"><input type="checkbox" id="opt-batch" /><span class="track"></span></label>
        </div>
        <div class="opt-row">
          <div>
            <div class="opt-label">DeepSeek 時段</div>
            <div class="opt-sub">離峰＝尖峰半價；尖峰：週一–五 09:00–12:00、14:00–18:00（北京時間）</div>
          </div>
          <div class="seg" id="seg-band">
            <button type="button" data-band="peak">尖峰</button>
            <button type="button" data-band="offpeak">離峰</button>
          </div>
        </div>
        <div class="opt-row">
          <div>
            <div class="opt-label">Gemini Flash 採 2027 原價</div>
            <div class="opt-sub">3.8／3.6 Flash 限時優惠至 2026-12-31，2027-01-01 起恢復 $1.50／$7.50</div>
          </div>
          <label class="switch"><input type="checkbox" id="opt-future" /><span class="track"></span></label>
        </div>
        <div class="opt-row">
          <div style="flex:1">
            <div class="opt-label">顯示幣別與匯率</div>
            <div class="rate-wrap">
              <select id="currency-select" style="width:150px">
                ${CURRENCIES.map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}
              </select>
              <span id="rate-wrap" class="rate-wrap hidden" style="margin-top:0">
                <span class="rate-note">1 USD =</span>
                <input type="number" id="in-rate" min="0.0001" step="0.1" />
                <span class="rate-note" id="rate-unit"></span>
              </span>
            </div>
            <div class="opt-sub" id="fx-note">匯率為可編輯參考值，非即時報價</div>
          </div>
        </div>
      </section>
    </div>

    <div class="col-right" style="display:grid;gap:20px;">
      <section class="card" id="result-card">
        <h2><span class="step">3</span>主模型估算結果與年度預算<span class="h2-note">USD 計價・含快取與長上下文規則</span></h2>
        <div id="result-body"></div>
      </section>

      <section class="card" id="compare-panel-card">
        <h2>
          <span class="step">4</span>雙模型對比分析
          <span class="h2-note"><label><input type="checkbox" id="chk-compare" checked /> 啟用對比</label></span>
        </h2>
        <div id="compare-panel-body"></div>
      </section>
    </div>
  </div>

  <section class="card" id="compare-card">
    <div class="compare-head">
      <h2>同用量・各模型每月成本比較（26 個最新模型排行）</h2>
      <div class="chips" id="filter-chips"></div>
      <button class="btn ghost btn-csv-main" type="button">📥 匯出完整 CSV</button>
    </div>
    <div class="chart" id="chart"></div>
    <div class="chart-note" id="chart-note"></div>
  </section>

  <section class="card" id="table-card">
    <h2>官方定價總表<span class="h2-note">Standard・短上下文・USD／1M tokens；點擊列可檢視詳情與設為主模型，點標題可排序</span></h2>
    <div class="table-wrap" id="table-wrap"></div>
  </section>

  <section class="card" id="sources">
    <h2>計算假設與資料來源</h2>
    <details class="assump-box" open>
      <summary>估算假設與限制（務必閱讀）</summary>
      <ul class="assump">
        <li><b>公式：</b>新輸入 × 輸入價 ＋ 快取輸入 × 快取讀取價 ＋ 輸出 × 輸出價（皆以每 1M tokens 計）。</li>
        <li><b>推理 tokens：</b>思考／推理 tokens 以輸出價計費，請計入「輸出 tokens」（Gemini 官方明定輸出價含 thinking tokens）。</li>
        <li><b>未含快取寫入溢價：</b>OpenAI 30 分鐘寫入 1.25×、12 小時 2.5×；Anthropic 5 分鐘 1.25×、1 小時 2×；Gemini 顯式快取另有儲存費。實際帳單會略高於本估算。</li>
        <li><b>長上下文：</b>總輸入（含快取）達門檻時整段請求改採長上下文價 — OpenAI &gt;272K（輸入／快取 ×2、輸出 ×1.5）；Grok ≥200K（×2）；Claude Haiku 5.5 &gt;100K（×5）。</li>
        <li><b>Batch −50%：</b>僅 OpenAI／Anthropic／Google 支援（非同步批次）；xAI、DeepSeek 未套用。</li>
        <li><b>DeepSeek 尖峰：</b>週一至週五 01:00–04:00、06:00–10:00 UTC（北京 09:00–12:00、14:00–18:00），中國法定假日除外；其餘時段離峰半價。</li>
        <li><b>Tokenizer 差異：</b>Claude 4.7 及更新模型採新 tokenizer，同一文字約多 30% tokens — 跨供應商比較時請納入考量。</li>
        <li><b>未含：</b>工具呼叫（網頁搜尋、程式執行等）、圖像／音訊 tokens、資料駐留加成（如 US 區域 +10%）、微調模型。</li>
        <li><b>匯率：</b>可編輯參考值，非即時。價格隨時可能調整，請以官方公告為準。</li>
      </ul>
    </details>
    <div class="src-grid">
      ${PROVIDERS.map((p) => `
        <div class="src-item">
          <span class="dot" style="background:${p.color}"></span>
          <span>${esc(p.name)}</span>
          <a href="${p.pricingUrl}" target="_blank" rel="noopener">官方定價頁 ↗</a>
        </div>`).join('')}
    </div>
  </section>

  <footer class="foot">
    本工具僅供預算估算，實際費用以各供應商帳單為準 · 定價查核日期 ${DATA_DATE}<br/>
    TypeScript + Vite 精美建置 · 無外部追蹤、高效離線運算
  </footer>

  <div id="modal-backdrop" class="modal-backdrop hidden"></div>
  <div id="modal-container" class="modal-container hidden"></div>
  <div id="toast" role="status"></div>`;
}

// ---------------- form sync ----------------

function syncForm(): void {
  const w = state.workload;
  el<HTMLSelectElement>('model-select').value = state.modelId;
  el<HTMLInputElement>('in-input').value = String(w.inputTokens);
  el<HTMLInputElement>('sl-input').value = String(toSlider(w.inputTokens, SLIDERS.input));
  el<HTMLInputElement>('in-output').value = String(w.outputTokens);
  el<HTMLInputElement>('sl-output').value = String(toSlider(w.outputTokens, SLIDERS.output));
  el<HTMLInputElement>('in-req').value = String(w.requestsPerDay);
  el<HTMLInputElement>('sl-req').value = String(toSlider(w.requestsPerDay, SLIDERS.req));
  el<HTMLInputElement>('in-days').value = String(w.daysPerMonth);
  el<HTMLInputElement>('in-cache').value = String(w.cacheHitPct);
  el('cache-val').textContent = fmtPct(w.cacheHitPct);
  el('input-val').textContent = fmtTokens(w.inputTokens);
  el('output-val').textContent = fmtTokens(w.outputTokens);
  el<HTMLInputElement>('opt-batch').checked = state.options.batch;
  el<HTMLInputElement>('opt-future').checked = state.options.geminiFuture;
  el<HTMLInputElement>('chk-compare').checked = state.showCompare;
  el<HTMLSelectElement>('currency-select').value = state.currency;
  document.querySelectorAll<HTMLButtonElement>('#seg-band button').forEach((b) => {
    b.classList.toggle('active', (b.dataset.band === 'peak') === state.options.deepseekPeak);
  });
  const nonUsd = state.currency !== 'USD';
  el('rate-wrap').classList.toggle('hidden', !nonUsd);
  if (nonUsd) {
    el<HTMLInputElement>('in-rate').value = String(state.fx[state.currency as 'CNY' | 'TWD']);
    el('rate-unit').textContent = state.currency;
  }
  renderPresetChips();
}

function renderPresetChips(): void {
  el('preset-chips').innerHTML = PRESETS.map((p) =>
    `<button type="button" class="chip ${state.activePreset === p.id ? 'active' : ''}" data-preset="${p.id}" title="輸入 ${fmtTokens(p.inputTokens)}／輸出 ${fmtTokens(p.outputTokens)}／快取 ${p.cacheHitPct}%／每日 ${fmtInt(p.requestsPerDay)} 次">${esc(p.name)}</button>`,
  ).join('');
}

// ---------------- result & compare panel ----------------

function renderResult(): void {
  const m = modelById(state.modelId);
  const p = providerById(m.provider);
  const w = sanitizeWorkload(state.workload);
  const o = state.options;
  const r = computeCost(m, w, o);
  const monthlyReq = w.requestsPerDay * w.daysPerMonth;
  const totalPerReq = w.inputTokens + w.outputTokens;

  const badges: string[] = [];
  if (r.tier === 'long' && m.longContext) {
    const t = `${m.longContext.op === 'gt' ? '>' : '≥'}${fmtTokens(m.longContext.threshold)}`;
    badges.push(`<span class="badge b-amber">長上下文費率（輸入 ${t}）</span>`);
  }
  if (r.batchApplied) badges.push('<span class="badge b-green">Batch −50%</span>');
  if (o.batch && !m.batch) badges.push('<span class="badge b-red">不支援 Batch</span>');
  if (r.timeBand === 'peak') badges.push('<span class="badge b-blue">尖峰價</span>');
  if (r.timeBand === 'offpeak') badges.push('<span class="badge b-green">離峰半價</span>');
  if (r.promoState === 'promo') badges.push(`<span class="badge b-amber">優惠至 ${m.promo!.until}</span>`);
  if (r.promoState === 'future') badges.push('<span class="badge b-blue">2027 原價</span>');

  const share = (v: number): number => (r.perRequest > 0 ? (v / r.perRequest) * 100 : 0);
  const monthly = (perReq: number): number => perReq * monthlyReq;

  const insights: string[] = [];
  const savings = cacheSavingsPerMonth(m, w, o);
  if (savings > 0.005) {
    insights.push(`<div class="insight">💡 快取命中 ${fmtPct(w.cacheHitPct)}，每月約省下 <b>${money(savings)}</b>（相對無快取）</div>`);
  }
  if (m.batch && !o.batch && r.perMonth > 0.005) {
    insights.push(`<div class="insight">⚡ 改用 Batch API（非同步）可再省 <b>${money(r.perMonth / 2)}</b>／月 → 總計 ${money(r.perMonth / 2)}</div>`);
  }
  if (m.timeOfDay && o.deepseekPeak && r.perMonth > 0.005) {
    insights.push(`<div class="insight">🌙 若改於離峰時段執行，月成本約 <b>${money(r.perMonth / 2)}</b>（半價）</div>`);
  }
  if (m.promo && !o.geminiFuture) {
    const future = computeCost(m, w, { ...o, geminiFuture: true }).perMonth;
    insights.push(`<div class="insight warn">⚠️ 優惠 ${m.promo.until} 截止：2027-01-01 起同用量月成本將約 <b>${money(future)}</b>（×2）</div>`);
  }

  const annualCost = r.perMonth * 12;
  const threeYearCost = annualCost * 3;

  el('result-body').innerHTML = `
    <div class="result-head">
      <span class="model-pill"><span class="dot" style="background:${p.color}"></span>${esc(m.name)}<small>${esc(m.tag ?? p.name)}</small></span>
      ${badges.join('')}
    </div>
    <div class="stats">
      <div class="stat">
        <div class="s-label">每次請求</div>
        <div class="s-value">${money(r.perRequest)}</div>
        <div class="s-sub">${fmtInt(totalPerReq)} tokens／次</div>
      </div>
      <div class="stat">
        <div class="s-label">每日預算</div>
        <div class="s-value">${money(r.perDay)}</div>
        <div class="s-sub">${fmtInt(w.requestsPerDay)} 次請求</div>
      </div>
      <div class="stat hero">
        <div class="s-label">每月預算（${w.daysPerMonth} 天）</div>
        <div class="s-value">${money(r.perMonth)}</div>
        <div class="s-sub">${fmtTokens(totalPerReq * monthlyReq)} tokens／月</div>
      </div>
    </div>
    <div class="projection-row">
      <span class="proj-badge">📅 年度預算預估：</span>
      <span>1 年 <b>${money(annualCost)}</b></span>
      <span class="dot-sep">•</span>
      <span>3 年 <b>${money(threeYearCost)}</b></span>
    </div>
    <div class="break-bar" title="每次請求成本結構：新輸入（藍）／快取輸入（綠）／輸出（黃）">
      <span class="seg-fresh" style="width:${share(r.freshInputCost)}%"></span>
      <span class="seg-cached" style="width:${share(r.cachedInputCost)}%"></span>
      <span class="seg-output" style="width:${share(r.outputCost)}%"></span>
    </div>
    <div class="legend">
      <div class="legend-row"><span class="l-dot seg-fresh"></span><span class="l-name">新輸入（${rate(r.rates.input)}／1M）</span><span class="l-tokens">${fmtInt(r.freshTokens)} tokens</span><span class="l-cost">${money(monthly(r.freshInputCost))}／月</span></div>
      <div class="legend-row"><span class="l-dot seg-cached"></span><span class="l-name">快取讀取（${rate(r.rates.cached)}／1M）</span><span class="l-tokens">${fmtInt(r.cachedTokens)} tokens</span><span class="l-cost">${money(monthly(r.cachedInputCost))}／月</span></div>
      <div class="legend-row"><span class="l-dot seg-output"></span><span class="l-name">輸出（${rate(r.rates.output)}／1M）</span><span class="l-tokens">${fmtInt(w.outputTokens)} tokens</span><span class="l-cost">${money(monthly(r.outputCost))}／月</span></div>
    </div>
    <div class="meta-line">
      <span>有效混合單價 <b>${money(r.blendedPerMillion)}</b>／1M tokens</span>
      <span>每月請求 <b>${fmtInt(monthlyReq)}</b> 次</span>
    </div>
    ${insights.length ? `<div class="insights">${insights.join('')}</div>` : ''}
    <div class="result-actions">
      <button class="btn" id="btn-copy" type="button">📋 複製估算摘要</button>
      <button class="btn ghost" id="btn-inspect" type="button" data-inspect="${m.id}">🔍 查看詳細規格</button>
    </div>`;

  renderComparePanel();
}

function renderComparePanel(): void {
  const panelCard = el('compare-panel-card');
  if (!state.showCompare) {
    panelCard.style.display = 'none';
    return;
  }
  panelCard.style.display = 'block';

  const m1 = modelById(state.modelId);
  const m2 = modelById(state.compareModelId) || MODELS[0];
  const w = sanitizeWorkload(state.workload);
  const o = state.options;

  const r1 = computeCost(m1, w, o);
  const r2 = computeCost(m2, w, o);
  const p2 = providerById(m2.provider);

  const diffMonthly = r2.perMonth - r1.perMonth;
  const pctDiff = r1.perMonth > 0 ? (diffMonthly / r1.perMonth) * 100 : 0;
  const isCheaper = diffMonthly < 0;

  const compareOptionsHtml = buildModelOptions(m2.id);

  el('compare-panel-body').innerHTML = `
    <div class="compare-select-row">
      <label for="compare-model-select">對比模型：</label>
      <select id="compare-model-select">${compareOptionsHtml}</select>
    </div>
    <div class="compare-side-grid">
      <div class="compare-col">
        <div class="c-title"><span class="dot" style="background:${providerById(m1.provider).color}"></span>${esc(m1.name)}（主模型）</div>
        <div class="c-price">${money(r1.perMonth)}<small>/月</small></div>
        <div class="c-sub">單價：輸 $${m1.rates.input} / 輸 $${m1.rates.output}</div>
      </div>
      <div class="compare-vs">VS</div>
      <div class="compare-col">
        <div class="c-title"><span class="dot" style="background:${p2.color}"></span>${esc(m2.name)}</div>
        <div class="c-price">${money(r2.perMonth)}<small>/月</small></div>
        <div class="c-sub">單價：輸 $${m2.rates.input} / 輸 $${m2.rates.output}</div>
      </div>
    </div>
    <div class="compare-diff-banner ${isCheaper ? 'cheaper' : 'costlier'}">
      與主模型相比：每月<b>${isCheaper ? '省下' : '多花'} ${money(Math.abs(diffMonthly))}</b>（<b>${Math.abs(pctDiff).toFixed(1)}%</b>）
    </div>`;
}

// ---------------- comparison chart ----------------

function filteredModels(): ModelDef[] {
  return state.filter === 'all' ? MODELS : MODELS.filter((m) => m.provider === state.filter);
}

function renderFilterChips(): void {
  const chips: Array<{ id: ProviderId | 'all'; name: string; color?: string }> = [
    { id: 'all', name: '全部（26）' },
    ...PROVIDERS.map((p) => ({ id: p.id as ProviderId | 'all', name: p.name, color: p.color })),
  ];
  el('filter-chips').innerHTML = chips.map((c) =>
    `<button type="button" class="chip ${state.filter === c.id ? 'active' : ''}" data-filter="${c.id}">${c.color ? `<span class="dot" style="background:${c.color}"></span> ` : ''}${esc(c.name)}</button>`,
  ).join('');
}

function renderChart(): void {
  const w = sanitizeWorkload(state.workload);
  const rows = compareAll(filteredModels(), w, state.options);
  const max = Math.max(...rows.map((r) => r.result.perMonth), 1e-12);

  el('chart').innerHTML = rows.map(({ model, result }) => {
    const p = providerById(model.provider);
    const pct = Math.max((result.perMonth / max) * 100, result.perMonth > 0 ? 0.6 : 0);
    const marks = [
      result.tier === 'long' ? '<span class="mini long">長上下文</span>' : '',
      result.batchApplied ? '<span class="mini">−50%</span>' : '',
    ].join('');
    const isSelected = model.id === state.modelId;
    const isCompare = model.id === state.compareModelId && state.showCompare;
    return `
    <button type="button" class="bar-row ${isSelected ? 'selected' : ''} ${isCompare ? 'compare-selected' : ''}" data-model="${model.id}" title="${esc(model.name)}：${money(result.perMonth)}／月（點擊設為主模型）">
      <span class="bar-name"><span class="dot" style="background:${p.color}"></span><span class="n">${esc(model.name)}</span>${marks}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${pct}%;background:${p.color}"></span></span>
      <span class="bar-value">${money(result.perMonth)}</span>
    </button>`;
  }).join('');

  el('chart-note').textContent =
    '所有模型套用相同用量與選項：Batch −50% 僅適用支援的供應商；DeepSeek 依所選尖峰／離峰；長上下文費率依各模型門檻自動套用。點擊長條可直接將該模型設為主模型進行詳細估算。';
}

// ---------------- price table ----------------

function renderTable(): void {
  const models = [...filteredModels()];
  if (state.sortKey !== 'default') {
    const k = state.sortKey;
    models.sort((a, b) => (a.rates[k] - b.rates[k]) * state.sortDir);
  }
  const arrow = (k: SortKey): string =>
    state.sortKey === k ? `<span class="arrow">${state.sortDir === 1 ? '↑' : '↓'}</span>` : '';

  const cellRates = (m: ModelDef, k: 'input' | 'cached' | 'output'): string => {
    if (m.timeOfDay) {
      return `${rate(m.timeOfDay.peak[k])}<span class="sub-rate">離峰 ${rate(m.timeOfDay.offPeak[k])}</span>`;
    }
    return rate(m.rates[k]);
  };

  const rows = models.map((m) => {
    const p = providerById(m.provider);
    const longCell = m.longContext
      ? `${m.longContext.op === 'gt' ? '&gt;' : '≥'}${fmtTokens(m.longContext.threshold)}：${rate(m.longContext.rates.input)}／${rate(m.longContext.rates.output)}`
      : '—';
    const badges = `${m.isNew ? '<span class="new-badge">新</span>' : ''}${m.promo ? '<span class="promo-badge">限時優惠</span>' : ''}`;
    const isMain = m.id === state.modelId;
    return `
    <tr data-model="${m.id}" class="${isMain ? 'selected' : ''}" title="點擊檢視詳情與設為主模型">
      <td><span class="dot" style="background:${p.color}"></span> ${esc(p.name)}</td>
      <td><span class="p-name">${esc(m.name)}</span>${badges}${m.apiId ? `<span class="api-id">${esc(m.apiId)}</span>` : ''}</td>
      <td class="num">${cellRates(m, 'input')}</td>
      <td class="num">${cellRates(m, 'cached')}</td>
      <td class="num">${cellRates(m, 'output')}</td>
      <td class="num" style="font-size:11.5px">${longCell}</td>
      <td class="${m.batch ? 'batch-yes' : 'batch-no'}">${m.batch ? '✓ −50%' : '—'}</td>
      <td><div class="notes">${(m.notes ?? []).map(esc).join('；') || '—'}</div></td>
    </tr>`;
  }).join('');

  el('table-wrap').innerHTML = `
  <table class="prices">
    <thead><tr>
      <th class="sortable" data-key="default">供應商 ${arrow('default')}</th>
      <th>模型</th>
      <th class="sortable" data-key="input">輸入 ${arrow('input')}</th>
      <th class="sortable" data-key="cached">快取讀取 ${arrow('cached')}</th>
      <th class="sortable" data-key="output">輸出 ${arrow('output')}</th>
      <th>長上下文（輸入／輸出）</th>
      <th>Batch</th>
      <th>備註</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

// ---------------- modal detail view ----------------

function openModal(modelId: string): void {
  state.modalModelId = modelId;
  const m = modelById(modelId);
  const p = providerById(m.provider);

  el('modal-backdrop').classList.remove('hidden');
  const container = el('modal-container');
  container.classList.remove('hidden');

  container.innerHTML = `
    <div class="modal-header">
      <div class="modal-title"><span class="dot" style="background:${p.color};width:12px;height:12px;"></span> ${esc(m.name)}</div>
      <button class="modal-close" id="modal-close-btn" type="button">&times;</button>
    </div>
    <div class="modal-body">
      <div class="modal-tag">供應商：${esc(p.name)} ｜ 標籤：${esc(m.tag ?? '無')}</div>
      <div class="modal-rates-grid">
        <div class="m-box">
          <div class="m-lbl">標準輸入單價</div>
          <div class="m-val">$${m.rates.input} <small>/ 1M</small></div>
        </div>
        <div class="m-box">
          <div class="m-lbl">快取讀取單價</div>
          <div class="m-val">$${m.rates.cached} <small>/ 1M</small></div>
        </div>
        <div class="m-box">
          <div class="m-lbl">標準輸出單價</div>
          <div class="m-val">$${m.rates.output} <small>/ 1M</small></div>
        </div>
      </div>
      <div class="modal-info-list">
        <div><b>API ID:</b> ${esc(m.apiId ?? m.id)}</div>
        <div><b>Context Window:</b> ${m.contextWindow ? fmtInt(m.contextWindow) + ' tokens' : '未指定（通常 128K–2M）'}</div>
        <div><b>Batch API:</b> ${m.batch ? '支援（−50%）' : '不支援'}</div>
        ${m.longContext ? `<div><b>長上下文規則:</b> 超過 ${fmtTokens(m.longContext.threshold)} 觸發（輸入 $${m.longContext.rates.input} / 輸出 $${m.longContext.rates.output}）</div>` : ''}
        ${m.promo ? `<div><b>限時優惠:</b> 至 ${m.promo.until}（之後輸入 $${m.promo.future.input} / 輸出 $${m.promo.future.output}）</div>` : ''}
        ${m.timeOfDay ? `<div><b>尖峰／離峰:</b> 支援時間段計費（離峰半價）</div>` : ''}
        <div><b>備註說明:</b> ${(m.notes ?? []).join('；') || '無'}</div>
      </div>
    </div>
    <div class="modal-footer">
      <a class="btn ghost" href="${p.pricingUrl}" target="_blank" rel="noopener">官方定價說明 ↗</a>
      <button class="btn" id="modal-set-main" type="button">設為主模型估算</button>
    </div>`;
}

function closeModal(): void {
  state.modalModelId = null;
  el('modal-backdrop').classList.add('hidden');
  el('modal-container').classList.add('hidden');
}

// ---------------- actions ----------------

let toastTimer: number | undefined;
function toast(msg: string): void {
  const t = el('toast');
  t.textContent = msg;
  t.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2200);
}

function selectModel(id: string): void {
  state.modelId = id;
  el<HTMLSelectElement>('model-select').value = id;
  renderDynamic();
  toast(`已切換主模型：${modelById(id).name} ✓`);
}

function copySummary(): void {
  const m = modelById(state.modelId);
  const w = sanitizeWorkload(state.workload);
  const r = computeCost(m, w, state.options);
  const text = [
    `AI API 成本估算（${DATA_DATE} 官方定價）`,
    `模型：${providerById(m.provider).name} ${m.name}`,
    `用量：輸入 ${fmtInt(w.inputTokens)} tokens／次（快取 ${w.cacheHitPct}%）、輸出 ${fmtInt(w.outputTokens)} tokens／次`,
    `頻率：每日 ${fmtInt(w.requestsPerDay)} 次 × 每月 ${w.daysPerMonth} 天`,
    `選項：Batch ${r.batchApplied ? '開（−50%）' : '關'}${r.timeBand ? `、DeepSeek ${r.timeBand === 'peak' ? '尖峰' : '離峰'}` : ''}${r.tier === 'long' ? '、長上下文費率' : ''}`,
    `成本：每次 ${money(r.perRequest)}｜每日 ${money(r.perDay)}｜每月 ${money(r.perMonth)}（年預算 ${money(r.perMonth * 12)}）`,
    `有效混合單價：${money(r.blendedPerMillion)}／1M tokens`,
  ].join('\n');
  const done = (): void => toast('已複製估算摘要 ✓');
  const fallback = (): void => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch {
      toast('複製失敗，請手動選取');
    }
    ta.remove();
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}

function exportCsv(): void {
  const w = sanitizeWorkload(state.workload);
  const rows = compareAll(MODELS, w, state.options);
  const header = [
    'provider', 'model', 'tier', 'batch_applied', 'time_band', 'promo_state',
    'input_usd_per_1m', 'cached_usd_per_1m', 'output_usd_per_1m',
    'cost_per_request_usd', 'cost_per_day_usd', 'cost_per_month_usd', 'cost_per_year_usd',
    'currency', 'fx_rate', 'cost_per_month_local',
  ];
  const lines = rows.map(({ model, result: r }) => [
    providerById(model.provider).name, model.name, r.tier, r.batchApplied,
    r.timeBand ?? '', r.promoState ?? '',
    r.rates.input, r.rates.cached, r.rates.output,
    r.perRequest.toFixed(8), r.perDay.toFixed(6), r.perMonth.toFixed(6), (r.perMonth * 12).toFixed(6),
    state.currency, fxRate(), (r.perMonth * fxRate()).toFixed(4),
  ].join(','));
  const csv = '\uFEFF' + [header.join(','), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-api-cost-comparison-26-models-${DATA_DATE}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('已匯出 26 模型完整 CSV 報表 ✓');
}

// ---------------- render & events ----------------

function renderDynamic(): void {
  renderResult();
  renderFilterChips();
  renderChart();
  renderTable();
}

function markCustom(): void {
  if (state.activePreset !== null) {
    state.activePreset = null;
    renderPresetChips();
  }
}

function bindEvents(): void {
  el('preset-chips').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-preset]');
    if (!btn) return;
    const p = PRESETS.find((x) => x.id === btn.dataset.preset)!;
    state.workload = { ...state.workload, inputTokens: p.inputTokens, cacheHitPct: p.cacheHitPct, outputTokens: p.outputTokens, requestsPerDay: p.requestsPerDay };
    state.activePreset = p.id;
    syncForm();
    renderDynamic();
    toast(`已套用情境：${p.name} ✓`);
  });

  el('model-select').addEventListener('change', (e) => {
    state.modelId = (e.target as HTMLSelectElement).value;
    renderDynamic();
  });

  const bindPair = (numId: string, sliderId: string, cfg: { min: number; max: number }, key: 'inputTokens' | 'outputTokens' | 'requestsPerDay', valId?: string): void => {
    const num = el<HTMLInputElement>(numId);
    const sl = el<HTMLInputElement>(sliderId);
    num.addEventListener('input', () => {
      const v = Math.max(0, Math.round(parseFloat(num.value) || 0));
      state.workload[key] = v;
      sl.value = String(toSlider(v, cfg));
      if (valId) el(valId).textContent = fmtTokens(v);
      markCustom();
      renderDynamic();
    });
    sl.addEventListener('input', () => {
      const v = fromSlider(parseFloat(sl.value));
      state.workload[key] = v;
      num.value = String(v);
      if (valId) el(valId).textContent = fmtTokens(v);
      markCustom();
      renderDynamic();
    });
  };
  bindPair('in-input', 'sl-input', SLIDERS.input, 'inputTokens', 'input-val');
  bindPair('in-output', 'sl-output', SLIDERS.output, 'outputTokens', 'output-val');
  bindPair('in-req', 'sl-req', SLIDERS.req, 'requestsPerDay');

  el('in-cache').addEventListener('input', (e) => {
    state.workload.cacheHitPct = parseFloat((e.target as HTMLInputElement).value) || 0;
    el('cache-val').textContent = fmtPct(state.workload.cacheHitPct);
    markCustom();
    renderDynamic();
  });

  el('in-days').addEventListener('input', (e) => {
    const v = parseInt((e.target as HTMLInputElement).value, 10);
    if (Number.isFinite(v) && v >= 1) {
      state.workload.daysPerMonth = Math.min(31, v);
      renderDynamic();
    }
  });

  el('opt-batch').addEventListener('change', (e) => {
    state.options.batch = (e.target as HTMLInputElement).checked;
    renderDynamic();
  });

  el('seg-band').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-band]');
    if (!btn) return;
    state.options.deepseekPeak = btn.dataset.band === 'peak';
    syncForm();
    renderDynamic();
  });

  el('opt-future').addEventListener('change', (e) => {
    state.options.geminiFuture = (e.target as HTMLInputElement).checked;
    renderDynamic();
  });

  el('chk-compare').addEventListener('change', (e) => {
    state.showCompare = (e.target as HTMLInputElement).checked;
    renderComparePanel();
  });

  el('currency-select').addEventListener('change', (e) => {
    state.currency = (e.target as HTMLSelectElement).value as CurrencyId;
    syncForm();
    renderDynamic();
  });

  el('in-rate').addEventListener('input', (e) => {
    if (state.currency === 'USD') return;
    const v = parseFloat((e.target as HTMLInputElement).value);
    if (Number.isFinite(v) && v > 0) {
      state.fx[state.currency] = v;
      renderDynamic();
    }
  });

  el('filter-chips').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
    if (!btn) return;
    state.filter = btn.dataset.filter as ProviderId | 'all';
    renderDynamic();
  });

  el('chart').addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-model]');
    if (row) selectModel(row.dataset.model!);
  });

  el('table-wrap').addEventListener('click', (e) => {
    const th = (e.target as HTMLElement).closest<HTMLTableCellElement>('th.sortable');
    if (th) {
      const key = th.dataset.key as SortKey;
      if (key === 'default') {
        state.sortKey = 'default';
        state.sortDir = 1;
      } else if (state.sortKey === key) {
        state.sortDir *= -1;
      } else {
        state.sortKey = key;
        state.sortDir = 1;
      }
      renderTable();
      return;
    }
    const tr = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-model]');
    if (tr) {
      openModal(tr.dataset.model!);
    }
  });

  el('result-body').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#btn-copy')) copySummary();
    const insp = (e.target as HTMLElement).closest<HTMLElement>('[data-inspect]');
    if (insp) openModal(insp.dataset.inspect!);
  });

  el('compare-panel-body').addEventListener('change', (e) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('#compare-model-select');
    if (sel) {
      state.compareModelId = sel.value;
      renderComparePanel();
    }
  });

  // Modal events
  el('modal-backdrop').addEventListener('click', closeModal);
  el('modal-container').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#modal-close-btn')) closeModal();
    const setMain = (e.target as HTMLElement).closest<HTMLElement>('#modal-set-main');
    if (setMain && state.modalModelId) {
      selectModel(state.modalModelId);
      closeModal();
    }
  });

  // CSV export buttons
  document.querySelectorAll('#banner-csv-btn, .btn-csv-main').forEach((b) => {
    b.addEventListener('click', exportCsv);
  });
}

// ---------------- init ----------------

buildShell();
syncForm();
bindEvents();
renderDynamic();
