// 主應用程式控制器 (State Management, Rendering & Interactions)

import { COLOR_LABELS, WUXING_COLORS, EARTHLY_BRANCHES } from './constants.js';
import {
  loadDraws,
  saveDraws,
  resetDraws,
  validateDrawEntry,
  parseImportedDraws,
  exportDrawsCSV,
  getNextMarkSixDate,
} from './data.js';
import { computeStatistics, computeActuarialModel } from './stats.js';
import { analyzeDrawFengShui, analyzePersonalDestiny } from './metaphysics.js';
import { analyzeQiMenDunJia } from './qimen.js';
import { PRESET_WEIGHTS, computePredictions, runMonteCarloSimulation } from './predictor.js';
import {
  generateSmartSingles,
  generateMultipleStrategy,
  generateBankerStrategy,
  generateCoveringWheel,
} from './strategy.js';
import {
  renderFrequencyChartSVG,
  renderSumDistributionSVG,
  renderWuXingRadarSVG,
  renderZiWeiBoardHTML,
  renderEquityCurveSVG,
} from './charts.js';
import {
  loadFundState,
  saveFundState,
  createDefaultFundState,
  createFundEntryFromStrategy,
  evaluatePortfolioAgainstDraw,
  computeFundMetrics,
  backtestPortfolioOnHistory,
  exportFundLedgerCSV,
  encodeFundBackupCode,
  decodeFundBackupCode,
  TIER_NAMES,
} from './fund.js';

// 個人偏好設定持久化（生辰八字、紫微性別、六維權重、第五頁極簡投注設定）
const PREFS_STORAGE_KEY = 'tianjisuan_user_prefs_v1';

function loadUserPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveUserPrefs() {
  try {
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        birthDate: state.birthDate,
        birthHour: state.birthHour,
        gender: state.gender,
        weights: state.weights,
        strategyMode: state.strategyMode,
        unitCost: state.unitCost,
        jackpotMillions: state.jackpotMillions,
        ultimate: {
          mode: state.ultimate.mode,
          unitCost: state.ultimate.unitCost,
          singleCount: state.ultimate.singleCount,
          multipleSize: state.ultimate.multipleSize,
          bankerCount: state.ultimate.bankerCount,
          legCount: state.ultimate.legCount,
        },
      })
    );
  } catch {
    // ignore quota errors
  }
}

const savedPrefs = loadUserPrefs();

