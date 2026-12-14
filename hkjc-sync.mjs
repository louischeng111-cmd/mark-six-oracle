// 香港賽馬會官方公開 GraphQL 六合彩自動同步模組（支援即時增量同步與 1,000 期真實歷史回補）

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

async function queryHKJC(variables) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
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
        variables,
        query: MARKSIX_RESULT_QUERY,
      }),
    });
    if (!res.ok) throw new Error(`HKJC HTTP ${res.status}`);
    const json = await res.json();
    if (json.errors && json.errors.length > 0) {
      throw new Error(json.errors[0].message || 'HKJC GraphQL error');
    }
    return json?.data?.lotteryDraws || [];
  } finally {
    clearTimeout(timer);
  }
}

// 將 HKJC 原始物件轉換成系統標準格式（含每期真實派彩金額）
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

  // 提取真實 1-7 獎單注派彩（HK$10 全注計）
  const dividends = { 1: 8000000, 2: 1200000, 3: 65000, 4: 9600, 5: 640, 6: 320, 7: 40 };
  const pool = raw.lotteryPool;
  if (pool) {
    const derived1 = Number(pool.derivedFirstPrizeDiv || 0);
    if (derived1 > 0) dividends[1] = derived1;
    if (Array.isArray(pool.lotteryPrizes)) {
      for (const p of pool.lotteryPrizes) {
        const t = Number(p.type);
        const div = Number(p.dividend || 0);
        if (t >= 1 && t <= 7 && div > 0) {
          dividends[t] = div;
        }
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

function formatYYYYMMDD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

// 建立 HKJC 自動同步管理器
export function createHKJCSyncService(dataDir) {
  const storePath = path.join(dataDir, 'hkjc-draws.json');
  fs.mkdirSync(dataDir, { recursive: true });

  const state = {
    draws: [],
    autoSyncEnabled: true,
    isSyncing: false,
    lastSyncAt: null,
    lastSuccessAt: null,
    lastError: null,
    lastAddedCount: 0,
    sourceName: '香港賽馬會官方公開接口 (HKJC)',
  };

  // 啟動時從磁碟載入已存紀錄
  function loadFromDisk() {
    try {
      if (fs.existsSync(storePath)) {
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        if (Array.isArray(parsed.draws)) {
          state.draws = parsed.draws;
          state.lastSyncAt = parsed.lastSyncAt || null;
          state.lastSuccessAt = parsed.lastSuccessAt || null;
          state.autoSyncEnabled = parsed.autoSyncEnabled !== false;
        }
      }
    } catch {
      // ignore corrupted file
    }
  }

  function saveToDisk() {
    try {
      fs.writeFileSync(
        storePath,
        JSON.stringify(
          {
            updatedAt: new Date().toISOString(),
            lastSyncAt: state.lastSyncAt,
            lastSuccessAt: state.lastSuccessAt,
            autoSyncEnabled: state.autoSyncEnabled,
            totalDraws: state.draws.length,
            draws: state.draws,
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {
      // ignore write failure
    }
  }

  // 合併去重並按日期最新排序
  function mergeDraws(incoming) {
    const byKey = new Map();
    for (const d of state.draws) {
      byKey.set(`${d.date}_${d.id}`, d);
    }
    let added = 0;
    for (const d of incoming) {
      const key = `${d.date}_${d.id}`;
      if (!byKey.has(key)) added++;
      byKey.set(key, d);
    }
    const merged = Array.from(byKey.values()).sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return b.id.localeCompare(a.id);
    });
    state.draws = merged;
    return added;
  }

  // 快速增量同步最新開獎（1 次 GraphQL 請求）
  async function syncLatest() {
    if (state.isSyncing) {
      return { ok: true, skipped: true, reason: '同步進行中', status: getStatus() };
    }
    state.isSyncing = true;
    state.lastSyncAt = new Date().toISOString();
    try {
      const rawList = await queryHKJC({ lastNDraw: 60, startDate: null, endDate: null, drawType: 'All' });
      const normalized = rawList.map(normalizeHKJCDraw).filter(Boolean);
      const added = mergeDraws(normalized);
      state.lastAddedCount = added;
      state.lastSuccessAt = new Date().toISOString();
      state.lastError = null;
      saveToDisk();
      state.isSyncing = false;
      return { ok: true, addedCount: added, totalDraws: state.draws.length, latestDraw: state.draws[0] || null, status: getStatus() };
    } catch (err) {
      state.lastError = err.message || '連線失敗';
      state.isSyncing = false;
      return { ok: false, error: state.lastError, status: getStatus() };
    } finally {
      state.isSyncing = false;
    }
  }

  // 按每 85 天一段向過去回補，直至湊滿 targetCount (預設 1,000 期真實馬會開獎)
  async function backfillHistory(targetCount = 1000) {
    if (state.isSyncing) {
      return { ok: true, skipped: true, status: getStatus() };
    }
    state.isSyncing = true;
    state.lastSyncAt = new Date().toISOString();
    let totalAdded = 0;
    try {
      // 先拉最新一批
      const recentRaw = await queryHKJC({ lastNDraw: 60, startDate: null, endDate: null, drawType: 'All' });
      totalAdded += mergeDraws(recentRaw.map(normalizeHKJCDraw).filter(Boolean));

      // 逐段向前查詢（每次 85 天，避免超過 HKJC 單次 3 個月查詢上限）
      let cursorEnd = new Date();
      let emptyStreaks = 0;
      const minYear = 2015;

      while (state.draws.length < targetCount && cursorEnd.getFullYear() >= minYear && emptyStreaks < 6) {
        const chunkStart = new Date(cursorEnd.getTime() - 85 * 24 * 60 * 60 * 1000);
        const rawChunk = await queryHKJC({
          lastNDraw: null,
          startDate: formatYYYYMMDD(chunkStart),
          endDate: formatYYYYMMDD(cursorEnd),
          drawType: 'All',
        });
        const normalized = rawChunk.map(normalizeHKJCDraw).filter(Boolean);
        if (normalized.length === 0) {
          emptyStreaks++;
        } else {
          emptyStreaks = 0;
          totalAdded += mergeDraws(normalized);
        }
        cursorEnd = new Date(chunkStart.getTime() - 24 * 60 * 60 * 1000);
      }

      // 保留最新 targetCount 期以上（若剛好超過保留最新 1000 期亦可，保留全部抓到的更完整）
      if (state.draws.length > targetCount) {
        state.draws = state.draws.slice(0, targetCount);
      }

      state.lastAddedCount = totalAdded;
      state.lastSuccessAt = new Date().toISOString();
      state.lastError = null;
      saveToDisk();
      state.isSyncing = false;
      return {
        ok: true,
        addedCount: totalAdded,
        totalDraws: state.draws.length,
        latestDraw: state.draws[0] || null,
        status: getStatus(),
      };
    } catch (err) {
      state.lastError = err.message || '歷史回補連線失敗';
      state.isSyncing = false;
      return { ok: false, error: state.lastError, status: getStatus() };
    } finally {
      state.isSyncing = false;
    }
  }

  // 判斷目前是否處於香港六合彩攪珠黃金窗（逢星期二、四、六 21:30–23:30 HKT）
  function isInDrawWindowHKT() {
    const now = new Date();
    const hktMs = now.getTime() + 8 * 60 * 60 * 1000;
    const hkt = new Date(hktMs);
    const dow = hkt.getUTCDay(); // 2=二, 4=四, 6=六
    const minutes = hkt.getUTCHours() * 60 + hkt.getUTCMinutes();
    return [2, 4, 6].includes(dow) && minutes >= 21 * 60 + 25 && minutes <= 23 * 60 + 30;
  }

  function getStatus() {
    return {
      autoSyncEnabled: state.autoSyncEnabled,
      isSyncing: state.isSyncing,
      totalDraws: state.draws.length,
      hkjcAuthenticCount: state.draws.filter((d) => d.source === 'hkjc').length,
      latestDraw: state.draws[0] || null,
      oldestDraw: state.draws[state.draws.length - 1] || null,
      lastSyncAt: state.lastSyncAt,
      lastSuccessAt: state.lastSuccessAt,
      lastError: state.lastError,
      lastAddedCount: state.lastAddedCount,
      inDrawWindow: isInDrawWindowHKT(),
      sourceName: state.sourceName,
    };
  }

  function setAutoSyncEnabled(flag) {
    state.autoSyncEnabled = Boolean(flag);
    saveToDisk();
    return getStatus();
  }

  // 啟動定時自動排程：攪珠黃金時段每 2 分鐘檢查一次，平時每 30 分鐘檢查一次
  let schedulerTimer = null;
  let lastAutoCheckMs = 0;

  function startScheduler() {
    if (schedulerTimer) return;
    // 啟動即檢查：若本機真實數據不足 900 期就自動回補 1,000 期，否則做增量更新
    setTimeout(async () => {
      if (!state.autoSyncEnabled) return;
      if (state.draws.length < 900) {
        const res = await backfillHistory(1000);
        console.log(`[HKJC 自動回補] 完成：共 ${res.totalDraws || state.draws.length} 期真實馬會開獎`);
      } else {
        const res = await syncLatest();
        console.log(`[HKJC 啟動同步] 最新期數：${res.latestDraw?.id || '-'}（新增 ${res.addedCount || 0} 期）`);
      }
      lastAutoCheckMs = Date.now();
    }, 500);

    schedulerTimer = setInterval(async () => {
      if (!state.autoSyncEnabled || state.isSyncing) return;
      const intervalMs = isInDrawWindowHKT() ? 2 * 60 * 1000 : 30 * 60 * 1000;
      if (Date.now() - lastAutoCheckMs >= intervalMs) {
        lastAutoCheckMs = Date.now();
        const res = await syncLatest();
        if (res.ok && res.addedCount > 0) {
          console.log(`[HKJC 自動更新] 偵測到新攪珠 ${res.latestDraw?.id}（${res.latestDraw?.date}）！`);
        }
      }
    }, 60 * 1000);
  }

  loadFromDisk();

  return {
    getDraws: () => state.draws,
    getStatus,
    syncLatest,
    backfillHistory,
    setAutoSyncEnabled,
    startScheduler,
  };
}
