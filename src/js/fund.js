// 陸・投資基金帳本、香港馬會七級精確對獎結算與歷史回測引擎

import { comb } from './stats.js';

const FUND_STORAGE_KEY = 'tianjisuan_marksix_fund_v1';

// 香港賽馬會標準派彩設定（全注 HK$10 基準；半注 HK$5 自動減半）
export const DEFAULT_PAYOUT_CONFIG = {
  1: 8000000, // 頭獎（可按當期彩池自訂）
  2: 1200000, // 二獎估算
  3: 65000,   // 三獎估算
  4: 9600,    // 四獎固定
  5: 640,     // 五獎固定
  6: 320,     // 六獎固定
  7: 40,      // 七獎固定
};

export const TIER_NAMES = {
  1: '頭獎',
  2: '二獎',
  3: '三獎',
  4: '四獎',
  5: '五獎',
  6: '六獎',
  7: '七獎',
};

export function createDefaultFundState() {
  return {
    initialCapital: 10000, // 預設起始基金本金 HK$10,000
    payoutConfig: { ...DEFAULT_PAYOUT_CONFIG },
    entries: [], // 每期存入之投資組合紀錄（最新在最前）
  };
}

export function loadFundState() {
  try {
    const raw = localStorage.getItem(FUND_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.initialCapital === 'number' && Array.isArray(parsed.entries)) {
        return {
          initialCapital: Math.max(0, parsed.initialCapital),
          payoutConfig: { ...DEFAULT_PAYOUT_CONFIG, ...(parsed.payoutConfig || {}) },
          entries: parsed.entries,
        };
      }
    }
  } catch {
    // ignore
  }
  return createDefaultFundState();
}

export function saveFundState(fundState) {
  try {
    localStorage.setItem(FUND_STORAGE_KEY, JSON.stringify(fundState));
  } catch {
    // ignore
  }
}