// 應用全域狀態
const state = {
  draws: loadDraws(),
  drawDate: getNextMarkSixDate(new Date()),
  // 起盤時間基準：'now' = 當時我的即時時間起所有盤；'draw' = 目標攪珠日 21:30 亥時
  chartClockMode: 'now',
  chartTimestamp: new Date(),
  birthDate: savedPrefs.birthDate || '1990-06-15',
  birthHour: Number.isInteger(savedPrefs.birthHour) ? savedPrefs.birthHour : 6,
  gender: savedPrefs.gender || 'male',
  heatmapMode: 'count',
  drawSearch: '',
  drawsVisibleLimit: 50,
  weights: { ...PRESET_WEIGHTS.balanced, ...(savedPrefs.weights || {}) },
  // 模組四參數
  strategyMode: savedPrefs.strategyMode || 'wheel',
  unitCost: savedPrefs.unitCost || 10,
  strategyParams: {
    singlesCount: 5,
    multipleSize: 8,
    bankerCount: 2,
    legCount: 7,
    wheelSize: 10,
    wheelMaxTickets: 14,
  },
  jackpotMillions: savedPrefs.jackpotMillions || 18,
  // 模組五（伍・綜合極簡投注）自由參數
  ultimate: {
    mode: savedPrefs.ultimate?.mode || 'banker',
    unitCost: savedPrefs.ultimate?.unitCost || 10,
    singleCount: savedPrefs.ultimate?.singleCount || 1,
    multipleSize: savedPrefs.ultimate?.multipleSize || 8,
    bankerCount: savedPrefs.ultimate?.bankerCount || 5,
    legCount: savedPrefs.ultimate?.legCount || 10,
    pickerOpen: false,
    pickerTarget: 'banker',
    customBankers: null,
    customLegs: null,
    customPool: null,
  },
  // 計算衍生快取
  stats: null,
  drawFengShui: null,
  personalDestiny: null,
  qimen: null,
  predictions: null,
  currentStrategyResult: null,
  currentUltimateResult: null,
  mcResult: null,
  // 模組六：投資基金狀態
  fund: loadFundState(),
  fundBacktestWindow: 100,
  fundBacktestResult: null,
  // HKJC 官方自動同步狀態
  sync: {
    online: false,
    status: null,
    autoSettleFund: localStorage.getItem('tianjisuan_auto_settle_fund') !== 'false',
  },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function ballHTML(n, { size = '', extra = false, clickable = true, hit = null } = {}) {
  const color = state.stats?.balls[n]?.color || 'red';
  const hitCls =
    hit === 'main' ? 'ball-hit-main' : hit === 'extra' ? 'ball-hit-extra' : hit === 'miss' ? 'ball-hit-miss' : '';
  const ringCls = !hitCls && extra ? 'extra-ring' : '';
  const hitLabel = hit === 'main' ? '（中正選 ✓）' : hit === 'extra' ? '（中特別號）' : hit === 'miss' ? '（未中）' : '';
  return `<span class="ball ${color} ${size} ${ringCls} ${hitCls} ${clickable ? 'clickable' : ''}" data-ball="${n}" title="點擊查看 ${n} 號詳細解析${hitLabel}">${String(n).padStart(2, '0')}</span>`;
}

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

// 取得當前起盤時空參數（即時本地時間 vs 目標攪珠日 21:30 亥時）
function getActiveChartTime() {
  if (state.chartClockMode === 'now') {
    const d = state.chartTimestamp || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const hourBranchIdx = Math.floor(((d.getHours() + 1) % 24) / 2);
    const branchName = EARTHLY_BRANCHES[hourBranchIdx].name;
    return {
      isLive: true,
      dateStr: `${y}-${m}-${day}`,
      hourBranchIdx,
      timeLabel: `${hh}:${mm} ${branchName}時（當時即時）`,
      shortStamp: `${y}-${m}-${day} ${hh}:${mm}（${branchName}時）`,
    };
  }
  return {
    isLive: false,
    dateStr: state.drawDate,
    hourBranchIdx: 11,
    timeLabel: '21:30 亥時（攪珠時間）',
    shortStamp: `${state.drawDate} 21:30（亥時）`,
  };
}

// 重新計算全系統核心引擎（統計 + 風水 + 紫微 + 奇門 + 六維預測 + 蒙地卡羅）
function recomputeAll() {
  const ct = getActiveChartTime();
  state.drawFengShui = analyzeDrawFengShui(ct.dateStr, ct.hourBranchIdx, ct.timeLabel);
  state.qimen = analyzeQiMenDunJia(ct.dateStr, ct.hourBranchIdx);
  const lunarYear = state.drawFengShui.pillars.lunarYear;
  state.stats = computeStatistics(state.draws, lunarYear);
  state.personalDestiny = analyzePersonalDestiny({
    birthDate: state.birthDate,
    birthHourBranch: state.birthHour,
    gender: state.gender,
    drawFengShui: state.drawFengShui,
  });
  state.predictions = computePredictions({
    stats: state.stats,
    drawFengShui: state.drawFengShui,
    personalDestiny: state.personalDestiny,
    qimen: state.qimen,
    weights: state.weights,
  });
  state.mcResult = runMonteCarloSimulation(state.predictions.ranked, 10000);
}

// ==========================================
// 渲染模組一：歷史精算統計
// ==========================================
function renderStatsTab() {
  const { stats, draws } = state;
  $('#badge-draw-count').textContent = `${draws.length.toLocaleString()}期`;

  const latest = draws[0];
  if (latest) {
    const sum = latest.numbers.reduce((a, b) => a + b, 0);
    const odd = latest.numbers.filter((n) => n % 2 === 1).length;
    $('#latest-draw-hero').innerHTML = `
      <div>
        <div class="hero-eyebrow">最新一期攪珠結果 · 第 ${latest.id} 期</div>
        <h2 class="hero-title">${latest.date}（香港六合彩）</h2>
        <div class="hero-meta">和值 <strong class="mono">${sum}</strong> · 單雙比 <strong class="mono">${odd}:${6 - odd}</strong> · 特別號碼屬 <strong>${stats.balls[latest.extra].zodiac}（${stats.balls[latest.extra].element}）</strong></div>
      </div>
      <div class="ball-row-lg">
        ${latest.numbers.map((n) => ballHTML(n, { size: 'lg' })).join('')}
        <span class="plus-sep">＋</span>
        ${ballHTML(latest.extra, { size: 'lg', extra: true })}
      </div>
    `;
  }

  const pStr = stats.chiSquarePValue.toFixed(3);
  $('#stats-kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">分析總期數</div>
      <div class="kpi-value gold">${stats.totalDraws} 期</div>
      <div class="kpi-sub">每球期望正選 ${stats.expectedMain.toFixed(1)} ± ${stats.stdMain.toFixed(1)} 次</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">卡方均勻性檢定 (df=48)</div>
      <div class="kpi-value">χ² = ${stats.chiSquare.toFixed(1)}</div>
      <div class="kpi-sub">p = ${pStr}（${stats.isUniformConsistent ? '符合公平隨機分佈' : '短期波動偏離顯著'}）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">歷史六號和值均值</div>
      <div class="kpi-value">${stats.sumStats.mean.toFixed(1)}</div>
      <div class="kpi-sub">理論均值 150.0 · 實測標準差 ${stats.sumStats.std.toFixed(1)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">連號出現比例</div>
      <div class="kpi-value">${(stats.consecutiveRate * 100).toFixed(1)}%</div>
      <div class="kpi-sub">理論約 49.5%（近半數攪珠含相鄰連號）</div>
    </div>
  `;

  renderHeatmap49();
  $('#freq-chart-wrap').innerHTML = renderFrequencyChartSVG(stats);
  $('#sum-chart-wrap').innerHTML = renderSumDistributionSVG(stats.sumStats);

  const totalMain = Math.max(1, stats.totalDraws * 6);
  const rPct = ((stats.colorCounts.red / totalMain) * 100).toFixed(1);
  const bPct = ((stats.colorCounts.blue / totalMain) * 100).toFixed(1);
  const gPct = ((stats.colorCounts.green / totalMain) * 100).toFixed(1);
  const balancedOE = (stats.oddEvenDist['2:4'] + stats.oddEvenDist['3:3'] + stats.oddEvenDist['4:2']) / Math.max(1, stats.totalDraws);
  const balancedBS = (stats.bigSmallDist['2:4'] + stats.bigSmallDist['3:3'] + stats.bigSmallDist['4:2']) / Math.max(1, stats.totalDraws);

  $('#ratio-bars').innerHTML = `
    <div>
      <div class="bar-item-head">
        <span>三色波分佈（理論 34.7% / 32.7% / 32.7%）</span>
        <span class="mono">紅 ${rPct}% · 藍 ${bPct}% · 綠 ${gPct}%</span>
      </div>
      <div class="stacked-bar">
        <div style="width:${rPct}%;background:var(--wave-red)"></div>
        <div style="width:${bPct}%;background:var(--wave-blue)"></div>
        <div style="width:${gPct}%;background:var(--wave-green)"></div>
      </div>
    </div>
    <div>
      <div class="bar-item-head">
        <span>均衡單雙比（2:4、3:3、4:2 合計佔比）</span>
        <span class="mono">${(balancedOE * 100).toFixed(1)}%（理論 81.2%）</span>
      </div>
      <div class="stacked-bar">
        <div style="width:${(balancedOE * 100).toFixed(1)}%;background:var(--gold-main)"></div>
      </div>
    </div>
    <div>
      <div class="bar-item-head">
        <span>均衡大小比（1–24 vs 25–49 均衡佔比）</span>
        <span class="mono">${(balancedBS * 100).toFixed(1)}%（理論 81.2%）</span>
      </div>
      <div class="stacked-bar">
        <div style="width:${(balancedBS * 100).toFixed(1)}%;background:#38BDF8"></div>
      </div>
    </div>
  `;

  $('#hot-cold-pairs-wrap').innerHTML = `
    <div style="margin-bottom:16px">
      <div class="sub-heading">熱門高頻號（正選最常攪出）</div>
      <div class="hot-cold-grid">
        ${stats.hotBalls.map((b) => `<div style="text-align:center">${ballHTML(b.number)}<div class="matrix-meta mono">${b.mainCount}次</div></div>`).join('')}
      </div>
    </div>
    <div style="margin-bottom:16px">
      <div class="sub-heading">長遺漏冷門「盲門」號</div>
      <div class="hot-cold-grid">
        ${stats.coldBalls.map((b) => `<div style="text-align:center">${ballHTML(b.number)}<div class="matrix-meta mono">遺${b.currentGap}期</div></div>`).join('')}
      </div>
    </div>
    <div>
      <div class="sub-heading">最強歷史共現號碼對（Co-occurrence Lift）</div>
      <div class="pair-chips">
        ${stats.topPairs
          .slice(0, 8)
          .map(
            (p) => `
          <div class="pair-chip">
            ${ballHTML(p.a, { size: 'sm' })}
            ${ballHTML(p.b, { size: 'sm' })}
            <span>同出 <b>${p.count}</b> 次</span>
            <span class="pair-lift">${p.lift.toFixed(1)}x</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;

  const hkjcCount = draws.filter((d) => d.source === 'hkjc').length;
  const authenticCount = draws.filter((d) => d.source === 'authentic').length;
  const userCount = draws.filter((d) => d.source === 'user').length;
  if (hkjcCount > 0) {
    $('#dataset-source-note').textContent = `目前共 ${draws.length.toLocaleString()} 期紀錄（含 ${hkjcCount.toLocaleString()} 期香港賽馬會官方真實開獎${userCount ? `、${userCount} 期自訂` : ''}，已啟用攪珠後自動同步更新）。`;
  } else {
    $('#dataset-source-note').textContent = `目前共 ${draws.length.toLocaleString()} 期紀錄（含 ${authenticCount} 期 2026 年底真實公開示範、${userCount} 期自訂匯入及基準統計樣本），啟動本機伺服器即可自動同步馬會官方數據。`;
  }
  renderDrawsTable();
}

function renderHeatmap49() {
  const { stats, heatmapMode } = state;
  $('#ball-matrix-49').innerHTML = stats.ballList
    .map((b) => {
      let metric = `${b.mainCount} 次`;
      if (heatmapMode === 'gap') metric = `遺漏 ${b.currentGap} 期`;
      else if (heatmapMode === 'zscore') metric = `Z ${b.zScore >= 0 ? '+' : ''}${b.zScore.toFixed(2)}`;
      const cls = b.status === 'hot' ? 'is-hot' : b.status === 'cold' ? 'is-cold' : '';
      return `
        <div class="matrix-cell ${cls}" data-ball="${b.number}" role="button" tabindex="0">
          ${ballHTML(b.number, { clickable: false })}
          <div class="matrix-metric">${metric}</div>
          <div class="matrix-meta">${b.zodiac} · ${b.element}</div>
        </div>
      `;
    })
    .join('');
}

function renderDrawsTable() {
  const q = state.drawSearch.trim().toLowerCase();
  const matched = state.draws.filter((d) => {
    if (!q) return true;
    return (
      d.id.toLowerCase().includes(q) ||
      d.date.includes(q) ||
      d.numbers.some((n) => String(n) === q) ||
      String(d.extra) === q
    );
  });
  const visible = matched.slice(0, state.drawsVisibleLimit);

  $('#draws-table-body').innerHTML = visible
    .map((d) => {
      const sum = d.numbers.reduce((a, b) => a + b, 0);
      const odd = d.numbers.filter((n) => n % 2 === 1).length;
      const big = d.numbers.filter((n) => n >= 25).length;
      return `
        <tr>
          <td class="mono">${d.id}</td>
          <td class="mono">${d.date}</td>
          <td><div class="ball-row">${d.numbers.map((n) => ballHTML(n, { size: 'sm' })).join('')}</div></td>
          <td>${ballHTML(d.extra, { size: 'sm', extra: true })}</td>
          <td class="mono">${sum}</td>
          <td class="mono">${odd}:${6 - odd}</td>
          <td class="mono">${big}:${6 - big}</td>
        </tr>
      `;
    })
    .join('');

  const footer = $('#draws-table-footer');
  if (footer) {
    const remaining = matched.length - visible.length;
    footer.innerHTML = `
      <span>目前顯示 <strong class="mono">${visible.length}</strong> / <strong class="mono">${matched.length.toLocaleString()}</strong> 期紀錄</span>
      ${
        remaining > 0
          ? `<button type="button" id="btn-load-more-draws" class="btn btn-subtle">載入更多（餘下 ${remaining} 期）</button>`
          : '<span>已顯示全部符合紀錄</span>'
      }
    `;
    const loadBtn = $('#btn-load-more-draws');
    if (loadBtn) {
      loadBtn.addEventListener('click', () => {
        state.drawsVisibleLimit += 100;
        renderDrawsTable();
      });
    }
  }
}

// ==========================================
// 渲染模組二：風水・紫微・奇門遁甲
// ==========================================
function renderMetaphysicsTab() {
  const fs = state.drawFengShui;
  const dest = state.personalDestiny;
  const qm = state.qimen;

  // 1. 奇門遁甲時家轉盤
  $('#qimen-ju-badge').textContent = qm.juLabel;
  $('#qimen-meta-strip').innerHTML = `
    <div class="meta-chip">旬首：<strong>${qm.xunHead.name}</strong></div>
    <div class="meta-chip">值符星：<strong>${qm.zhiFuStar}</strong></div>
    <div class="meta-chip">值使門：<strong>${qm.zhiShiGate}</strong></div>
    <div class="meta-chip">求財生門：<strong>${qm.shengMenPalace?.dir}（${qm.shengMenPalace?.trigram}宮）</strong></div>
    <div class="meta-chip">貴人開門：<strong>${qm.kaiMenPalace?.dir}（${qm.kaiMenPalace?.trigram}宮）</strong></div>
    ${qm.formations.length ? `<div class="meta-chip">吉格：<strong>${qm.formations.slice(0, 2).join(' · ')}</strong></div>` : ''}
  `;

  $('#qimen-grid').innerHTML = qm.palaces
    .map((p) => {
      const gateCls = p.isAuspicious ? 'good' : ['死門', '驚門'].includes(p.gate) ? 'bad' : '';
      const badge = p.isWealthGate
        ? '<span class="inline-pill">生門財位</span>'
        : p.isAuspicious
        ? '<span class="inline-pill green">吉門</span>'
        : '';
      return `
        <div class="qm-cell ${p.isWealthGate ? 'qm-wealth' : p.isAuspicious ? 'qm-auspicious' : ''}">
          <div class="qm-row-top">
            <span>${p.dir}·${p.trigram}${p.palaceNum}</span>
            <span class="qm-deity">${p.deity}</span>
          </div>
          ${badge}
          <div class="qm-row-mid">
            <div>
              <div class="qm-gate ${gateCls}">${p.gate}</div>
              <div style="font-size:0.76rem;color:var(--text-secondary)">${p.heavenStar}</div>
            </div>
            <div class="qm-stems" title="上為天盤干，下為地盤干">
              <span class="heaven">天 ${p.heavenStem}</span>
              <span class="earth">地 ${p.earthStem}</span>
            </div>
          </div>
          <div class="qm-row-bot">
            <span>${p.tags.slice(0, 1).join('') || `${p.element}行`}</span>
            <span class="loshu-score" style="color:var(--gold-bright)">${p.score}分</span>
          </div>
        </div>
      `;
    })
    .join('');

  $('#qimen-summary').textContent = qm.summary;

  // 2. 洛書九宮飛星盤（行內徽章零重疊，分數永不斷行）
  $('#draw-gz-badge').textContent = `${fs.pillars.year.text}年 ${fs.pillars.day.text}日（${fs.isYangDun ? '陽遁順飛' : '陰遁逆飛'}）`;
  $('#loshu-grid').innerHTML = fs.palaces
    .map(
      (p) => `
      <div class="loshu-cell ${p.isWealthPalace ? 'wealth-cell' : ''}">
        <div class="loshu-top">
          <span>${p.dir}·${p.trigram}宮</span>
          <span class="loshu-score">${p.score}分</span>
        </div>
        ${p.isWealthPalace ? '<span class="inline-pill">旺財宮</span>' : ''}
        <div class="loshu-stars" style="color:${p.annualStar.color}">年：${p.annualStar.name}</div>
        <div class="loshu-stars" style="color:${p.dailyStar.color}">日：${p.dailyStar.name}</div>
        <div class="loshu-sub">${p.dailyStar.domain}</div>
      </div>
    `
    )
    .join('');
  $('#fengshui-summary').textContent = fs.summary;

  // 3. 起盤四柱與五行
  const ct = getActiveChartTime();
  const timeDescEl = $('#draw-time-mode-desc');
  if (timeDescEl) {
    timeDescEl.textContent = ct.isLive
      ? `目前以閣下當時即時起盤：${ct.shortStamp}`
      : `目前以攪珠固定時間起盤：${ct.shortStamp}`;
  }
  const pList = [
    ['流年', fs.pillars.year],
    ['流月', fs.pillars.month],
    ['流日', fs.pillars.day],
    [ct.isLive ? '當時辰' : '攪珠時', fs.pillars.hour],
  ];
  $('#draw-pillars-row').innerHTML = pList
    .map(
      ([label, p]) => `
      <div class="pillar-box">
        <div class="pillar-label">${label}</div>
        <div class="pillar-gz">${p.text}</div>
        <div class="pillar-el">${p.stem.element}${p.branch.element} · ${p.branch.zodiac}</div>
      </div>
    `
    )
    .join('');

  $('#draw-wuxing-radar').innerHTML = renderWuXingRadarSVG(fs.wuXingPower, '攪珠時空五行雷達');
  $('#draw-auspicious-list').innerHTML = `
    <div class="meta-chip">天時旺行：<strong>${fs.auspiciousElements.join('、')}</strong></div>
    <div class="meta-chip">財神方位：<strong>${fs.wealthDir}</strong></div>
    <div class="meta-chip">喜神方位：<strong>${fs.joyDir}</strong></div>
    <div class="meta-chip">開運波色：<strong>${COLOR_LABELS[fs.primaryWave]}</strong></div>
    <div class="meta-chip">當日三合六合吉肖：<strong>${fs.luckyZodiacs.join('、')}</strong></div>
  `;

  // 4. 個人八字與紫微斗數十二宮
  $('#ziwei-board-wrap').innerHTML = renderZiWeiBoardHTML(dest);
  $('#personal-wuxing-radar').innerHTML = renderWuXingRadarSVG(dest.wuXing, '個人八字五行雷達');
  $('#personal-auspicious-card').innerHTML = `
    <div class="meta-chip">八字喜用神：<strong style="color:${WUXING_COLORS[dest.favorablePrimary]}">${dest.favorablePrimary}</strong> / <strong style="color:${WUXING_COLORS[dest.favorableSecondary]}">${dest.favorableSecondary}</strong></div>
    <div class="meta-chip">宜避五行：<strong>${dest.unfavorable}</strong></div>
    <div class="meta-chip">本命開運尾數：<strong class="mono">${dest.luckyTails.join('、')}</strong></div>
    <div class="meta-chip">旺波色：<strong>${COLOR_LABELS[dest.luckyWave]}</strong></div>
    <div class="meta-chip">貴人吉肖：<strong>${dest.personalZodiacs.join('、')}</strong></div>
    <div class="meta-chip">流日四化：<strong>${dest.drawDaySihua.祿}化祿 · ${dest.drawDaySihua.權}化權</strong></div>
  `;
  $('#personal-commentary').textContent = dest.commentary;
}

// ==========================================
// 渲染模組三：全維幾率預測
// ==========================================
function renderPredictorTab() {
  const { predictions, weights, mcResult } = state;

  const keys = ['bayesian', 'overdue', 'cooccurrence', 'fengshui', 'ziwei', 'qimen'];
  const sumW = Math.max(1, keys.reduce((acc, k) => acc + (weights[k] || 0), 0));
  for (const key of keys) {
    const el = $(`#w-${key}`);
    if (el) el.value = weights[key];
    const lbl = $(`#val-${key}`);
    if (lbl) lbl.textContent = `${Math.round(((weights[key] || 0) / sumW) * 100)}%`;
  }

  $('#banker-candidates-row').innerHTML = predictions.bankerCandidates
    .slice(0, 6)
    .map(
      (b) => `
      <div style="text-align:center">
        ${ballHTML(b.number, { size: 'lg' })}
        <div class="matrix-meta mono">共振 ${b.synergyScore}</div>
      </div>`
    )
    .join('');

  $('#top12-ranking-list').innerHTML = predictions.top12
    .map(
      (item, idx) => `
      <div class="rank-row" data-ball="${item.number}">
        <div class="rank-pos ${idx < 3 ? 'top3' : ''}">#${idx + 1}</div>
        ${ballHTML(item.number, { clickable: false })}
        <div class="rank-main">
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;color:var(--text-secondary);gap:6px;flex-wrap:wrap">
            <span>${item.zodiac} · ${item.element}行 · ${item.qimenNote.split('（')[0]}</span>
            <span class="mono">數理 ${item.mathScore} / 玄學三式 ${item.metaScore}</span>
          </div>
          <div class="rank-bars">
            <div class="mini-track" title="數理評分 ${item.mathScore}"><div class="mini-fill-math" style="width:${item.mathScore}%"></div></div>
            <div class="mini-track" title="玄學三式評分 ${item.metaScore}"><div class="mini-fill-meta" style="width:${item.metaScore}%"></div></div>
          </div>
          <div class="rank-tags">
            ${item.tags.map((t) => `<span class="tag-pill">${t}</span>`).join('')}
          </div>
        </div>
        <div class="rank-score-box">
          <div class="rank-composite">${item.composite}</div>
          <div class="rank-prob">理論 12.2% · 指數 ${item.weightedIndexPct}%</div>
        </div>
      </div>
    `
    )
    .join('');

  renderMonteCarloResults(mcResult);
}

function renderMonteCarloResults(mc) {
  if (!mc) return;
  $('#mc-results-wrap').innerHTML = `
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi-card">
        <div class="kpi-label">模擬攪珠次數</div>
        <div class="kpi-value gold">${mc.trials.toLocaleString()}</div>
        <div class="kpi-sub">無放回六維加權抽樣完成</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">模擬平均和值</div>
        <div class="kpi-value">${mc.avgSum}</div>
        <div class="kpi-sub">黃金和值帶 (115–185) 佔 ${mc.balancedSumPct}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">單雙均衡率 (2:4–4:2)</div>
        <div class="kpi-value">${mc.balancedOddEvenPct}%</div>
        <div class="kpi-sub">對照純隨機基準 81.2%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">紅藍綠三色齊備率</div>
        <div class="kpi-value">${mc.colorCompletePct}%</div>
        <div class="kpi-sub">避免極端偏色組合</div>
      </div>
    </div>
    <div class="sub-heading">一萬次模擬出現頻率最高前 10 號</div>
    <div class="ball-row-lg">
      ${mc.topSimulated
        .map(
          (item) => `
        <div style="text-align:center">
          ${ballHTML(item.number)}
          <div class="matrix-meta mono">${item.ratePct}%</div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

// ==========================================
// 渲染模組四：進階策略與七級派彩
// ==========================================
function renderStrategyTab() {
  const { strategyMode, strategyParams, unitCost, predictions } = state;

  if (strategyMode === 'wheel') {
    $('#strategy-params-bar').innerHTML = `
      <label class="control-pill">
        <span class="pill-label">選號池大小</span>
        <select id="param-wheel-size" class="input-field" style="width:auto;padding:4px 8px">
          ${[8, 9, 10, 11, 12].map((v) => `<option value="${v}" ${strategyParams.wheelSize === v ? 'selected' : ''}>${v} 個號碼</option>`).join('')}
        </select>
      </label>
      <label class="control-pill">
        <span class="pill-label">注數上限</span>
        <select id="param-wheel-max" class="input-field" style="width:auto;padding:4px 8px">
          ${[8, 10, 12, 14, 18, 24].map((v) => `<option value="${v}" ${strategyParams.wheelMaxTickets === v ? 'selected' : ''}>最多 ${v} 注</option>`).join('')}
        </select>
      </label>
    `;
    state.currentStrategyResult = generateCoveringWheel(predictions, {
      poolSize: strategyParams.wheelSize,
      unitCost,
      maxTickets: strategyParams.wheelMaxTickets,
    });
  } else if (strategyMode === 'singles') {
    $('#strategy-params-bar').innerHTML = `
      <label class="control-pill">
        <span class="pill-label">生成單式注數</span>
        <select id="param-singles-count" class="input-field" style="width:auto;padding:4px 8px">
          ${[1, 2, 3, 5, 6, 8, 10].map((v) => `<option value="${v}" ${strategyParams.singlesCount === v ? 'selected' : ''}>${v} 注單式</option>`).join('')}
        </select>
      </label>
    `;
    state.currentStrategyResult = generateSmartSingles(predictions, {
      count: strategyParams.singlesCount,
      unitCost,
    });
  } else if (strategyMode === 'banker') {
    const minL = 7 - strategyParams.bankerCount;
    if (strategyParams.legCount < minL) strategyParams.legCount = minL;
    $('#strategy-params-bar').innerHTML = `
      <label class="control-pill">
        <span class="pill-label">主膽數目 (1–5)</span>
        <select id="param-banker-count" class="input-field" style="width:auto;padding:4px 8px">
          ${[1, 2, 3, 4, 5].map((v) => `<option value="${v}" ${strategyParams.bankerCount === v ? 'selected' : ''}>${v} 膽</option>`).join('')}
        </select>
      </label>
      <label class="control-pill">
        <span class="pill-label">拖腳數目</span>
        <select id="param-leg-count" class="input-field" style="width:auto;padding:4px 8px">
          ${[2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].filter((v) => v >= minL).map((v) => `<option value="${v}" ${strategyParams.legCount === v ? 'selected' : ''}>拖 ${v} 腳</option>`).join('')}
        </select>
      </label>
    `;
    state.currentStrategyResult = generateBankerStrategy(predictions, {
      bankerCount: strategyParams.bankerCount,
      legCount: strategyParams.legCount,
      unitCost,
    });
  } else {
    $('#strategy-params-bar').innerHTML = `
      <label class="control-pill">
        <span class="pill-label">複式號碼數</span>
        <select id="param-multiple-size" class="input-field" style="width:auto;padding:4px 8px">
          ${[7, 8, 9, 10, 11, 12].map((v) => `<option value="${v}" ${strategyParams.multipleSize === v ? 'selected' : ''}>${v} 字複式</option>`).join('')}
        </select>
      </label>
    `;
    state.currentStrategyResult = generateMultipleStrategy(predictions, {
      poolSize: strategyParams.multipleSize,
      unitCost,
    });
  }

  bindStrategyParamListeners();
  renderStrategyOutput(state.currentStrategyResult);
  renderActuarialSection(state.currentStrategyResult.totalUnits);
}

function renderStrategyOutput(res) {
  let html = `
    <div class="master-quote" style="margin-top:0;margin-bottom:16px">
      <strong>${res.title}：</strong>${res.summary}
    </div>
  `;

  if (res.mode === 'wheel' || res.mode === 'singles') {
    if (res.mode === 'wheel') {
      html += `
        <div class="kpi-grid" style="margin-bottom:14px">
          <div class="kpi-card">
            <div class="kpi-label">精選覆蓋注數</div>
            <div class="kpi-value gold">${res.totalUnits} 注</div>
            <div class="kpi-sub">原全複式需 ${res.fullMultipleUnits} 注</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">總投入成本</div>
            <div class="kpi-value">HK$${res.totalCost.toLocaleString()}</div>
            <div class="kpi-sub">節省 ${res.savingsPct}% 資金</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">3-子集覆蓋率</div>
            <div class="kpi-value gold">${res.coveragePct}%</div>
            <div class="kpi-sub">${res.triplesCovered} / ${res.triplesTotal} 組三連組合</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">母池號碼 (${res.pool.length} 球)</div>
            <div class="ball-row" style="margin-top:6px">${res.pool.map((n) => ballHTML(n, { size: 'sm' })).join('')}</div>
          </div>
        </div>
      `;
    }

    html += `
      <div class="ticket-list">
        ${res.tickets
          .map(
            (t, idx) => `
          <div class="ticket-card">
            <div class="ticket-head">
              <span>第 ${idx + 1} 注 · 綜合分 <strong class="mono">${t.avgComposite}</strong></span>
              <span class="health-badge">結構體檢 ${t.audit.healthScore}/100</span>
            </div>
            <div class="ball-row">${t.numbers.map((n) => ballHTML(n)).join('')}</div>
            <div class="ticket-metrics">
              <span>和值 ${t.audit.sum}</span>
              <span>單雙 ${t.audit.oddEven}</span>
              <span>大小 ${t.audit.bigSmall}</span>
              <span>三色 ${t.audit.colorDiversity}/3</span>
              <span>連號 ${t.audit.consecPairs}對</span>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;
  } else if (res.mode === 'banker') {
    html += `
      <div class="two-col" style="margin-bottom:16px">
        <div class="kpi-card">
          <div class="sub-heading">核心主膽（${res.bankers.length} 膽）</div>
          <div class="ball-row-lg">${res.bankers.map((n) => ballHTML(n, { size: 'lg', extra: true })).join('')}</div>
        </div>
        <div class="kpi-card">
          <div class="sub-heading">配搭拖腳（${res.legs.length} 腳）</div>
          <div class="ball-row">${res.legs.map((n) => ballHTML(n)).join('')}</div>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>命中情境（假設主膽全中）</th><th>頭獎</th><th>三獎</th><th>五獎</th><th>七獎</th></tr>
          </thead>
          <tbody>
            ${res.scenarios
              .map(
                (s) => `
              <tr>
                <td>${s.label}</td>
                <td class="mono">${s.tier1} 注</td>
                <td class="mono">${s.tier3} 注</td>
                <td class="mono">${s.tier5} 注</td>
                <td class="mono">${s.tier7} 注</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (res.mode === 'multiple') {
    html += `
      <div class="kpi-card" style="margin-bottom:16px">
        <div class="sub-heading">${res.pool.length} 字複式精選號碼（共 ${res.totalUnits.toLocaleString()} 注 · HK$${res.totalCost.toLocaleString()}）</div>
        <div class="ball-row-lg">${res.pool.map((n) => ballHTML(n, { size: 'lg' })).join('')}</div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>池中命中正選字數</th><th>頭獎</th><th>三獎</th><th>五獎</th><th>七獎</th><th>最低固定派彩合計</th></tr>
          </thead>
          <tbody>
            ${res.hitMatrix
              .map(
                (row) => `
              <tr>
                <td class="mono">中 ${row.hits} 字</td>
                <td class="mono">${row.tier1} 注</td>
                <td class="mono">${row.tier3} 注</td>
                <td class="mono">${row.tier5} 注</td>
                <td class="mono">${row.tier7} 注</td>
                <td class="mono">HK$${row.minFixedCash.toLocaleString()}${row.tier1 || row.tier3 ? ' ＋浮動彩池' : ''}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  $('#strategy-output').innerHTML = html;
}

function renderActuarialSection(numTickets) {
  const act = computeActuarialModel({
    jackpot: state.jackpotMillions * 1_000_000,
    betUnitCost: state.unitCost,
    numTickets,
  });

  $('#actuarial-summary-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">每注期望值 (EV)</div>
      <div class="kpi-value gold">HK$${act.totalEVPerUnit.toFixed(2)}</div>
      <div class="kpi-sub">每注成本 HK$${act.betUnitCost} · 期望返還率 (RTP) ${act.rtpPercent.toFixed(1)}%</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">本策略組合中獎機率</div>
      <div class="kpi-value">${(act.anyPrizeProbPortfolio * 100).toFixed(2)}%</div>
      <div class="kpi-sub">${numTickets.toLocaleString()} 注至少中一個獎級（單注 1.86%）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">正期望值門檻（獨中計）</div>
      <div class="kpi-value">HK$${(act.breakEvenJackpot / 1_000_000).toFixed(1)}M</div>
      <div class="kpi-sub">頭獎超過此額理論 EV 轉正（未計多人攤分）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">單注收益標準差 (σ)</div>
      <div class="kpi-value">HK$${Math.round(act.stdDev).toLocaleString()}</div>
      <div class="kpi-sub">極高偏態與方差，務必以閒錢輕注參與</div>
    </div>
  `;

  $('#actuarial-tiers-body').innerHTML = act.tiers
    .map(
      (t) => `
      <tr>
        <td><strong>${t.name}</strong></td>
        <td>${t.desc}</td>
        <td class="mono">${t.ways.toLocaleString()}</td>
        <td class="mono">1 / ${t.oneIn.toLocaleString()}</td>
        <td class="mono">HK$${Math.round(t.payout).toLocaleString()}</td>
        <td class="mono">HK$${t.ev.toFixed(4)}</td>
      </tr>`
    )
    .join('');
}

// ==========================================
// 渲染模組五：伍・綜合極簡投注（一版總成）
// ==========================================
function renderUltimateTab() {
  const { stats, drawFengShui: fs, personalDestiny: dest, qimen: qm, predictions, ultimate } = state;

  // 0. 顯示當前起盤時間基準與四柱干支
  const ct = getActiveChartTime();
  const readoutEl = $('#ult-time-readout');
  if (readoutEl) {
    const p = fs.pillars;
    readoutEl.textContent = `${ct.isLive ? '🟢 即時起盤' : '📅 攪珠起盤'}：${ct.shortStamp} ｜ ${p.year.text}年 ${p.month.text}月 ${p.day.text}日 ${p.hour.text}時`;
  }
  $$('#ult-clock-mode-switch .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.clock === state.chartClockMode);
  });
  const refreshBtn = $('#btn-refresh-now-time');
  if (refreshBtn) {
    refreshBtn.classList.toggle('hidden', state.chartClockMode !== 'now');
  }

  // 1. 四大上游模組共識濃縮條
  $('#ult-consensus-strip').innerHTML = `
    <div class="consensus-item">
      <div class="consensus-title">壹・歷史精算統計</div>
      <div class="consensus-val">熱號 ${stats.hotBalls.slice(0, 3).map((b) => String(b.number).padStart(2, '0')).join('・')} ｜ 盲門 ${stats.coldBalls.slice(0, 2).map((b) => String(b.number).padStart(2, '0')).join('・')}</div>
      <div class="consensus-sub">${stats.totalDraws} 期樣本 · χ² 檢定 p=${stats.chiSquarePValue.toFixed(2)}</div>
    </div>
    <div class="consensus-item">
      <div class="consensus-title">貳・風水九宮與紫微</div>
      <div class="consensus-val">旺位【${fs.bestWealthPalace.dir}】· 喜用【${dest.favorablePrimary}/${dest.favorableSecondary}】</div>
      <div class="consensus-sub">紫微偏財運 ${dest.wealthLuckIndex}/100 · 財神位 ${fs.wealthDir}</div>
    </div>
    <div class="consensus-item">
      <div class="consensus-title">貳・奇門遁甲轉盤</div>
      <div class="consensus-val">${qm.juLabel}</div>
      <div class="consensus-sub">生門【${qm.shengMenPalace?.dir}】· 開門【${qm.kaiMenPalace?.dir}】</div>
    </div>
    <div class="consensus-item">
      <div class="consensus-title">參・全維六因子共識</div>
      <div class="consensus-val">焦點前 5：${predictions.top12.slice(0, 5).map((x) => String(x.number).padStart(2, '0')).join('・')}</div>
      <div class="consensus-sub">10,000 次模擬均和值 ${state.mcResult?.avgSum || 150}</div>
    </div>
  `;

  // 2. 動態參數輸入（依 單式 / 複式 / 膽拖 切換）
  const hasCustom = Boolean(ultimate.customBankers || ultimate.customLegs || ultimate.customPool);
  $('#btn-reset-ult-auto').classList.toggle('hidden', !hasCustom);

  if (ultimate.mode === 'single') {
    $('#ult-dynamic-inputs').innerHTML = `
      <div>
        <div class="ult-label">第二步：揀要幾多注單式（預設極簡 1 注）</div>
        <div class="stepper-box">
          <button type="button" class="stepper-btn" data-step="singleCount" data-delta="-1">−</button>
          <input type="number" id="ult-in-single" min="1" max="10" value="${ultimate.singleCount}" />
          <button type="button" class="stepper-btn" data-step="singleCount" data-delta="1">＋</button>
          <span style="font-size:0.8rem;color:var(--text-secondary)">注（每注 6 字）</span>
        </div>
      </div>
    `;
    $('#ult-quick-presets').innerHTML = `
      <span class="ult-label" style="margin:0">快捷：</span>
      ${[1, 2, 3, 5]
        .map(
          (v) =>
            `<button type="button" class="quick-chip ${ultimate.singleCount === v ? 'active' : ''}" data-qsingle="${v}">${v === 1 ? '極簡 1 注終極心水' : `${v} 注精選`}</button>`
        )
        .join('')}
    `;
    state.currentUltimateResult = generateSmartSingles(predictions, {
      count: ultimate.singleCount,
      unitCost: ultimate.unitCost,
    });
  } else if (ultimate.mode === 'multiple') {
    const activePoolLen = ultimate.customPool ? ultimate.customPool.length : ultimate.multipleSize;
    $('#ult-dynamic-inputs').innerHTML = `
      <div>
        <div class="ult-label">第二步：自由揀複式買幾多個號碼（7–15 字）</div>
        <div class="stepper-box">
          <button type="button" class="stepper-btn" data-step="multipleSize" data-delta="-1">−</button>
          <input type="number" id="ult-in-mult" min="7" max="15" value="${activePoolLen}" />
          <button type="button" class="stepper-btn" data-step="multipleSize" data-delta="1">＋</button>
          <span style="font-size:0.8rem;color:var(--text-secondary)">個號碼</span>
        </div>
      </div>
    `;
    $('#ult-quick-presets').innerHTML = `
      <span class="ult-label" style="margin:0">常用複式：</span>
      ${[7, 8, 9, 10, 12]
        .map(
          (v) =>
            `<button type="button" class="quick-chip ${activePoolLen === v ? 'active' : ''}" data-qmult="${v}">${v} 字複式</button>`
        )
        .join('')}
    `;
    state.currentUltimateResult = generateMultipleStrategy(predictions, {
      poolSize: ultimate.multipleSize,
      unitCost: ultimate.unitCost,
      customPool: ultimate.customPool,
    });
  } else {
    // 膽拖（1–5 膽 × 任意腳數，自動保護 膽 + 腳 >= 7）
    const minLegs = 7 - ultimate.bankerCount;
    const maxLegs = 49 - ultimate.bankerCount;
    if (ultimate.legCount < minLegs) ultimate.legCount = minLegs;
    if (ultimate.legCount > maxLegs) ultimate.legCount = maxLegs;

    $('#ult-dynamic-inputs').innerHTML = `
      <div>
        <div class="ult-label">主膽數目（1–5 膽）</div>
        <div class="stepper-box">
          <button type="button" class="stepper-btn" data-step="bankerCount" data-delta="-1">−</button>
          <input type="number" id="ult-in-banker" min="1" max="5" value="${ultimate.bankerCount}" />
          <button type="button" class="stepper-btn" data-step="bankerCount" data-delta="1">＋</button>
          <span style="font-size:0.8rem;color:var(--text-secondary)">膽</span>
        </div>
      </div>
      <div>
        <div class="ult-label">拖腳數目（${minLegs}–${maxLegs} 腳）</div>
        <div class="stepper-box">
          <button type="button" class="stepper-btn" data-step="legCount" data-delta="-1">−</button>
          <input type="number" id="ult-in-leg" min="${minLegs}" max="${maxLegs}" value="${ultimate.legCount}" />
          <button type="button" class="stepper-btn" data-step="legCount" data-delta="1">＋</button>
          <span style="font-size:0.8rem;color:var(--text-secondary)">腳</span>
        </div>
      </div>
    `;
    const presets = [
      [1, 6],
      [2, 6],
      [3, 7],
      [4, 8],
      [5, 6],
      [5, 10],
      [5, 15],
    ];
    $('#ult-quick-presets').innerHTML = `
      <span class="ult-label" style="margin:0">常用膽拖：</span>
      ${presets
        .map(
          ([b, l]) =>
            `<button type="button" class="quick-chip ${ultimate.bankerCount === b && ultimate.legCount === l ? 'active' : ''}" data-qb="${b}" data-ql="${l}">${b}膽拖${l}腳</button>`
        )
        .join('')}
    `;
    state.currentUltimateResult = generateBankerStrategy(predictions, {
      bankerCount: ultimate.bankerCount,
      legCount: ultimate.legCount,
      unitCost: ultimate.unitCost,
      customBankers: ultimate.customBankers,
      customLegs: ultimate.customLegs,
    });
  }

  // 3. 選號手動微調面板（按需展開）
  renderUltimateCustomPicker();

  // 4. 渲染極簡結果卡片
  renderUltimateResultCard(state.currentUltimateResult);

  // 綁定動態生成的輸入與按鈕事件
  bindUltimateDynamicListeners();
}

function renderUltimateCustomPicker() {
  const wrap = $('#ult-custom-picker-wrap');
  const { ultimate, currentUltimateResult: res } = state;
  if (!ultimate.pickerOpen || ultimate.mode === 'single') {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');

  if (ultimate.mode === 'banker') {
    const activeBankers = new Set(res.bankers);
    const activeLegs = new Set(res.legs);
    wrap.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div class="sub-heading" style="margin:0">手動點選微調號碼（金色＝主膽，藍色＝拖腳）</div>
        <div class="segmented" id="ult-picker-target-switch">
          <button type="button" class="seg-btn ${ultimate.pickerTarget === 'banker' ? 'active' : ''}" data-ptarget="banker">點選設定「主膽」</button>
          <button type="button" class="seg-btn ${ultimate.pickerTarget === 'leg' ? 'active' : ''}" data-ptarget="leg">點選設定「拖腳」</button>
        </div>
      </div>
      <div class="picker-49-grid">
        ${Array.from({ length: 49 }, (_, i) => i + 1)
          .map((n) => {
            const cls = activeBankers.has(n) ? 'sel-banker' : activeLegs.has(n) ? 'sel-leg' : '';
            return `<button type="button" class="pick-btn ${cls}" data-picknum="${n}">${String(n).padStart(2, '0')}</button>`;
          })
          .join('')}
      </div>
    `;
  } else {
    const activePool = new Set(res.pool);
    wrap.innerHTML = `
      <div class="sub-heading" style="margin:0">手動點選微調複式號碼（已選 ${activePool.size} 個，需 7–15 個）</div>
      <div class="picker-49-grid">
        ${Array.from({ length: 49 }, (_, i) => i + 1)
          .map((n) => {
            const cls = activePool.has(n) ? 'sel-banker' : '';
            return `<button type="button" class="pick-btn ${cls}" data-picknum="${n}">${String(n).padStart(2, '0')}</button>`;
          })
          .join('')}
      </div>
    `;
  }
}

function renderUltimateResultCard(res) {
  const { predictions, ultimate } = state;
  const act = computeActuarialModel({
    jackpot: state.jackpotMillions * 1_000_000,
    betUnitCost: ultimate.unitCost,
    numTickets: res.totalUnits,
  });

  const ballWithScore = (n, { size = 'xl', extra = false } = {}) => {
    const p = predictions.byNumber[n];
    return `
      <div class="ult-ball-wrap">
        ${ballHTML(n, { size, extra })}
        <span class="ult-ball-score">綜${p.composite}</span>
      </div>
    `;
  };

  let bodyHtml = '';

  if (res.mode === 'banker') {
    bodyHtml = `
      <div class="ult-ball-group">
        <div class="sub-heading">核心主膽（${res.bankers.length} 膽 · 全維數理 × 風水 × 紫微 × 奇門最強共振）</div>
        <div class="ball-row-lg">${res.bankers.map((n) => ballWithScore(n, { size: 'xl', extra: true })).join('')}</div>
      </div>
      <div class="ult-ball-group">
        <div class="sub-heading">配搭拖腳（${res.legs.length} 腳 · 綜合評分最高排位）</div>
        <div class="ball-row-lg">${res.legs.map((n) => ballWithScore(n, { size: 'lg' })).join('')}</div>
      </div>
      ${
        res.expandedTickets.length > 0
          ? `
        <div class="divider"></div>
        <div class="sub-heading">完整展開注項明細（共 ${res.expandedTickets.length} 注，方便直接照抄投注）</div>
        <div class="ult-expanded-list">
          ${res.expandedTickets
            .map(
              (nums, i) => `
            <div class="ult-mini-ticket">
              <span class="mono" style="color:var(--text-muted);font-size:0.78rem">#${String(i + 1).padStart(2, '0')}</span>
              <div class="ball-row">${nums.map((n) => ballHTML(n, { size: 'sm', extra: res.bankers.includes(n) })).join('')}</div>
            </div>`
            )
            .join('')}
        </div>
      `
          : ''
      }
      <div class="divider"></div>
      <div class="sub-heading">命中情境速查（假設 ${res.bankers.length} 膽全中）</div>
      <div class="meta-chips-box">
        ${res.scenarios
          .map(
            (s) =>
              `<div class="meta-chip">${s.label}：<strong>${s.tier1 ? `頭獎 ${s.tier1}注 ` : ''}${s.tier3 ? `三獎 ${s.tier3}注 ` : ''}${s.tier5 ? `五獎 ${s.tier5}注 ` : ''}${s.tier7 ? `七獎 ${s.tier7}注` : ''}</strong></div>`
          )
          .join('')}
      </div>
    `;
  } else if (res.mode === 'multiple') {
    bodyHtml = `
      <div class="ult-ball-group">
        <div class="sub-heading">${res.pool.length} 字複式終極選號</div>
        <div class="ball-row-lg">${res.pool.map((n) => ballWithScore(n, { size: 'xl' })).join('')}</div>
      </div>
      <div class="meta-chips-box">
        ${res.hitMatrix
          .map(
            (r) =>
              `<div class="meta-chip">中 ${r.hits} 字：<strong>${r.tier1 ? `頭獎 ${r.tier1}注 ` : ''}${r.tier3 ? `三獎 ${r.tier3}注 ` : ''}${r.tier5 ? `五獎 ${r.tier5}注 ` : ''}${r.tier7 ? `七獎 ${r.tier7}注` : ''}</strong></div>`
          )
          .join('')}
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="ult-ball-group">
        <div class="sub-heading">${res.tickets.length === 1 ? '全維極簡 1 注終極心水號碼' : `精選 ${res.tickets.length} 注單式心水`}</div>
        <div style="display:flex;flex-direction:column;gap:12px">
          ${res.tickets
            .map(
              (t, idx) => `
            <div class="ticket-card">
              <div class="ticket-head">
                <span>第 ${idx + 1} 注 · 六維均分 <strong class="mono">${t.avgComposite}</strong></span>
                <span class="health-badge">結構體檢 ${t.audit.healthScore}/100 · 和值 ${t.audit.sum} · 單雙 ${t.audit.oddEven}</span>
              </div>
              <div class="ball-row-lg">${t.numbers.map((n) => ballWithScore(n, { size: res.tickets.length === 1 ? 'xl' : 'lg' })).join('')}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  // 主膽／核心號碼嘅一句濃縮理由
  const highlightNums = res.mode === 'banker' ? res.bankers : res.mode === 'multiple' ? res.pool.slice(0, 6) : res.tickets[0].numbers;
  const reasonsHtml = highlightNums
    .map((n) => {
      const p = predictions.byNumber[n];
      return `<div class="meta-chip"><strong>${String(n).padStart(2, '0')}號</strong>（${p.zodiac}・${p.element}）：數理 ${p.mathScore} / 風水 ${p.subScores.fengshui} / 紫微 ${p.subScores.ziwei} / 奇門 ${p.subScores.qimen}</div>`;
    })
    .join('');

  $('#ult-result-display').innerHTML = `
    <div class="ult-result-card">
      <div class="ult-summary-strip">
        <div>
          <div class="hero-eyebrow">${res.title} · ${ultimate.unitCost === 5 ? '半注 HK$5' : '全注 HK$10'}</div>
          <div class="ult-cost-big">HK$${res.totalCost.toLocaleString()} <span style="font-size:0.95rem;color:var(--text-secondary);font-weight:600">（共 ${res.totalUnits.toLocaleString()} 注）</span></div>
        </div>
        <div class="meta-chips-box" style="margin:0">
          <div class="meta-chip">組合中獎總機率：<strong class="mono">${(act.anyPrizeProbPortfolio * 100).toFixed(2)}%</strong></div>
          ${res.mode === 'banker' ? `<div class="meta-chip">比同等複式節省：<strong class="mono">${res.savingsPct}%</strong></div>` : ''}
        </div>
      </div>

      ${bodyHtml}

      <div class="divider"></div>
      <div class="sub-heading">核心選號六維依據（點擊任一號球可看完整剖析）</div>
      <div class="meta-chips-box">${reasonsHtml}</div>
    </div>
  `;
}

function bindUltimateDynamicListeners() {
  const { ultimate } = state;

  // 加減按鈕
  $$('#ult-dynamic-inputs .stepper-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.step;
      const delta = Number(btn.dataset.delta);
      ultimate.customBankers = null;
      ultimate.customLegs = null;
      ultimate.customPool = null;
      if (key === 'singleCount') {
        ultimate.singleCount = Math.max(1, Math.min(10, ultimate.singleCount + delta));
      } else if (key === 'multipleSize') {
        ultimate.multipleSize = Math.max(7, Math.min(15, ultimate.multipleSize + delta));
      } else if (key === 'bankerCount') {
        ultimate.bankerCount = Math.max(1, Math.min(5, ultimate.bankerCount + delta));
      } else if (key === 'legCount') {
        const minL = 7 - ultimate.bankerCount;
        const maxL = 49 - ultimate.bankerCount;
        ultimate.legCount = Math.max(minL, Math.min(maxL, ultimate.legCount + delta));
      }
      saveUserPrefs();
      renderUltimateTab();
    });
  });

  // 數字框直接輸入
  const bindNum = (id, fn) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      ultimate.customBankers = null;
      ultimate.customLegs = null;
      ultimate.customPool = null;
      fn(Number(el.value));
      saveUserPrefs();
      renderUltimateTab();
    });
  };
  bindNum('#ult-in-single', (v) => { ultimate.singleCount = Math.max(1, Math.min(10, v || 1)); });
  bindNum('#ult-in-mult', (v) => { ultimate.multipleSize = Math.max(7, Math.min(15, v || 8)); });
  bindNum('#ult-in-banker', (v) => { ultimate.bankerCount = Math.max(1, Math.min(5, v || 2)); });
  bindNum('#ult-in-leg', (v) => {
    const minL = 7 - ultimate.bankerCount;
    const maxL = 49 - ultimate.bankerCount;
    ultimate.legCount = Math.max(minL, Math.min(maxL, v || minL));
  });

  // 快捷組合按鈕
  $$('#ult-quick-presets .quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      ultimate.customBankers = null;
      ultimate.customLegs = null;
      ultimate.customPool = null;
      if (chip.dataset.qsingle) ultimate.singleCount = Number(chip.dataset.qsingle);
      if (chip.dataset.qmult) ultimate.multipleSize = Number(chip.dataset.qmult);
      if (chip.dataset.qb && chip.dataset.ql) {
        ultimate.bankerCount = Number(chip.dataset.qb);
        ultimate.legCount = Number(chip.dataset.ql);
      }
      saveUserPrefs();
      renderUltimateTab();
    });
  });

  // 微調選號目標切換（主膽 vs 拖腳）
  $$('#ult-picker-target-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ultimate.pickerTarget = btn.dataset.ptarget;
      renderUltimateCustomPicker();
      bindUltimateDynamicListeners();
    });
  });

  // 1-49 手動微調點選
  $$('#ult-custom-picker-wrap .pick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.picknum);
      const res = state.currentUltimateResult;
      if (ultimate.mode === 'banker') {
        const bankers = [...res.bankers];
        const legs = [...res.legs];
        if (ultimate.pickerTarget === 'banker') {
          const idx = bankers.indexOf(n);
          if (idx >= 0) {
            if (bankers.length <= 1) {
              showToast('最少需要保留 1 個主膽');
              return;
            }
            bankers.splice(idx, 1);
          } else {
            if (bankers.length >= 5) {
              showToast('膽拖最多只可設 5 個主膽，請先取消其中一個主膽');
              return;
            }
            const lIdx = legs.indexOf(n);
            if (lIdx >= 0) legs.splice(lIdx, 1);
            bankers.push(n);
          }
          ultimate.bankerCount = bankers.length;
          ultimate.legCount = Math.max(7 - bankers.length, legs.length);
          ultimate.customBankers = bankers;
          ultimate.customLegs = legs.length >= 7 - bankers.length ? legs : null;
        } else {
          if (bankers.includes(n)) {
            showToast(`${String(n).padStart(2, '0')} 號目前為主膽，請先切換到主膽取消`);
            return;
          }
          const idx = legs.indexOf(n);
          const minL = 7 - bankers.length;
          if (idx >= 0) {
            if (legs.length <= minL) {
              showToast(`${bankers.length} 膽最少需要 ${minL} 隻拖腳`);
              return;
            }
            legs.splice(idx, 1);
          } else {
            legs.push(n);
          }
          ultimate.legCount = legs.length;
          ultimate.customBankers = bankers;
          ultimate.customLegs = legs;
        }
      } else if (ultimate.mode === 'multiple') {
        const pool = [...res.pool];
        const idx = pool.indexOf(n);
        if (idx >= 0) {
          if (pool.length <= 7) {
            showToast('複式最少需要 7 個號碼');
            return;
          }
          pool.splice(idx, 1);
        } else {
          if (pool.length >= 15) {
            showToast('複式微調上限為 15 個號碼');
            return;
          }
          pool.push(n);
        }
        ultimate.multipleSize = pool.length;
        ultimate.customPool = pool;
      }
      renderUltimateTab();
    });
  });
}

