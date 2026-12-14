// 六合彩歷史開獎數據管理（含近期真實開獎示範 + 確定性 1,000 期完整基準集 + 本地儲存與 CSV/JSON 匯入）

const STORAGE_KEY = 'tianjisuan_marksix_draws_v2';
const LEGACY_STORAGE_KEY = 'tianjisuan_marksix_draws_v1';
export const DEFAULT_DRAW_COUNT = 1000;

// 近期真實公開攪珠示範（2026年底）
const RECENT_AUTHENTIC_DRAWS = [
  { id: '26/127', date: '2026-12-03', numbers: [1, 2, 3, 6, 10, 17], extra: 46, source: 'authentic' },
  { id: '26/126', date: '2026-12-01', numbers: [9, 25, 33, 38, 42, 49], extra: 11, source: 'authentic' },
  { id: '26/125', date: '2026-11-28', numbers: [17, 18, 22, 23, 35, 40], extra: 13, source: 'authentic' },
];

// Mulberry32 確定性偽隨機數生成器（確保每次載入 1,000 期基準集一致且統計性質嚴謹）
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 取得對上一個攪珠日（香港六合彩逢星期二、四、六攪珠）
function prevDrawDate(dateObj) {
  const d = new Date(dateObj.getTime());
  do {
    d.setDate(d.getDate() - 1);
  } while (![2, 4, 6].includes(d.getDay()));
  return d;
}

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// 生成 1,000 期歷史數據集（最新 3 期為真實公開開獎示範，其餘 997 期為嚴格無放回均勻抽樣橫跨約 6.5 年）
export function buildDefaultDataset(targetCount = DEFAULT_DRAW_COUNT) {
  const draws = RECENT_AUTHENTIC_DRAWS.map((d) => ({
    ...d,
    numbers: [...d.numbers].sort((a, b) => a - b),
  }));

  const rng = mulberry32(20261215);
  let cursorDate = new Date('2026-11-28T21:30:00+08:00');
  let drawNum = 124;
  let currentYear = 2026;

  while (draws.length < targetCount) {
    cursorDate = prevDrawDate(cursorDate);
    const y = cursorDate.getFullYear();
    if (y < currentYear) {
      currentYear = y;
      // 每年約 150-156 期（逢二四六），倒推時重設該年尾期數
      drawNum = 152;
    }
    const pool = Array.from({ length: 49 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const main = pool.slice(0, 6).sort((a, b) => a - b);
    const extra = pool[6];
    const yearPrefix = String(currentYear).slice(-2);
    const id = `${yearPrefix}/${String(Math.max(1, drawNum)).padStart(3, '0')}`;
    draws.push({
      id,
      date: formatDateISO(cursorDate),
      numbers: main,
      extra,
      source: 'demo',
    });
    drawNum--;
    if (drawNum <= 0) drawNum = 1;
  }

  return draws;
}

export function loadDraws() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
    // 自動從舊版 120 期升級至 1,000 期，同時保留用戶曾手動新增的記錄
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const userEntries = Array.isArray(legacy) ? legacy.filter((d) => d.source === 'user') : [];
      const upgraded = buildDefaultDataset(DEFAULT_DRAW_COUNT);
      if (userEntries.length > 0) {
        const merged = [...userEntries, ...upgraded].sort((a, b) => b.date.localeCompare(a.date));
        saveDraws(merged);
        return merged;
      }
      saveDraws(upgraded);
      return upgraded;
    }
  } catch {
    // fallback to default
  }
  return buildDefaultDataset(DEFAULT_DRAW_COUNT);
}

export function saveDraws(draws) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draws));
  } catch {
    // ignore quota errors
  }
}

export function resetDraws() {
  const def = buildDefaultDataset(DEFAULT_DRAW_COUNT);
  saveDraws(def);
  return def;
}

// 驗證單期開獎記錄
export function validateDrawEntry({ id, date, numbers, extra }) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: '日期格式必須為 YYYY-MM-DD' };
  }
  if (!Array.isArray(numbers) || numbers.length !== 6) {
    return { ok: false, error: '必須輸入 6 個正選攪出號碼' };
  }
  const all = [...numbers, extra];
  if (all.some((n) => !Number.isInteger(n) || n < 1 || n > 49)) {
    return { ok: false, error: '所有號碼（含特別號碼）必須為 1 至 49 之整數' };
  }
  if (new Set(all).size !== 7) {
    return { ok: false, error: '6 個正選號碼與 1 個特別號碼不可重複' };
  }
  return {
    ok: true,
    entry: {
      id: (id && id.trim()) || `自訂/${date.slice(5)}`,
      date,
      numbers: [...numbers].sort((a, b) => a - b),
      extra,
      source: 'user',
    },
  };
}

// 解析 CSV 或 JSON 匯入
export function parseImportedDraws(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, error: '匯入內容不能為空' };

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      const list = Array.isArray(json) ? json : json.draws;
      if (!Array.isArray(list)) return { ok: false, error: 'JSON 必須為開獎陣列' };
      const validated = [];
      for (const item of list) {
        const res = validateDrawEntry({
          id: item.id || '',
          date: item.date,
          numbers: (item.numbers || []).map(Number),
          extra: Number(item.extra),
        });
        if (!res.ok) return { ok: false, error: `JSON 記錄無效 (${item.id || item.date}): ${res.error}` };
        validated.push(res.entry);
      }
      validated.sort((a, b) => b.date.localeCompare(a.date));
      return { ok: true, draws: validated };
    } catch (e) {
      return { ok: false, error: `JSON 解析失敗：${e.message}` };
    }
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const validated = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[,\t;]+/).map((c) => c.trim());
    if (i === 0 && isNaN(Number(cols[cols.length - 1]))) continue;
    let id = '';
    let date = '';
    let nums = [];
    let extra = NaN;
    if (cols.length >= 9) {
      id = cols[0];
      date = cols[1];
      nums = cols.slice(2, 8).map(Number);
      extra = Number(cols[8]);
    } else if (cols.length === 8) {
      date = cols[0];
      nums = cols.slice(1, 7).map(Number);
      extra = Number(cols[7]);
    } else {
      return { ok: false, error: `第 ${i + 1} 行欄位不足，需為：期數,日期,n1,n2,n3,n4,n5,n6,特別號` };
    }
    const res = validateDrawEntry({ id, date, numbers: nums, extra });
    if (!res.ok) return { ok: false, error: `第 ${i + 1} 行錯誤：${res.error}` };
    validated.push(res.entry);
  }
  if (validated.length === 0) return { ok: false, error: '未找到有效的開獎記錄' };
  validated.sort((a, b) => b.date.localeCompare(a.date));
  return { ok: true, draws: validated };
}

export function exportDrawsCSV(draws) {
  const header = '期數,日期,號碼1,號碼2,號碼3,號碼4,號碼5,號碼6,特別號碼';
  const rows = draws.map((d) => `${d.id},${d.date},${d.numbers.join(',')},${d.extra}`);
  return [header, ...rows].join('\n');
}

// 計算下一個六合彩攪珠日期（香港逢二、四、六 21:30）
export function getNextMarkSixDate(fromDate = new Date()) {
  const d = new Date(fromDate.getTime());
  const isDrawDay = [2, 4, 6].includes(d.getDay());
  if (isDrawDay && (d.getHours() < 21 || (d.getHours() === 21 && d.getMinutes() < 30))) {
    return formatDateISO(d);
  }
  do {
    d.setDate(d.getDate() + 1);
  } while (![2, 4, 6].includes(d.getDay()));
  return formatDateISO(d);
}