// 將模組四或模組五生成的策略結果封裝成基金投注項目
export function createFundEntryFromStrategy(strategyRes, { targetDate, targetDrawId = '', note = '' } = {}) {
  const id = `fund_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const entry = {
    id,
    createdAt: new Date().toISOString(),
    targetDate: targetDate || new Date().toISOString().slice(0, 10),
    targetDrawId: targetDrawId || '',
    title: strategyRes.title,
    mode: strategyRes.mode, // 'singles' | 'wheel' | 'multiple' | 'banker'
    unitCost: strategyRes.unitCost || 10,
    totalUnits: strategyRes.totalUnits,
    totalCost: strategyRes.totalCost,
    note,
    // 依據玩法保留完整號碼結構以便精確七級對獎
    tickets: strategyRes.tickets ? strategyRes.tickets.map((t) => [...t.numbers].sort((a, b) => a - b)) : null,
    pool: strategyRes.pool ? [...strategyRes.pool].sort((a, b) => a - b) : null,
    bankers: strategyRes.bankers ? [...strategyRes.bankers].sort((a, b) => a - b) : null,
    legs: strategyRes.legs ? [...strategyRes.legs].sort((a, b) => a - b) : null,
    // 結算結果（未開獎前為 null）
    status: 'pending', // 'pending' | 'settled'
    settlement: null,
  };
  return entry;
}

// 精確超幾何組合對獎引擎：支援單式、旋轉覆蓋矩陣、複式 (7–15字) 及 膽拖 (1–5膽×任意腳)
export function evaluatePortfolioAgainstDraw(entry, drawnNumbers, extraNumber, payoutConfig = DEFAULT_PAYOUT_CONFIG) {
  const drawnSet = new Set(drawnNumbers);
  const scale = (entry.unitCost || 10) / 10;
  const tierCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };

  const addMatch = (m, hasE, ways) => {
    if (ways <= 0) return;
    if (m === 6) tierCounts[1] += ways;
    else if (m === 5 && hasE) tierCounts[2] += ways;
    else if (m === 5) tierCounts[3] += ways;
    else if (m === 4 && hasE) tierCounts[4] += ways;
    else if (m === 4) tierCounts[5] += ways;
    else if (m === 3 && hasE) tierCounts[6] += ways;
    else if (m === 3) tierCounts[7] += ways;
  };

  if (entry.mode === 'singles' || entry.mode === 'wheel') {
    const tickets = entry.tickets || [];
    for (const nums of tickets) {
      let m = 0;
      let hasE = false;
      for (const n of nums) {
        if (drawnSet.has(n)) m++;
        else if (n === extraNumber) hasE = true;
      }
      addMatch(m, hasE, 1);
    }
  } else if (entry.mode === 'multiple') {
    const pool = entry.pool || [];
    let A = 0;
    let E = 0;
    for (const n of pool) {
      if (drawnSet.has(n)) A++;
      else if (n === extraNumber) E = 1;
    }
    const W = pool.length - A - E;
    for (let m = 3; m <= 6; m++) {
      if (m < 6 && E === 1) {
        addMatch(m, true, comb(A, m) * comb(1, 1) * comb(W, 5 - m));
      }
      addMatch(m, false, comb(A, m) * comb(W, 6 - m));
    }
  } else if (entry.mode === 'banker') {
    const bankers = entry.bankers || [];
    const legs = entry.legs || [];
    const R = 6 - bankers.length;

    let Ab = 0;
    let Eb = 0;
    for (const n of bankers) {
      if (drawnSet.has(n)) Ab++;
      else if (n === extraNumber) Eb = 1;
    }

    let Al = 0;
    let El = 0;
    for (const n of legs) {
      if (drawnSet.has(n)) Al++;
      else if (n === extraNumber) El = 1;
    }
    const Wl = legs.length - Al - El;

    for (let m = 3; m <= 6; m++) {
      const ml = m - Ab;
      if (ml < 0 || ml > R) continue;
      if (m < 6) {
        // hasE === true
        if (Eb === 1) {
          addMatch(m, true, comb(Al, ml) * comb(Wl, R - ml));
        } else if (El === 1 && R - ml - 1 >= 0) {
          addMatch(m, true, comb(Al, ml) * comb(1, 1) * comb(Wl, R - ml - 1));
        }
      }
      // hasE === false
      if (Eb === 0) {
        addMatch(m, false, comb(Al, ml) * comb(Wl, R - ml));
      }
    }
  }

  let totalPayout = 0;
  const breakdown = [];
  for (let tier = 1; tier <= 7; tier++) {
    const count = tierCounts[tier];
    if (count > 0) {
      const unitPrize = (payoutConfig[tier] || DEFAULT_PAYOUT_CONFIG[tier]) * scale;
      const subtotal = count * unitPrize;
      totalPayout += subtotal;
      breakdown.push({
        tier,
        name: TIER_NAMES[tier],
        count,
        unitPrize,
        subtotal,
      });
    }
  }

  const netProfit = totalPayout - entry.totalCost;
  const roiPct = entry.totalCost > 0 ? (netProfit / entry.totalCost) * 100 : 0;

  return {
    drawnNumbers: [...drawnNumbers].sort((a, b) => a - b),
    extraNumber,
    tierCounts,
    breakdown,
    totalWinningUnits: Object.values(tierCounts).reduce((a, b) => a + b, 0),
    totalPayout: Math.round(totalPayout * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
    roiPct: Math.round(roiPct * 10) / 10,
    settledAt: new Date().toISOString(),
  };
}

// 計算整體投資基金績效總覽與資金淨值曲線點
export function computeFundMetrics(fundState) {
  const initialCapital = fundState.initialCapital || 0;
  // 按時間舊→新排序繪製淨值走勢曲線
  const chronological = [...fundState.entries].reverse();

  let totalStaked = 0;
  let totalSettledStaked = 0;
  let totalPendingStaked = 0;
  let totalPayout = 0;
  let settledCount = 0;
  let pendingCount = 0;
  let winPeriods = 0; // 有中獎（派彩 > 0）期數
  let profitPeriods = 0; // 淨賺（派彩 > 成本）期數
  let bestSingleNet = 0;
  let worstSingleNet = 0;

  const equityPoints = [{ label: '起始', balance: initialCapital, netDelta: 0 }];
  let runningBalance = initialCapital;

  for (let i = 0; i < chronological.length; i++) {
    const e = chronological[i];
    totalStaked += e.totalCost;
    if (e.status === 'settled' && e.settlement) {
      settledCount++;
      totalSettledStaked += e.totalCost;
      totalPayout += e.settlement.totalPayout;
      const net = e.settlement.netProfit;
      runningBalance += net;
      if (e.settlement.totalPayout > 0) winPeriods++;
      if (net > 0) profitPeriods++;
      if (net > bestSingleNet) bestSingleNet = net;
      if (net < worstSingleNet) worstSingleNet = net;

      equityPoints.push({
        label: e.targetDrawId || e.targetDate.slice(5) || `#${i + 1}`,
        balance: Math.round(runningBalance * 100) / 100,
        netDelta: net,
        title: e.title,
      });
    } else {
      pendingCount++;
      totalPendingStaked += e.totalCost;
    }
  }

  const netPnL = totalPayout - totalSettledStaked;
  const currentNAV = initialCapital + netPnL;
  const availableCash = currentNAV - totalPendingStaked;
  const roiPct = totalSettledStaked > 0 ? (netPnL / totalSettledStaked) * 100 : 0;
  const hitRatePct = settledCount > 0 ? (winPeriods / settledCount) * 100 : 0;
  const profitRatePct = settledCount > 0 ? (profitPeriods / settledCount) * 100 : 0;

  return {
    initialCapital,
    currentNAV: Math.round(currentNAV * 100) / 100,
    availableCash: Math.round(availableCash * 100) / 100,
    totalStaked,
    totalSettledStaked,
    totalPendingStaked,
    totalPayout: Math.round(totalPayout * 100) / 100,
    netPnL: Math.round(netPnL * 100) / 100,
    roiPct: Math.round(roiPct * 10) / 10,
    settledCount,
    pendingCount,
    winPeriods,
    profitPeriods,
    hitRatePct: Math.round(hitRatePct * 10) / 10,
    profitRatePct: Math.round(profitRatePct * 10) / 10,
    bestSingleNet,
    worstSingleNet,
    equityPoints,
  };
}