// ==========================================
// 號碼深度剖析彈窗（含奇門遁甲評分）
// ==========================================
function openBallInspector(num) {
  const b = state.stats.balls[num];
  const pred = state.predictions.byNumber[num];
  if (!b || !pred) return;

  const partners = [];
  for (let m = 1; m <= 49; m++) {
    if (m !== num && state.stats.coMatrix[num][m] > 0) {
      partners.push({ m, count: state.stats.coMatrix[num][m] });
    }
  }
  partners.sort((x, y) => y.count - x.count);

  $('#ball-modal-body').innerHTML = `
    <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px">
      ${ballHTML(num, { size: 'lg', clickable: false })}
      <div>
        <h2 id="ball-modal-title" class="card-title">${String(num).padStart(2, '0')} 號全息剖析（${COLOR_LABELS[b.color]}）</h2>
        <div class="card-desc">生肖：${b.zodiac} · 五行：${b.element} · 飛星：${b.flyingStar.name} · 奇門：${pred.qimenNote}</div>
      </div>
    </div>

    <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr);margin-bottom:14px">
      <div class="kpi-card">
        <div class="kpi-label">歷史出現次數</div>
        <div class="kpi-value">${b.mainCount} 次 <span style="font-size:0.8rem;color:var(--text-muted)">(+特別 ${b.extraCount})</span></div>
        <div class="kpi-sub">Z-Score = ${b.zScore >= 0 ? '+' : ''}${b.zScore.toFixed(2)} · 近30期 ${b.recent30Count} 次</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">遺漏週期狀態</div>
        <div class="kpi-value gold">遺漏 ${b.currentGap} 期</div>
        <div class="kpi-sub">平均間隔 ${b.avgGap.toFixed(1)} 期 · 最大遺漏 ${b.maxGap} 期</div>
      </div>
    </div>

    <div class="sub-heading">全維六因子評分拆解（綜合分 ${pred.composite} / 100）</div>
    <div class="meta-chips-box" style="margin-bottom:14px">
      <div class="meta-chip">貝葉斯頻率：<strong>${pred.subScores.bayesian}</strong></div>
      <div class="meta-chip">遺漏回歸：<strong>${pred.subScores.overdue}</strong></div>
      <div class="meta-chip">共現關聯：<strong>${pred.subScores.cooccurrence}</strong></div>
      <div class="meta-chip">風水九宮：<strong>${pred.subScores.fengshui}</strong></div>
      <div class="meta-chip">紫微八字：<strong>${pred.subScores.ziwei}</strong></div>
      <div class="meta-chip">奇門遁甲：<strong>${pred.subScores.qimen}</strong></div>
    </div>

    <div class="sub-heading">歷史最常同出搭檔號碼</div>
    <div class="pair-chips">
      ${partners
        .slice(0, 5)
        .map((p) => `<div class="pair-chip">${ballHTML(p.m, { size: 'sm' })}<span>同出 <b>${p.count}</b> 次</span></div>`)
        .join('') || '<span class="card-desc">尚無足夠共現資料</span>'}
    </div>
  `;

  $('#ball-modal').classList.remove('hidden');
}

