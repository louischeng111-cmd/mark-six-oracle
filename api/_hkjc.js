// 共用 HKJC 官方 GraphQL 即時同步工具（供 Vercel Serverless Functions 使用）

import fs from 'node:fs';
import path from 'node:path';

const HKJC_GQL_URL = 'https://info.cld.hkjc.com/graphql/base/';

const MARKSIX_RESULT_QUERY = `fragment lotteryDrawsFragment on LotteryDraw {
  id
  year
  no
  openDate
  closeDate
  drawDate
  status
  snowballCode
  snowballName_en
  snowballName_ch
  lotteryPool {
    sell
    status
    totalInvestment
    jackpot
    unitBet
    estimatedPrize
    derivedFirstPrizeDiv
    lotteryPrizes {
      type
      winningUnit
      dividend
    }
  }
  drawResult {
    drawnNo
    xDrawnNo
  }
}

query marksixResult($lastNDraw: Int, $startDate: String, $endDate: String, $drawType: LotteryDrawType) {
  lotteryDraws(
    lastNDraw: $lastNDraw
    startDate: $startDate
    endDate: $endDate
    drawType: $drawType
  ) {
    ...lotteryDrawsFragment
  }
}`;

let cachedBaseline = null;
let cachedMerged = null;
let cachedAtMs = 0;
let lastSuccessISO = null;
let lastErrorMsg = null;

function loadBaselineDraws() {
  if (cachedBaseline) return cachedBaseline;
  try {
    const filePath = path.join(process.cwd(), 'data', 'hkjc-draws.json');
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    cachedBaseline = Array.isArray(parsed.draws) ? parsed.draws : [];
  } catch {
    cachedBaseline = [];
  }
  return cachedBaseline;
}

function normalizeHKJCDraw(raw) {
  if (!raw || !raw.drawResult || !Array.isArray(raw.drawResult.drawnNo) || raw.drawResult.drawnNo.length !== 6) {
    return null;
  }
  const nums = raw.drawResult.drawnNo.map(Number).filter((n) => n >= 1 && n <= 49);
  const extra = Number(raw.drawResult.xDrawnNo);
  if (nums.length !== 6 || !Number.isInteger(extra) || extra < 1 || extra > 49) return null;

  const yearStr = String(raw.year || (raw.drawDate || '').slice(0, 4));
  const shortYear = yearStr.slice(-2);
  const noStr = String(raw.no || '').padStart(3, '0');
  const dateISO = String(raw.drawDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return null;

  const dividends = { 1: 8000000, 2: 1200000, 3: 65000, 4: 9600, 5: 640, 6: 320, 7: 40 };
  const pool = raw.lotteryPool;
  if (pool) {
    const derived1 = Number(pool.derivedFirstPrizeDiv || 0);
    if (derived1 > 0) dividends[1] = derived1;
    if (Array.isArray(pool.lotteryPrizes)) {
      for (const p of pool.lotteryPrizes) {
        const t = Number(p.type);
        const div = Number(p.dividend || 0);
        if (t >= 1 && t <= 7 && div > 0) dividends[t] = div;
      }
    }
  }

  return {
    id: `${shortYear}/${noStr}`,
    hkjcId: raw.id || `${yearStr}${noStr}`,
    date: dateISO,
    numbers: nums.sort((a, b) => a - b),
    extra,
    source: 'hkjc',
    snowball: raw.snowballName_ch || '',
    dividends,
  };
}

async function fetchLatestFromHKJC(lastNDraw = 30) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(HKJC_GQL_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Origin': 'https://bet.hkjc.com',
        'Referer': 'https://bet.hkjc.com/',
      },
      body: JSON.stringify({
        operationName: 'marksixResult',
        variables: { lastNDraw, startDate: null, endDate: null, drawType: 'All' },
        query: MARKSIX_RESULT_QUERY,
      }),
    });
    if (!res.ok) throw new Error(`HKJC HTTP ${res.status}`);
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message || 'HKJC GraphQL error');
    return (json?.data?.lotteryDraws || []).map(normalizeHKJCDraw).filter(Boolean);
  } finally {
    clearTimeout(timer);
  }
}

export async function getSyncedDraws({ force = false } = {}) {
  const baseline = loadBaselineDraws();
  const now = Date.now();

  // 2 分鐘內重用溫快取，避免過頻請求馬會；手動同步則強制即時查詢
  if (!force && cachedMerged && now - cachedAtMs < 120 * 1000) {
    return {
      ok: true,
      addedCount: 0,
      draws: cachedMerged,
      latestDraw: cachedMerged[0] || null,
      status: buildStatus(cachedMerged),
    };
  }

  const byKey = new Map();
  for (const d of baseline) byKey.set(`${d.date}_${d.id}`, d);
  if (cachedMerged) {
    for (const d of cachedMerged) byKey.set(`${d.date}_${d.id}`, d);
  }
  const beforeCount = byKey.size;

  let addedCount = 0;
  try {
    const fresh = await fetchLatestFromHKJC(force ? 60 : 30);
    for (const d of fresh) {
      const k = `${d.date}_${d.id}`;
      if (!byKey.has(k)) addedCount++;
      byKey.set(k, d);
    }
    lastSuccessISO = new Date().toISOString();
    lastErrorMsg = null;
  } catch (err) {
    lastErrorMsg = err.message || '暫時未能連線香港賽馬會';
  }

  const merged = Array.from(byKey.values()).sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
  });

  // 保持最新至少 1,000 期
  cachedMerged = merged.length > 1000 ? merged.slice(0, 1000 + Math.max(0, merged.length - beforeCount)) : merged;
  cachedAtMs = now;

  return {
    ok: true,
    addedCount,
    totalDraws: cachedMerged.length,
    latestDraw: cachedMerged[0] || null,
    draws: cachedMerged,
    status: buildStatus(cachedMerged),
  };
}

function buildStatus(draws) {
  return {
    autoSyncEnabled: true,
    isSyncing: false,
    totalDraws: draws.length,
    hkjcAuthenticCount: draws.filter((d) => d.source === 'hkjc').length,
    latestDraw: draws[0] || null,
    oldestDraw: draws[draws.length - 1] || null,
    lastSyncAt: new Date(cachedAtMs || Date.now()).toISOString(),
    lastSuccessAt: lastSuccessISO || new Date().toISOString(),
    lastError: lastErrorMsg,
    sourceName: '香港賽馬會官方公開接口 (Vercel 雲端實時同步)',
  };
}