// 歷史 N 期快速回測引擎（將指定投資組合直接放進歷史最近 N 期開獎數據計算長線輸贏）
export function backtestPortfolioOnHistory(strategyRes, draws, lookbackCount = 100, payoutConfig = DEFAULT_PAYOUT_CONFIG) {
  const sample = draws.slice(0, Math.min(lookbackCount, draws.length)).reverse(); // 由舊至新
  const template = createFundEntryFromStrategy(strategyRes);
  const tierTotals = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };

  let totalCost = 0;
  let totalPayout = 0;
  let hitDraws = 0;
  let profitDraws = 0;
  let cumulativeNet = 0;
  let maxDrawdown = 0;
  let peakNet = 0;

  const curve = [{ label: '起始', balance: 0, netDelta: 0 }];

  for (let i = 0; i < sample.length; i++) {
    const d = sample[i];
    const res = evaluatePortfolioAgainstDraw(template, d.numbers, d.extra, payoutConfig);
    totalCost += template.totalCost;
    totalPayout += res.totalPayout;
    cumulativeNet += res.netProfit;
    if (res.totalPayout > 0) hitDraws++;
    if (res.netProfit > 0) profitDraws++;
    if (cumulativeNet > peakNet) peakNet = cumulativeNet;
    const dd = peakNet - cumulativeNet;
    if (dd > maxDrawdown) maxDrawdown = dd;

    for (let t = 1; t <= 7; t++) tierTotals[t] += res.tierCounts[t];
    curve.push({ label: d.id, balance: Math.round(cumulativeNet), netDelta: res.netProfit });
  }

  const netProfit = totalPayout - totalCost;
  const roiPct = totalCost > 0 ? (netProfit / totalCost) * 100 : 0;

  return {
    testedDraws: sample.length,
    strategyTitle: strategyRes.title,
    costPerDraw: template.totalCost,
    totalCost,
    totalPayout: Math.round(totalPayout),
    netProfit: Math.round(netProfit),
    roiPct: Math.round(roiPct * 10) / 10,
    hitDraws,
    hitRatePct: sample.length > 0 ? Math.round((hitDraws / sample.length) * 1000) / 10 : 0,
    profitDraws,
    maxDrawdown: Math.round(maxDrawdown),
    tierTotals,
    curve,
  };
}

// 匯出基金帳本 CSV
export function exportFundLedgerCSV(entries) {
  const header = '目標日期,目標期數,策略玩法,注數,每注成本,投入金額,狀態,開獎號碼,特別號,總派彩,淨賺蝕,回報率%';
  const rows = entries.map((e) => {
    const s = e.settlement;
    return [
      e.targetDate,
      e.targetDrawId || '-',
      `"${e.title}"`,
      e.totalUnits,
      e.unitCost,
      e.totalCost,
      e.status === 'settled' ? '已結算' : '待開獎',
      s ? `"${s.drawnNumbers.join(' ')}"` : '-',
      s ? s.extraNumber : '-',
      s ? s.totalPayout : 0,
      s ? s.netProfit : 0,
      s ? s.roiPct : 0,
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

// 產生跨裝置基金同步碼（電腦 ⇄ 手機免帳號備份／還原）
export function encodeFundBackupCode(fundState) {
  const payload = {
    v: 1,
    c: fundState.initialCapital,
    p: fundState.payoutConfig,
    e: fundState.entries,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'TJSFUND1:' + btoa(bin);
}

// 解析並驗證跨裝置基金同步碼
export function decodeFundBackupCode(rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed) return { ok: false, error: '同步碼唔可以留空' };
  try {
    let jsonStr = trimmed;
    if (trimmed.startsWith('TJSFUND1:')) {
      const b64 = trimmed.slice('TJSFUND1:'.length).replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      jsonStr = new TextDecoder().decode(bytes);
    }
    const parsed = JSON.parse(jsonStr);
    const capital = Number(parsed.c ?? parsed.initialCapital);
    const entries = parsed.e ?? parsed.entries;
    if (!Number.isFinite(capital) || capital < 0 || !Array.isArray(entries)) {
      return { ok: false, error: '同步碼格式不正確，請確認已完整複製整段同步碼' };
    }
    return {
      ok: true,
      fundState: {
        initialCapital: capital,
        payoutConfig: { ...DEFAULT_PAYOUT_CONFIG, ...(parsed.p || parsed.payoutConfig || {}) },
        entries,
      },
    };
  } catch {
    return { ok: false, error: '同步碼解析失敗，請檢查有冇漏貼首尾字元' };
  }
}