// ==========================================
// 通用複製投注單工具
// ==========================================
async function copyBetSlip(res, headerTag) {
  if (!res) return;
  const lines = [
    `【天機算・六合玄數】${headerTag} (${state.drawDate})`,
    `玩法：${res.title}｜總注數：${res.totalUnits.toLocaleString()} 注｜金額：HK$${res.totalCost.toLocaleString()}`,
  ];
  if (res.tickets) {
    res.tickets.forEach((t, i) => {
      lines.push(`第 ${i + 1} 注：${t.numbers.map((n) => String(n).padStart(2, '0')).join(' - ')}`);
    });
  } else if (res.mode === 'banker') {
    lines.push(`主膽 (${res.bankers.length})：${res.bankers.map((n) => String(n).padStart(2, '0')).join(', ')}`);
    lines.push(`拖腳 (${res.legs.length})：${res.legs.map((n) => String(n).padStart(2, '0')).join(', ')}`);
    if (res.expandedTickets?.length) {
      lines.push('--- 展開注項 ---');
      res.expandedTickets.forEach((nums, i) => {
        lines.push(`#${i + 1}：${nums.map((n) => String(n).padStart(2, '0')).join(' - ')}`);
      });
    }
  } else if (res.mode === 'multiple') {
    lines.push(`複式號碼 (${res.pool.length})：${res.pool.map((n) => String(n).padStart(2, '0')).join(', ')}`);
  }
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast('投注單已複製到剪貼簿');
  } catch {
    showToast('瀏覽器限制剪貼簿存取，請直接抄錄號碼');
  }
}

function bindStrategyParamListeners() {
  const bind = (id, key) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      state.strategyParams[key] = Number(el.value);
      renderStrategyTab();
    });
  };
  bind('#param-wheel-size', 'wheelSize');
  bind('#param-wheel-max', 'wheelMaxTickets');
  bind('#param-singles-count', 'singlesCount');
  bind('#param-banker-count', 'bankerCount');
  bind('#param-leg-count', 'legCount');
  bind('#param-multiple-size', 'multipleSize');
}

function renderAll() {
  recomputeAll();
  renderStatsTab();
  renderMetaphysicsTab();
  renderPredictorTab();
  renderStrategyTab();
  renderUltimateTab();
  renderFundTab();
}

// ==========================================
// 渲染模組六：陸・投資基金（帳本、對獎結算與歷史回測）
// ==========================================
function depositStrategyToFund(strategyRes, sourceLabel = '第五頁綜合極簡投注') {
  if (!strategyRes) return;
  const ct = getActiveChartTime();
  const entry = createFundEntryFromStrategy(strategyRes, {
    targetDate: state.drawDate,
    targetDrawId: `下期 (${state.drawDate.slice(5)})`,
    note: `${sourceLabel} · 起盤：${ct.shortStamp}`,
  });
  state.fund.entries.unshift(entry);
  saveFundState(state.fund);
  renderFundTab();
  showToast(`已將「${entry.title}」（HK$${entry.totalCost.toLocaleString()}）存入投資基金！`);
}

function parseSettleDrawInputs() {
  const rawNums = ($('#fund-settle-nums')?.value || '').trim().split(/[\s,，;、]+/).filter(Boolean).map(Number);
  const extra = Number($('#fund-settle-extra')?.value);
  const jackpotM = Math.max(8, Math.min(300, Number($('#fund-settle-jackpot')?.value) || 8));
  if (rawNums.length !== 6 || rawNums.some((n) => !Number.isInteger(n) || n < 1 || n > 49)) {
    return { ok: false, error: '請輸入 6 個 1 至 49 之正選攪出號碼（空格或逗號分隔）' };
  }
  if (!Number.isInteger(extra) || extra < 1 || extra > 49) {
    return { ok: false, error: '請輸入 1 至 49 之特別號碼' };
  }
  if (new Set([...rawNums, extra]).size !== 7) {
    return { ok: false, error: '6 個正選號碼同特別號碼唔可以重複' };
  }
  return {
    ok: true,
    numbers: rawNums.sort((a, b) => a - b),
    extra,
    payoutConfig: { ...state.fund.payoutConfig, 1: jackpotM * 1_000_000 },
  };
}

function renderFundTab() {
  const fund = state.fund;
  const metrics = computeFundMetrics(fund);

  const pendingBadge = $('#badge-fund-pending');
  if (pendingBadge) {
    pendingBadge.textContent = String(metrics.pendingCount);
    pendingBadge.classList.toggle('hidden', metrics.pendingCount === 0);
  }
  const mobPendingBadge = $('#mob-badge-fund-pending');
  if (mobPendingBadge) {
    mobPendingBadge.textContent = String(metrics.pendingCount);
    mobPendingBadge.classList.toggle('hidden', metrics.pendingCount === 0);
  }

  const capInput = $('#fund-capital-input');
  if (capInput && document.activeElement !== capInput) {
    capInput.value = fund.initialCapital;
  }

  const netCls = metrics.netPnL > 0 ? 'pnl-pos' : metrics.netPnL < 0 ? 'pnl-neg' : 'gold';
  const netSign = metrics.netPnL > 0 ? '+' : '';
  const roiSign = metrics.roiPct > 0 ? '+' : '';
  $('#fund-kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">現有基金淨值 (NAV)</div>
      <div class="kpi-value gold">HK$${metrics.currentNAV.toLocaleString()}</div>
      <div class="kpi-sub">起始本金 HK$${metrics.initialCapital.toLocaleString()} · 可用現金 HK$${metrics.availableCash.toLocaleString()}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">累計淨賺蝕 / 總回報率</div>
      <div class="kpi-value ${netCls}">${netSign}HK$${metrics.netPnL.toLocaleString()}</div>
      <div class="kpi-sub">已結算 ROI：<strong class="mono ${netCls}">${roiSign}${metrics.roiPct}%</strong>（最高單期 ${metrics.bestSingleNet >= 0 ? '+' : ''}HK$${metrics.bestSingleNet.toLocaleString()}）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">累計總投入 vs 總派彩</div>
      <div class="kpi-value">HK$${metrics.totalPayout.toLocaleString()}</div>
      <div class="kpi-sub">已結算成本 HK$${metrics.totalSettledStaked.toLocaleString()} · 待開獎凍結 HK$${metrics.totalPendingStaked.toLocaleString()}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">投資期數與中獎勝率</div>
      <div class="kpi-value">${metrics.settledCount} 已結｜${metrics.pendingCount} 待開</div>
      <div class="kpi-sub">中獎期數率 ${metrics.hitRatePct}% · 淨賺期數率 ${metrics.profitRatePct}%</div>
    </div>
  `;

  $('#fund-equity-chart').innerHTML = renderEquityCurveSVG(metrics.equityPoints, {
    baseline: metrics.initialCapital,
    labelPrefix: 'HK$',
  });

  const histSel = $('#fund-history-draw-select');
  if (histSel) {
    const prevVal = histSel.value;
    histSel.innerHTML = state.draws
      .slice(0, 40)
      .map(
        (d, idx) =>
          `<option value="${idx}">${d.id}（${d.date}）：${d.numbers.join(', ')} ＋ ${d.extra}</option>`
      )
      .join('');
    if (prevVal && Number(prevVal) < 40) histSel.value = prevVal;
  }

  $('#fund-ledger-subtitle').textContent = `目前共 ${fund.entries.length} 筆組合紀錄（${metrics.pendingCount} 筆待開獎，${metrics.settledCount} 筆已結算），自動儲存於本機。`;

  const ledgerWrap = $('#fund-ledger-wrap');
  if (fund.entries.length === 0) {
    ledgerWrap.innerHTML = `
      <div class="empty-fund-box">
        <div style="font-size:1rem;font-weight:700;color:var(--gold-bright);margin-bottom:6px">基金暫時未有投資組合紀錄</div>
        <p style="margin:0 0 12px;font-size:0.86rem">你可以按上方「＋ 存入第五頁當前組合」，或者去「肆・精算策略」／「伍・綜合極簡投注」生成新組合後按「＋ 存入投資基金」，即可開始追蹤每期輸贏賺蝕。</p>
      </div>
    `;
  } else {
    ledgerWrap.innerHTML = fund.entries
      .map((e) => {
        const s = e.settlement;
        const badgeHtml =
          e.status === 'pending'
            ? '<span class="status-badge pending">待開獎</span>'
            : s.netProfit >= 0
            ? '<span class="status-badge settled-win">已結算・獲利</span>'
            : '<span class="status-badge settled-loss">已結算・虧損</span>';

        const drawnSet = s ? new Set(s.drawnNumbers) : null;
        const getBallHitState = (n) => {
          if (!s) return null;
          if (drawnSet.has(n)) return 'main';
          if (n === s.extraNumber) return 'extra';
          return 'miss';
        };

        // 收集該組合涵蓋的全部號碼（供對獎開出號碼反向標註）
        const entryBallSet = new Set();
        if (e.mode === 'banker') {
          (e.bankers || []).forEach((n) => entryBallSet.add(n));
          (e.legs || []).forEach((n) => entryBallSet.add(n));
        } else if (e.mode === 'multiple') {
          (e.pool || []).forEach((n) => entryBallSet.add(n));
        } else {
          (e.tickets || []).forEach((t) => t.forEach((n) => entryBallSet.add(n)));
        }

        let numsHtml = '';
        if (e.mode === 'banker') {
          numsHtml = `
            <div class="ball-row"><span class="matrix-meta">膽 (${e.bankers.length})：</span>${e.bankers.map((n) => ballHTML(n, { size: 'sm', extra: !s, hit: getBallHitState(n) })).join('')}</div>
            <div class="ball-row"><span class="matrix-meta">拖 (${e.legs.length})：</span>${e.legs.map((n) => ballHTML(n, { size: 'sm', hit: getBallHitState(n) })).join('')}</div>
          `;
        } else if (e.mode === 'multiple') {
          numsHtml = `
            <div class="ball-row"><span class="matrix-meta">複式 (${e.pool.length}字)：</span>${e.pool.map((n) => ballHTML(n, { size: 'sm', hit: getBallHitState(n) })).join('')}</div>
          `;
        } else {
          const allTickets = (e.tickets || []).map((nums, idx) => {
            let mHits = 0;
            let eHit = false;
            if (s) {
              for (const n of nums) {
                if (drawnSet.has(n)) mHits++;
                else if (n === s.extraNumber) eHit = true;
              }
            }
            return { nums, idx, mHits, eHit, won: mHits >= 3 };
          });
          const renderTicketRow = (t) => {
            const hitTag = s
              ? `<span class="ticket-hit-pill ${t.won ? 'won' : ''}">${t.mHits > 0 || t.eHit ? `中${t.mHits}字${t.eHit ? '+特' : ''}` : '未中'}</span>`
              : '';
            return `<div class="ball-row"><span class="matrix-meta mono">#${t.idx + 1}</span>${t.nums.map((n) => ballHTML(n, { size: 'sm', hit: getBallHitState(n) })).join('')}${hitTag}</div>`;
          };
          // 若有中獎注項，優先展示所有中獎注及前 6 注；其餘可展開檢視
          const sortedForDisplay = s
            ? [...allTickets].sort((a, b) => Number(b.won) - Number(a.won) || b.mHits - a.mHits || a.idx - b.idx)
            : allTickets;
          const visibleCount = Math.max(6, sortedForDisplay.filter((t) => t.won).length);
          const headRows = sortedForDisplay.slice(0, visibleCount);
          const restRows = sortedForDisplay.slice(visibleCount);
          numsHtml =
            headRows.map(renderTicketRow).join('') +
            (restRows.length > 0
              ? `<details class="fund-more-tickets"><summary>展開其餘 ${restRows.length} 注單式組合</summary><div class="fund-entry-numbers">${restRows.map(renderTicketRow).join('')}</div></details>`
              : '');
        }

        // 若已結算，加上清晰命中統計條＋圖例說明
        let hitSummaryHtml = '';
        if (s) {
          const matchedMain = s.drawnNumbers.filter((n) => entryBallSet.has(n));
          const matchedExtra = entryBallSet.has(s.extraNumber);
          const summaryParts = [];
          if (matchedMain.length > 0) {
            summaryParts.push(`<strong style="color:#4ADE80">正選中 ${matchedMain.length} 個（${matchedMain.map((n) => String(n).padStart(2, '0')).join('、')}）</strong>`);
          }
          if (matchedExtra) {
            summaryParts.push(`<strong style="color:#E879F9">特別號中（${String(s.extraNumber).padStart(2, '0')}）</strong>`);
          }
          const summaryText = summaryParts.length > 0 ? summaryParts.join(' ＋ ') : '<span>本期未命中任何開獎號碼</span>';
          hitSummaryHtml = `
            <div class="hit-summary-bar">
              <div>命中統計：${summaryText}</div>
              <div class="hit-legend">
                <span class="hit-dot-main">🟢 綠圈✓＝中正選</span>
                <span class="hit-dot-extra">🟣 紫圈特＝中特別號</span>
                <span>灰暗＝未中</span>
              </div>
            </div>
          `;
        }

        let settleHtml = '';
        if (s) {
          const pnlCls = s.netProfit >= 0 ? 'pnl-pos' : 'pnl-neg';
          const tiersText =
            s.breakdown.length > 0
              ? s.breakdown.map((b) => `${b.name}×${b.count}（HK$${b.subtotal.toLocaleString()}）`).join('、')
              : '未中獎（0 注中獎）';
          settleHtml = `
            ${hitSummaryHtml}
            <div class="fund-entry-foot">
              <div>
                <div class="ball-row fund-drawn-row" style="margin-bottom:4px">
                  <span class="matrix-meta">對獎開出：</span>
                  ${s.drawnNumbers.map((n) => ballHTML(n, { size: 'sm', clickable: false, hit: entryBallSet.has(n) ? 'main' : null })).join('')}
                  <span class="plus-sep">＋</span>
                  ${ballHTML(s.extraNumber, { size: 'sm', extra: !entryBallSet.has(s.extraNumber), clickable: false, hit: entryBallSet.has(s.extraNumber) ? 'extra' : null })}
                </div>
                <div class="matrix-meta">獎級明細：<strong style="color:var(--text-primary)">${tiersText}</strong></div>
              </div>
              <div style="text-align:right">
                <div class="mono" style="font-size:0.82rem;color:var(--text-secondary)">派彩 HK$${s.totalPayout.toLocaleString()} ／ 成本 HK$${e.totalCost.toLocaleString()}</div>
                <div class="mono ${pnlCls}" style="font-size:1.15rem">${s.netProfit >= 0 ? '+' : ''}HK$${s.netProfit.toLocaleString()} (${s.roiPct >= 0 ? '+' : ''}${s.roiPct}%)</div>
              </div>
            </div>
          `;
        } else {
          settleHtml = `
            <div class="fund-entry-foot">
              <span class="matrix-meta">${e.note || '等待開獎對獎中'}</span>
              <span class="mono" style="color:var(--gold-bright);font-weight:700">投入成本：HK$${e.totalCost.toLocaleString()}（${e.totalUnits.toLocaleString()} 注 × HK$${e.unitCost}）</span>
            </div>
          `;
        }

        return `
          <div class="fund-entry-card">
            <div class="fund-entry-head">
              <div>
                <strong>${e.title}</strong>
                <span class="matrix-meta mono" style="margin-left:8px">${e.targetDrawId || e.targetDate}</span>
                <span style="margin-left:8px">${badgeHtml}</span>
              </div>
              <div class="inline-actions">
                <button type="button" class="btn btn-gold-outline" style="padding:5px 10px;font-size:0.78rem" data-fund-settle-id="${e.id}">${s ? '重新對獎' : '單筆結算'}</button>
                <button type="button" class="btn btn-danger-outline" style="padding:5px 10px;font-size:0.78rem" data-fund-del-id="${e.id}">刪除</button>
              </div>
            </div>
            <div class="fund-entry-numbers">${numsHtml}</div>
            ${settleHtml}
          </div>
        `;
      })
      .join('');

    $$('[data-fund-settle-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parsed = parseSettleDrawInputs();
        const fb = $('#fund-settle-feedback');
        if (!parsed.ok) {
          fb.className = 'form-feedback err';
          fb.textContent = `單筆結算提示：請先於上方輸入開獎號碼（${parsed.error}）`;
          $('#fund-settle-nums')?.focus();
          return;
        }
        const entry = state.fund.entries.find((x) => x.id === btn.dataset.fundSettleId);
        if (!entry) return;
        entry.settlement = evaluatePortfolioAgainstDraw(entry, parsed.numbers, parsed.extra, parsed.payoutConfig);
        entry.status = 'settled';
        saveFundState(state.fund);
        renderFundTab();
        fb.className = 'form-feedback ok';
        fb.textContent = `已完成單筆結算「${entry.title}」：派彩 HK$${entry.settlement.totalPayout.toLocaleString()}，淨賺蝕 ${entry.settlement.netProfit >= 0 ? '+' : ''}HK$${entry.settlement.netProfit.toLocaleString()}！`;
        showToast('已完成單筆對獎結算');
      });
    });

    $$('[data-fund-del-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.fund.entries = state.fund.entries.filter((x) => x.id !== btn.dataset.fundDelId);
        saveFundState(state.fund);
        renderFundTab();
        showToast('已刪除該筆基金紀錄');
      });
    });
  }

  renderBacktestOutput();
}

function renderBacktestOutput() {
  const wrap = $('#fund-backtest-output');
  if (!wrap) return;
  const bt = state.fundBacktestResult;
  if (!bt) {
    wrap.innerHTML = `<div class="card-desc">撳右上角「執行歷史回測」，即會將第五頁當前組合（${state.currentUltimateResult?.title || '綜合投注'}）逐期對齊過去歷史數據，算出真實長期回報曲線同各級中獎次數。</div>`;
    return;
  }

  const pnlCls = bt.netProfit >= 0 ? 'pnl-pos' : 'pnl-neg';
  const tierChips = [1, 2, 3, 4, 5, 6, 7]
    .map((t) => `<div class="meta-chip">${TIER_NAMES[t]}：<strong class="mono">${bt.tierTotals[t]} 注</strong></div>`)
    .join('');

  wrap.innerHTML = `
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi-card">
        <div class="kpi-label">回測策略與期數</div>
        <div class="kpi-value gold">${bt.testedDraws.toLocaleString()} 期</div>
        <div class="kpi-sub">${bt.strategyTitle}（每期 HK$${bt.costPerDraw.toLocaleString()}）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">回測總派彩（vs 總投入）</div>
        <div class="kpi-value">派彩 HK$${bt.totalPayout.toLocaleString()}</div>
        <div class="kpi-sub">累計總投入成本：<strong class="mono">HK$${bt.totalCost.toLocaleString()}</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">回測淨賺蝕 / ROI</div>
        <div class="kpi-value ${pnlCls}">${bt.netProfit >= 0 ? '+' : ''}HK$${bt.netProfit.toLocaleString()}</div>
        <div class="kpi-sub">總回報率 <strong class="mono ${pnlCls}">${bt.roiPct >= 0 ? '+' : ''}${bt.roiPct}%</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">中獎期數與最大回撤</div>
        <div class="kpi-value">${bt.hitDraws} 期 (${bt.hitRatePct}%)</div>
        <div class="kpi-sub">淨賺 ${bt.profitDraws} 期 · 最大回撤 HK$${bt.maxDrawdown.toLocaleString()}</div>
      </div>
    </div>
    <div class="meta-chips-box" style="margin-bottom:14px">${tierChips}</div>
    <div class="chart-wrap">${renderEquityCurveSVG(bt.curve, { baseline: 0, labelPrefix: '淨盈虧 HK$' })}</div>
  `;
}

function initEventListeners() {
  $('#global-draw-date').value = state.drawDate;
  $('#new-draw-date').value = state.drawDate;

  // 還原已保存之個人生辰、頭獎彩池與策略玩法 UI 狀態
  $('#birth-date').value = state.birthDate;
  $('#birth-hour').value = String(state.birthHour);
  $('#birth-gender').value = state.gender;
  $('#jackpot-input').value = String(state.jackpotMillions);

  $$('#strategy-mode-tabs .strat-card').forEach((c) => c.classList.toggle('active', c.dataset.strategy === state.strategyMode));
  $$('#unit-cost-switch .seg-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.unit) === state.unitCost));
  $$('#ult-mode-switch .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.ultimate.mode));
  $$('#ult-unit-switch .seg-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.unit) === state.ultimate.unitCost));
  $('#btn-toggle-ult-picker').classList.toggle('hidden', state.ultimate.mode === 'single');

  // 切換六個主分頁（同步電腦頁頂導覽列與手機底部 App 導覽列）
  const switchTab = (target) => {
    $$('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === target);
      b.setAttribute('aria-selected', b.dataset.tab === target ? 'true' : 'false');
    });
    $$('.mob-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === target);
    });
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
    if (window.innerWidth <= 768) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  $$('.tab-btn, .mob-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // 全域攪珠日期變更
  $('#global-draw-date').addEventListener('change', (e) => {
    if (e.target.value) {
      state.drawDate = e.target.value;
      state.chartClockMode = 'draw';
      renderAll();
      showToast(`已切換為攪珠日 ${state.drawDate}（21:30 亥時）起盤`);
    }
  });

  // 第五項起盤時間模式切換（當時即時起盤 vs 攪珠時間）
  $$('#ult-clock-mode-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chartClockMode = btn.dataset.clock;
      if (state.chartClockMode === 'now') {
        state.chartTimestamp = new Date();
      }
      renderAll();
      const ct = getActiveChartTime();
      showToast(
        state.chartClockMode === 'now'
          ? `已切換以當時即時時間 ${ct.shortStamp} 起所有盤`
          : `已切換以攪珠時間 ${ct.shortStamp} 起盤`
      );
    });
  });

  // 刷新此刻即時起盤
  $('#btn-refresh-now-time').addEventListener('click', () => {
    state.chartClockMode = 'now';
    state.chartTimestamp = new Date();
    renderAll();
    const ct = getActiveChartTime();
    showToast(`已按此刻 ${ct.shortStamp} 重新起奇門、風水、紫微流日與終極投注！`);
  });

  // 熱力矩陣模式
  $$('#heatmap-mode-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.heatmapMode = btn.dataset.mode;
      $$('#heatmap-mode-switch .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderHeatmap49();
    });
  });

  // 歷史開獎搜尋
  $('#draw-search-input').addEventListener('input', (e) => {
    state.drawSearch = e.target.value;
    state.drawsVisibleLimit = 50;
    renderDrawsTable();
  });

  // 匯出 CSV
  $('#btn-export-csv').addEventListener('click', () => {
    const csv = exportDrawsCSV(state.draws);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marksix_history_${state.draws.length}draws.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 CSV 歷史數據檔');
  });

  // 命理重新排盤（自動記憶生辰資料）
  $('#btn-recalc-destiny').addEventListener('click', () => {
    const bd = $('#birth-date').value;
    if (bd) state.birthDate = bd;
    state.birthHour = Number($('#birth-hour').value);
    state.gender = $('#birth-gender').value;
    saveUserPrefs();
    renderAll();
    showToast('風水、紫微斗數與奇門遁甲已重新排盤並自動儲存個人設定');
  });

  // 預測權重預設
  $$('#weight-presets button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESET_WEIGHTS[btn.dataset.preset];
      if (!preset) return;
      state.weights = { ...preset };
      saveUserPrefs();
      $$('#weight-presets button').forEach((b) => {
        b.classList.toggle('btn-gold-outline', b === btn);
        b.classList.toggle('active', b === btn);
        b.classList.toggle('btn-subtle', b !== btn);
      });
      state.predictions = computePredictions({
        stats: state.stats,
        drawFengShui: state.drawFengShui,
        personalDestiny: state.personalDestiny,
        qimen: state.qimen,
        weights: state.weights,
      });
      state.mcResult = runMonteCarloSimulation(state.predictions.ranked, 10000);
      renderPredictorTab();
      renderStrategyTab();
      renderUltimateTab();
    });
  });

  // 六維滑桿即時重算
  for (const key of ['bayesian', 'overdue', 'cooccurrence', 'fengshui', 'ziwei', 'qimen']) {
    $(`#w-${key}`).addEventListener('input', (e) => {
      state.weights[key] = Number(e.target.value);
      saveUserPrefs();
      state.predictions = computePredictions({
        stats: state.stats,
        drawFengShui: state.drawFengShui,
        personalDestiny: state.personalDestiny,
        qimen: state.qimen,
        weights: state.weights,
      });
      renderPredictorTab();
      renderStrategyTab();
      renderUltimateTab();
    });
  }

  // 蒙地卡羅模擬
  $('#btn-run-mc').addEventListener('click', () => {
    state.mcResult = runMonteCarloSimulation(state.predictions.ranked, 10000);
    renderMonteCarloResults(state.mcResult);
    renderUltimateTab();
    showToast('已完成 10,000 次全維蒙地卡羅隨機模擬');
  });

  // 模組四策略切換
  $$('#strategy-mode-tabs .strat-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.strategyMode = card.dataset.strategy;
      saveUserPrefs();
      $$('#strategy-mode-tabs .strat-card').forEach((c) => c.classList.toggle('active', c === card));
      renderStrategyTab();
    });
  });

  $$('#unit-cost-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.unitCost = Number(btn.dataset.unit);
      saveUserPrefs();
      $$('#unit-cost-switch .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderStrategyTab();
    });
  });

  $('#jackpot-input').addEventListener('input', (e) => {
    state.jackpotMillions = Math.max(8, Math.min(300, Number(e.target.value) || 8));
    saveUserPrefs();
    renderActuarialSection(state.currentStrategyResult?.totalUnits || 1);
  });

  $('#btn-copy-slip').addEventListener('click', () => copyBetSlip(state.currentStrategyResult, '精算策略投注單'));
  $('#btn-strat-add-fund').addEventListener('click', () => depositStrategyToFund(state.currentStrategyResult, '第四頁精算策略'));

  // 模組五（綜合極簡投注）互動控制
  $$('#ult-mode-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ultimate.mode = btn.dataset.mode;
      state.ultimate.pickerOpen = false;
      saveUserPrefs();
      $$('#ult-mode-switch .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('#btn-toggle-ult-picker').classList.toggle('hidden', state.ultimate.mode === 'single');
      renderUltimateTab();
    });
  });

  $$('#ult-unit-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ultimate.unitCost = Number(btn.dataset.unit);
      saveUserPrefs();
      $$('#ult-unit-switch .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderUltimateTab();
    });
  });

  $('#btn-toggle-ult-picker').addEventListener('click', () => {
    state.ultimate.pickerOpen = !state.ultimate.pickerOpen;
    renderUltimateCustomPicker();
    bindUltimateDynamicListeners();
  });

  $('#btn-reset-ult-auto').addEventListener('click', () => {
    state.ultimate.customBankers = null;
    state.ultimate.customLegs = null;
    state.ultimate.customPool = null;
    renderUltimateTab();
    showToast('已還原全維模型自動推薦號碼');
  });

  $('#btn-ult-copy').addEventListener('click', () => copyBetSlip(state.currentUltimateResult, '全維綜合極簡投注單'));
  $('#btn-ult-add-fund').addEventListener('click', () => depositStrategyToFund(state.currentUltimateResult, '第五頁綜合極簡投注'));

  // 模組六（陸・投資基金）互動事件
  $('#fund-capital-input').addEventListener('change', (e) => {
    state.fund.initialCapital = Math.max(0, Number(e.target.value) || 0);
    saveFundState(state.fund);
    renderFundTab();
    showToast(`已更新基金初始本金為 HK$${state.fund.initialCapital.toLocaleString()}`);
  });

  $('#btn-fund-quick-deposit').addEventListener('click', () => {
    depositStrategyToFund(state.currentUltimateResult, '第五頁綜合極簡投注');
  });

  $('#btn-fund-use-history').addEventListener('click', () => {
    const idx = Number($('#fund-history-draw-select').value);
    const draw = state.draws[idx];
    if (!draw) return;
    $('#fund-settle-nums').value = draw.numbers.join(' ');
    $('#fund-settle-extra').value = draw.extra;
    if (draw.dividends && draw.dividends[1]) {
      $('#fund-settle-jackpot').value = Math.max(8, Math.round(draw.dividends[1] / 1_000_000));
    }
    showToast(`已套用第 ${draw.id} 期（${draw.date}）官方開獎號碼，撳「結算」即可計算輸贏`);
  });

  $('#btn-fund-sim-draw').addEventListener('click', () => {
    const pool = Array.from({ length: 49 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const main = pool.slice(0, 6).sort((a, b) => a - b);
    const extra = pool[6];
    $('#fund-settle-nums').value = main.join(' ');
    $('#fund-settle-extra').value = extra;
    showToast(`已模擬攪出：${main.join(', ')} ＋ 特別號 ${extra}`);
  });

  $('#fund-settle-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fb = $('#fund-settle-feedback');
    const parsed = parseSettleDrawInputs();
    if (!parsed.ok) {
      fb.className = 'form-feedback err';
      fb.textContent = parsed.error;
      return;
    }
    const pendingEntries = state.fund.entries.filter((x) => x.status === 'pending');
    if (pendingEntries.length === 0) {
      fb.className = 'form-feedback err';
      fb.textContent = '目前沒有「待開獎」組合——你可以先按「＋ 存入第五頁當前組合」，或點選下方某筆組合嘅「重新對獎」。';
      return;
    }
    let totalCost = 0;
    let totalPayout = 0;
    for (const entry of pendingEntries) {
      entry.settlement = evaluatePortfolioAgainstDraw(entry, parsed.numbers, parsed.extra, parsed.payoutConfig);
      entry.status = 'settled';
      totalCost += entry.totalCost;
      totalPayout += entry.settlement.totalPayout;
    }
    saveFundState(state.fund);
    renderFundTab();
    const net = totalPayout - totalCost;
    fb.className = 'form-feedback ok';
    fb.textContent = `已結算 ${pendingEntries.length} 筆組合！總投入 HK$${totalCost.toLocaleString()}，總派彩 HK$${totalPayout.toLocaleString()}，本期淨賺蝕 ${net >= 0 ? '+' : ''}HK$${net.toLocaleString()}。`;
    showToast(`完成結算 ${pendingEntries.length} 筆投資組合！`);
  });

  $('#btn-fund-export-csv').addEventListener('click', () => {
    if (state.fund.entries.length === 0) {
      showToast('基金暫無紀錄可匯出');
      return;
    }
    const csv = exportFundLedgerCSV(state.fund.entries);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marksix_fund_ledger_${state.fund.entries.length}entries.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出投資基金帳本 CSV');
  });

  $('#btn-fund-clear-all').addEventListener('click', () => {
    if (state.fund.entries.length === 0) {
      showToast('基金紀錄已經係空嘅');
      return;
    }
    state.fund = { ...createDefaultFundState(), initialCapital: state.fund.initialCapital };
    saveFundState(state.fund);
    renderFundTab();
    showToast('已清空所有投資基金紀錄');
  });

  $('#btn-run-backtest').addEventListener('click', () => {
    const win = Number($('#fund-backtest-window').value) || 100;
    const jackpotM = Math.max(8, Math.min(300, Number($('#fund-settle-jackpot')?.value) || 8));
    const payoutCfg = { ...state.fund.payoutConfig, 1: jackpotM * 1_000_000 };
    state.fundBacktestWindow = win;
    state.fundBacktestResult = backtestPortfolioOnHistory(
      state.currentUltimateResult,
      state.draws,
      win,
      payoutCfg
    );
    renderBacktestOutput();
    showToast(`已完成最近 ${state.fundBacktestResult.testedDraws} 期歷史策略回測！`);
  });

  // 點擊號碼球展開全息剖析
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-ball]');
    if (target && !target.closest('#ball-modal')) {
      const n = Number(target.dataset.ball);
      if (n >= 1 && n <= 49) openBallInspector(n);
    }
  });

  // 投資基金跨裝置同步碼彈窗
  $('#btn-fund-sync-modal')?.addEventListener('click', () => {
    $('#fund-export-code').value = encodeFundBackupCode(state.fund);
    $('#fund-import-code').value = '';
    $('#fund-sync-feedback').textContent = '';
    $('#fund-sync-modal').classList.remove('hidden');
  });

  $('#btn-copy-fund-code')?.addEventListener('click', async () => {
    const code = $('#fund-export-code').value;
    try {
      await navigator.clipboard.writeText(code);
      showToast('已複製基金同步碼，可貼上至另一部裝置還原！');
    } catch {
      $('#fund-export-code').select();
      showToast('請手動複製同步碼');
    }
  });

  $('#btn-apply-fund-code')?.addEventListener('click', () => {
    const raw = $('#fund-import-code').value;
    const res = decodeFundBackupCode(raw);
    const fb = $('#fund-sync-feedback');
    if (!res.ok) {
      fb.className = 'form-feedback err';
      fb.textContent = res.error;
      return;
    }
    state.fund = res.fundState;
    saveFundState(state.fund);
    renderFundTab();
    fb.className = 'form-feedback ok';
    fb.textContent = `還原成功！已載入本金 HK$${state.fund.initialCapital.toLocaleString()} 與 ${state.fund.entries.length} 筆基金紀錄。`;
    showToast('投資基金同步碼還原成功！');
  });

  // 關閉彈窗（含 Escape 鍵盤支援）
  const closeModals = () => {
    $('#ball-modal').classList.add('hidden');
    $('#data-modal').classList.add('hidden');
    $('#mobile-modal')?.classList.add('hidden');
    $('#fund-sync-modal')?.classList.add('hidden');
  };
  $('#close-ball-modal').addEventListener('click', closeModals);
  $('#close-data-modal').addEventListener('click', closeModals);
  $('#close-mobile-modal')?.addEventListener('click', closeModals);
  $('#close-fund-sync-modal')?.addEventListener('click', closeModals);
  $$('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) closeModals();
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModals();
  });

  // 開啟「📱 手機開啟與安裝指南」彈窗（自動分辨雲端 HTTPS vs 本機區網模式）
  $('#btn-open-mobile-modal')?.addEventListener('click', async () => {
    $('#mobile-modal').classList.remove('hidden');
    const body = $('#mobile-modal-body');
    const sub = $('#mobile-modal-subtitle');
    const isCloud =
      window.location.protocol === 'https:' &&
      !['localhost', '127.0.0.1'].includes(window.location.hostname);

    if (isCloud) {
      const liveUrl = window.location.origin + '/';
      if (sub) sub.textContent = '已部署至雲端 HTTPS，手機無論用 5G 流動數據定 Wi-Fi 都可以 24 小時直接開啟！';
      body.innerHTML = `
        <div class="sub-heading">1. 你的永久雲端手機網址（5G / Wi-Fi 通用）</div>
        <div class="lan-url-row">
          <div>
            <div class="matrix-meta">雲端公開網址（自動同步馬會最新開獎）</div>
            <div class="lan-url-text">${liveUrl}</div>
          </div>
          <button type="button" class="btn btn-gold" data-copy-lan="${liveUrl}">複製網址</button>
        </div>
        <div class="modal-actions-row" style="margin-bottom:12px">
          <button type="button" id="btn-native-share-url" class="btn btn-gold-outline">📤 傳送連結到手機 / WhatsApp</button>
        </div>
        <div class="divider"></div>
        <div class="sub-heading">2. 加到手機主畫面變成獨立 App</div>
        <div class="meta-chips-box" style="flex-direction:column">
          <div class="meta-chip"><strong>iPhone (Safari)：</strong>打開上面網址 → 撳底部「分享 ⬆」→ 選「<strong>加入主畫面</strong>」→ 按「新增」。</div>
          <div class="meta-chip"><strong>Android (Chrome)：</strong>打開上面網址 → 撳右上角「⋮」→ 選「<strong>安裝應用程式</strong>」或「<strong>加到主畫面</strong>」。</div>
        </div>
      `;
      $$('[data-copy-lan]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(btn.dataset.copyLan);
            showToast(`已複製雲端網址：${btn.dataset.copyLan}`);
          } catch {
            showToast('請手動複製網址');
          }
        });
      });
      $('#btn-native-share-url')?.addEventListener('click', async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: '天機算・六合玄數', url: liveUrl });
            return;
          } catch {
            // user cancelled
          }
        }
        window.open(`https://wa.me/?text=${encodeURIComponent('天機算・六合玄數手機版：' + liveUrl)}`, '_blank', 'noopener');
      });
      return;
    }

    if (sub) sub.textContent = '只要手機同呢部電腦連住同一個 Wi-Fi，打開下方區網網址即可同步使用。';
    body.innerHTML = '<div class="card-desc">正在偵測本機 Wi-Fi 區網網址…</div>';
    try {
      const res = await fetch('/api/network-info', { cache: 'no-store' });
      const info = await res.json();
      const lanList = info.lan || [];
      const urlsHtml =
        lanList.length > 0
          ? lanList
              .map(
                (item) => `
              <div class="lan-url-row">
                <div>
                  <div class="matrix-meta">${item.name}</div>
                  <div class="lan-url-text">${item.url}</div>
                </div>
                <button type="button" class="btn btn-gold-outline" data-copy-lan="${item.url}">複製網址</button>
              </div>`
              )
              .join('')
          : `<div class="card-desc">未能自動偵測到區網 IP，請確認電腦已連上 Wi-Fi。</div>`;

      body.innerHTML = `
        <div class="sub-heading">1. 同一個 Wi-Fi 手機即刻開啟</div>
        ${urlsHtml}
        <div class="divider"></div>
        <div class="sub-heading">2. 加到手機主畫面變成獨立 App</div>
        <div class="meta-chips-box" style="flex-direction:column">
          <div class="meta-chip"><strong>iPhone (Safari)：</strong>打開上面網址 → 撳底部「分享 ⬆」→ 選「<strong>加入主畫面</strong>」→ 按「新增」。</div>
          <div class="meta-chip"><strong>Android (Chrome)：</strong>打開上面網址 → 撳右上角「⋮」→ 選「<strong>安裝應用程式</strong>」或「<strong>加到主畫面</strong>」。</div>
        </div>
        <div class="divider"></div>
        <div class="card-desc">💡 若本機 Wi-Fi 手機連唔上，請於 Windows 防火牆允許 Node.js 透過「私人網絡 (Private)」連線 Port ${info.port || 4173}。</div>
      `;

      $$('[data-copy-lan]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(btn.dataset.copyLan);
            showToast(`已複製手機網址：${btn.dataset.copyLan}`);
          } catch {
            showToast('請手動複製網址');
          }
        });
      });
    } catch {
      body.innerHTML = '<div class="card-desc">無法連線至本機伺服器取得區網網址。</div>';
    }
  });

  // 數據庫管理
  $('#btn-open-data-modal').addEventListener('click', () => {
    $('#add-draw-feedback').textContent = '';
    $('#import-feedback').textContent = '';
    $('#data-modal').classList.remove('hidden');
  });

  $('#add-draw-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#new-draw-id').value;
    const date = $('#new-draw-date').value;
    const rawNums = $('#new-draw-nums').value.trim().split(/[\s,，;、]+/).filter(Boolean).map(Number);
    const extra = Number($('#new-draw-extra').value);
    const res = validateDrawEntry({ id, date, numbers: rawNums, extra });
    const fb = $('#add-draw-feedback');
    if (!res.ok) {
      fb.className = 'form-feedback err';
      fb.textContent = res.error;
      return;
    }
    state.draws = [res.entry, ...state.draws].sort((a, b) => b.date.localeCompare(a.date));
    saveDraws(state.draws);
    fb.className = 'form-feedback ok';
    fb.textContent = `已成功新增 ${res.entry.id}（${res.entry.date}）！`;
    $('#new-draw-nums').value = '';
    $('#new-draw-extra').value = '';
    renderAll();
    showToast(`已新增攪珠紀錄 ${res.entry.id}`);
  });

  $('#btn-import-data').addEventListener('click', () => {
    const raw = $('#import-textarea').value;
    const res = parseImportedDraws(raw);
    const fb = $('#import-feedback');
    if (!res.ok) {
      fb.className = 'form-feedback err';
      fb.textContent = res.error;
      return;
    }
    state.draws = res.draws;
    saveDraws(state.draws);
    fb.className = 'form-feedback ok';
    fb.textContent = `成功匯入 ${res.draws.length} 期資料，全系統已重新計算！`;
    renderAll();
    showToast(`成功匯入 ${res.draws.length} 期開獎數據`);
  });

  $('#btn-reset-data').addEventListener('click', () => {
    state.draws = resetDraws();
    $('#import-feedback').className = 'form-feedback ok';
    $('#import-feedback').textContent = '已還原內置 1,000 期基準數據集。';
    renderAll();
    showToast('已還原內置 1,000 期數據');
  });

  // --- HKJC 官方自動同步互動綁定 ---
  $('#btn-sync-now').addEventListener('click', () => triggerServerSync('latest'));
  $('#btn-modal-sync-latest').addEventListener('click', () => triggerServerSync('latest'));
  $('#btn-modal-backfill-1000').addEventListener('click', () => triggerServerSync('backfill'));

  $('#chk-auto-sync').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    try {
      const res = await fetch('/api/auto-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const data = await res.json();
      if (data.status) {
        state.sync.status = data.status;
        renderSyncStatusUI();
        showToast(enabled ? '已開啟攪珠後自動同步馬會開獎' : '已暫停背景自動同步');
      }
    } catch {
      showToast('未能連接本機同步服務');
    }
  });

  const autoSettleChk = $('#chk-auto-settle-fund');
  if (autoSettleChk) {
    autoSettleChk.checked = state.sync.autoSettleFund;
    autoSettleChk.addEventListener('change', (e) => {
      state.sync.autoSettleFund = e.target.checked;
      localStorage.setItem('tianjisuan_auto_settle_fund', String(e.target.checked));
      showToast(e.target.checked ? '已啟用：同步新開獎後自動結算投資基金' : '已關閉基金自動結算');
    });
  }
}

// ==========================================
// HKJC 官方即時同步與投資基金自動結算引擎
// ==========================================
function renderSyncStatusUI() {
  const pill = $('#sync-status-pill');
  const txt = $('#sync-status-text');
  const modalMeta = $('#modal-sync-meta');
  const autoChk = $('#chk-auto-sync');
  if (!pill || !txt) return;

  const st = state.sync.status;
  if (!state.sync.online || !st) {
    pill.className = 'control-pill sync-pill offline';
    txt.textContent = '離線本機模式';
    if (modalMeta) modalMeta.textContent = '目前未偵測到本機同步伺服器，以瀏覽器內置數據運行。';
    return;
  }

  if (autoChk) autoChk.checked = st.autoSyncEnabled !== false;

  if (st.isSyncing) {
    pill.className = 'control-pill sync-pill syncing';
    txt.textContent = `馬會官方同步中… (${st.totalDraws || 0}期)`;
  } else if (st.lastError && st.totalDraws === 0) {
    pill.className = 'control-pill sync-pill offline';
    txt.textContent = '馬會連線異常';
  } else {
    pill.className = 'control-pill sync-pill';
    const latestId = st.latestDraw ? st.latestDraw.id : '-';
    txt.textContent = st.autoSyncEnabled
      ? `自動同步：馬會 ${latestId}`
      : `已暫停自動同步 (${latestId})`;
  }

  if (modalMeta) {
    const lastTime = st.lastSuccessAt
      ? new Date(st.lastSuccessAt).toLocaleString('zh-HK', { hour12: false })
      : '同步中';
    modalMeta.innerHTML = `來源：<strong>${st.sourceName}</strong> ｜ 真實官方紀錄：<strong class="mono">${st.hkjcAuthenticCount.toLocaleString()} 期</strong>（${st.oldestDraw?.date || '-'} 至 ${st.latestDraw?.date || '-'}）｜ 上次成功同步：<span class="mono">${lastTime}</span>${st.lastError ? ` ｜ <span style="color:#FCA5A5">最近警告：${st.lastError}</span>` : ''}`;
  }
}

function autoSettlePendingFundWithDraws(allDraws) {
  if (!state.sync.autoSettleFund || !allDraws.length) return 0;
  const pending = state.fund.entries.filter((e) => e.status === 'pending');
  if (pending.length === 0) return 0;

  let settledCount = 0;
  for (const entry of pending) {
    // 尋找日期 >= 組合目標日期嘅最新真實官方開獎（由舊至新搵最貼近目標日嗰期）
    const matchingDraw = [...allDraws]
      .filter((d) => d.source === 'hkjc' && d.date >= entry.targetDate)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (matchingDraw) {
      const payoutCfg = { ...state.fund.payoutConfig, ...(matchingDraw.dividends || {}) };
      entry.settlement = evaluatePortfolioAgainstDraw(entry, matchingDraw.numbers, matchingDraw.extra, payoutCfg);
      entry.targetDrawId = matchingDraw.id;
      entry.status = 'settled';
      settledCount++;
    }
  }
  if (settledCount > 0) {
    saveFundState(state.fund);
  }
  return settledCount;
}

function applyServerDrawsPayload(data, { notifyIfChanged = false } = {}) {
  state.sync.online = true;
  state.sync.status = data.status || null;
  renderSyncStatusUI();

  if (Array.isArray(data.draws) && data.draws.length > 0) {
    const prevTopKey = state.draws[0] ? `${state.draws[0].date}_${state.draws[0].id}` : '';
    const prevHkjcCount = state.draws.filter((d) => d.source === 'hkjc').length;

    // 保留用戶自訂紀錄並與官方 HKJC 數據合併去重
    const userDraws = state.draws.filter((d) => d.source === 'user');
    const mergedMap = new Map();
    for (const d of data.draws) mergedMap.set(`${d.date}_${d.id}`, d);
    for (const u of userDraws) {
      const k = `${u.date}_${u.id}`;
      if (!mergedMap.has(k)) mergedMap.set(k, u);
    }
    const merged = Array.from(mergedMap.values()).sort((a, b) => {
      const c = b.date.localeCompare(a.date);
      return c !== 0 ? c : b.id.localeCompare(a.id);
    });

    const newTopKey = merged[0] ? `${merged[0].date}_${merged[0].id}` : '';
    const newHkjcCount = merged.filter((d) => d.source === 'hkjc').length;

    if (newTopKey !== prevTopKey || newHkjcCount !== prevHkjcCount || merged.length !== state.draws.length) {
      state.draws = merged;
      saveDraws(merged);
      const autoSettled = autoSettlePendingFundWithDraws(merged);
      renderAll();
      if (notifyIfChanged) {
        const latest = merged[0];
        if (autoSettled > 0) {
          showToast(`已自動同步馬會第 ${latest.id} 期，並自動結算 ${autoSettled} 筆投資基金！`);
        } else if (newTopKey !== prevTopKey) {
          showToast(`已自動更新馬會最新開獎：第 ${latest.id} 期（${latest.date}）`);
        }
      }
    }
  }
}

let backfillPollTimer = null;
async function fetchServerDraws({ notifyIfChanged = true } = {}) {
  try {
    const res = await fetch('/api/draws', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    applyServerDrawsPayload(data, { notifyIfChanged });

    // 如果後端仍在首次回補 1,000 期，每 2.5 秒自動輪詢直至完成
    if (data.status && (data.status.isSyncing || data.status.totalDraws < 100)) {
      clearTimeout(backfillPollTimer);
      backfillPollTimer = setTimeout(() => fetchServerDraws({ notifyIfChanged: true }), 2500);
    }
  } catch {
    state.sync.online = false;
    renderSyncStatusUI();
  }
}

async function triggerServerSync(mode = 'latest') {
  const btn = $('#btn-sync-now');
  if (btn) {
    btn.disabled = true;
    btn.textContent = mode === 'backfill' ? '⏳ 回補 1,000 期中…' : '⏳ 同步中…';
  }
  const pill = $('#sync-status-pill');
  if (pill) pill.className = 'control-pill sync-pill syncing';

  try {
    const res = await fetch(`/api/sync?mode=${mode}`, { method: 'POST' });
    const data = await res.json();
    applyServerDrawsPayload(data, { notifyIfChanged: false });
    if (data.ok) {
      const latest = data.latestDraw || state.draws[0];
      showToast(
        mode === 'backfill'
          ? `已完成馬會真實歷史回補：共 ${state.draws.length.toLocaleString()} 期（最新 ${latest?.id || '-'}）`
          : `馬會同步完成！最新第 ${latest?.id || '-'} 期（新增 ${data.addedCount || 0} 期）`
      );
    } else {
      showToast(`同步失敗：${data.error || '未能連線香港賽馬會'}`);
    }
  } catch {
    showToast('未能連接本機同步伺服器');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '↻ 立即同步';
    }
    renderSyncStatusUI();
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => reg.update().catch(() => {}))
    .catch(() => {});
}

// 強制同步 Android / 瀏覽器系統工具列主題色為深朱紅，避免殘留舊版泥黃快取
document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
  m.setAttribute('content', '#B91C1C');
});

initEventListeners();
renderAll();
// 頁面啟動即連線本機伺服器拉取 HKJC 官方自動同步數據，其後每 3 分鐘及切回分頁時自動檢查
fetchServerDraws({ notifyIfChanged: true });
setInterval(() => fetchServerDraws({ notifyIfChanged: true }), 3 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    fetchServerDraws({ notifyIfChanged: true });
  }
});
