// 風水、玄學、八字四柱與紫微斗數十二宮排盤引擎

import {
  HEAVENLY_STEMS,
  EARTHLY_BRANCHES,
  WUXING_GENERATES,
  WUXING_GENERATED_BY,
  WUXING_CONTROLS,
  WUXING_CONTROLLED_BY,
  FLYING_STARS,
  LOSHU_GRID_ORDER,
  ZIWEI_PALACES,
  ZIWEI_STAR_INFO,
  SIHUA_TABLE,
  getBallColor,
  getBallElement,
  getBallZodiac,
  getBallFlyingStar,
} from './constants.js';

// 精準中國農曆換算（採用瀏覽器／Node 內置天文農曆曆法，零外部依賴，支援閏月）
const LUNAR_DAY_NAMES = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];
const LUNAR_MONTH_NAMES = [
  '', '正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '臘月',
];

export function getExactLunarDate(dateStr) {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    const parts = fmt.formatToParts(new Date(`${dateStr}T12:00:00Z`));
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const rawMonth = String(map.month || '1');
    const isLeap = rawMonth.includes('bis') || rawMonth.toLowerCase().includes('l');
    const monthNum = Math.max(1, Math.min(12, parseInt(rawMonth, 10) || 1));
    const dayNum = Math.max(1, Math.min(30, parseInt(map.day, 10) || 1));
    const relatedYear = parseInt(map.relatedYear || map.year || dateStr.slice(0, 4), 10);
    // 紫微斗數閏月口訣：上半月（初一至十五）作本月，下半月（十六至三十）作下月
    const ziweiMonth = isLeap && dayNum > 15 ? (monthNum % 12) + 1 : monthNum;
    const text = `農曆${isLeap ? '閏' : ''}${LUNAR_MONTH_NAMES[monthNum]}${LUNAR_DAY_NAMES[dayNum] || `${dayNum}日`}`;
    return { lunarYear: relatedYear, lunarMonth: monthNum, ziweiMonth, lunarDay: dayNum, isLeap, text };
  } catch {
    const [bY, bM, bD] = dateStr.split('-').map(Number);
    const m = Math.max(1, Math.min(12, bM));
    const d = Math.max(1, Math.min(30, bD));
    return { lunarYear: bY, lunarMonth: m, ziweiMonth: m, lunarDay: d, isLeap: false, text: `農曆${LUNAR_MONTH_NAMES[m]}${LUNAR_DAY_NAMES[d]}` };
  }
}

// 儒略日數 JDN（格里曆精確公式）
export function getJDN(year, month, day) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

// 取得節氣太陽月地支索引（近似節氣交節日，寅月=2始於約2月4日立春）
function getSolarMonthBranchIndex(month, day) {
  const boundaries = [
    [1, 6, 1],   // 小寒 -> 丑
    [2, 4, 2],   // 立春 -> 寅
    [3, 6, 3],   // 驚蟄 -> 卯
    [4, 5, 4],   // 清明 -> 辰
    [5, 6, 5],   // 立夏 -> 巳
    [6, 6, 6],   // 芒種 -> 午
    [7, 7, 7],   // 小暑 -> 未
    [8, 8, 8],   // 立秋 -> 申
    [9, 8, 9],   // 白露 -> 酉
    [10, 8, 10], // 寒露 -> 戌
    [11, 7, 11], // 立冬 -> 亥
    [12, 7, 0],  // 大雪 -> 子
  ];
  let branchIdx = 0; // 1月1-5日屬上年子月
  for (const [m, d, bIdx] of boundaries) {
    if (month > m || (month === m && day >= d)) {
      branchIdx = bIdx;
    }
  }
  return branchIdx;
}

// 計算四柱干支 (Year, Month, Day, Hour Pillars)
export function calculateFourPillars(dateStr, hourBranchIdx = 11) {
  const [y, m, d] = dateStr.split('-').map(Number);
  // 以立春（約2月4日）定流年干支
  const ganZhiYear = m < 2 || (m === 2 && d < 4) ? y - 1 : y;
  const yearStemIdx = ((ganZhiYear - 4) % 10 + 10) % 10;
  const yearBranchIdx = ((ganZhiYear - 4) % 12 + 12) % 12;

  // 五虎遁月法
  const monthBranchIdx = getSolarMonthBranchIndex(m, d);
  const yinOffset = ((monthBranchIdx - 2) % 12 + 12) % 12;
  const monthStemIdx = ((yearStemIdx % 5) * 2 + 2 + yinOffset) % 10;

  // 精確六十甲子日柱（2000-01-01 = JDN 2451545 = 戊午 Index 54）
  const jdn = getJDN(y, m, d);
  const jiaziDay = ((jdn + 49) % 60 + 60) % 60;
  const dayStemIdx = jiaziDay % 10;
  const dayBranchIdx = jiaziDay % 12;

  // 五鼠遁時法
  const safeHourBranch = ((hourBranchIdx % 12) + 12) % 12;
  const hourStemIdx = ((dayStemIdx % 5) * 2 + safeHourBranch) % 10;

  const mkPillar = (sIdx, bIdx) => ({
    stemIdx: sIdx,
    branchIdx: bIdx,
    stem: HEAVENLY_STEMS[sIdx],
    branch: EARTHLY_BRANCHES[bIdx],
    text: HEAVENLY_STEMS[sIdx].name + EARTHLY_BRANCHES[bIdx].name,
  });

  return {
    solarDate: dateStr,
    lunarYear: ganZhiYear,
    jdn,
    year: mkPillar(yearStemIdx, yearBranchIdx),
    month: mkPillar(monthStemIdx, monthBranchIdx),
    day: mkPillar(dayStemIdx, dayBranchIdx),
    hour: mkPillar(hourStemIdx, safeHourBranch),
  };
}

// 財神方位與喜神方位（按日天干傳統口訣）
const WEALTH_DIR_BY_STEM = {
  甲: '東北', 乙: '東北',
  丙: '西南', 丁: '西南',
  戊: '正北', 己: '正北',
  庚: '正東', 辛: '正東',
  壬: '正南', 癸: '正南',
};

const JOY_DIR_BY_STEM = {
  甲: '東北', 己: '東北',
  乙: '西北', 庚: '西北',
  丙: '西南', 辛: '西南',
  丁: '正南', 壬: '正南',
  戊: '東南', 癸: '東南',
};

// 計算指定日期與時辰之風水與九宮飛星盤（預設香港攪珠時間 21:30 亥時，亦可傳入用戶當下即時時辰）
export function analyzeDrawFengShui(drawDateStr, hourBranchIdx = 11, timeLabel = null) {
  const safeHour = ((hourBranchIdx % 12) + 12) % 12;
  const pillars = calculateFourPillars(drawDateStr, safeHour);
  const hourBranchObj = EARTHLY_BRANCHES[safeHour];
  const displayTime = timeLabel || `${hourBranchObj.name}時（${hourBranchObj.hours}）`;
  const [, month] = drawDateStr.split('-').map(Number);

  // 流年中宮飛星（2026丙午年=1白入中，逐年逆數）
  const annualCenter = ((((1 - (pillars.lunarYear - 2026)) % 9) + 9) % 9) || 9;

  // 流日中宮飛星（冬至後陽遁順飛、夏至後陰遁逆飛）
  const isYangDun = month <= 6 || month === 12;
  const dailyCenter = isYangDun
    ? ((pillars.jdn % 9) + 1)
    : (9 - (pillars.jdn % 9));

  // 生成 3x3 洛書九宮格（每宮同時顯示流年飛星與流日飛星）
  const palaces = LOSHU_GRID_ORDER.map((cell) => {
    const offset = cell.base - 5; // 洛書基礎宮差值
    const annualStarNum = ((((annualCenter + offset - 1) % 9) + 9) % 9) + 1;
    const dailyStarNum = ((((dailyCenter + (isYangDun ? offset : -offset) - 1) % 9) + 9) % 9) + 1;

    const annualStar = FLYING_STARS[annualStarNum];
    const dailyStar = FLYING_STARS[dailyStarNum];

    // 判斷該宮位財氣評分
    const goodStars = new Set([1, 6, 8, 9]);
    let score = 50;
    if (goodStars.has(annualStarNum)) score += 22;
    if (goodStars.has(dailyStarNum)) score += 22;
    if (annualStarNum === 5 || dailyStarNum === 5) score -= 28;
    if (annualStarNum === 2 || dailyStarNum === 2) score -= 14;
    if (WUXING_GENERATES[annualStar.element] === dailyStar.element || WUXING_GENERATES[dailyStar.element] === annualStar.element) {
      score += 8;
    }

    return {
      ...cell,
      annualStar,
      dailyStar,
      score: Math.max(10, Math.min(100, score)),
      isWealthPalace: score >= 82,
    };
  });

  // 統計攪珠時空四柱五行能量
  const wuXingPower = { 金: 10, 木: 10, 水: 10, 火: 10, 土: 10 };
  const weights = [
    [pillars.year.stem.element, 14],
    [pillars.year.branch.element, 16],
    [pillars.month.stem.element, 16],
    [pillars.month.branch.element, 26], // 月令最旺
    [pillars.day.stem.element, 20],
    [pillars.day.branch.element, 18],
    [pillars.hour.stem.element, 14],
    [pillars.hour.branch.element, 18],  // 亥時水氣
  ];
  for (const [el, w] of weights) {
    wuXingPower[el] += w;
  }

  // 排序五行旺衰
  const sortedElements = Object.entries(wuXingPower).sort((a, b) => b[1] - a[1]);
  const dominantElement = sortedElements[0][0];
  const secondaryElement = sortedElements[1][0];
  const deficientElement = sortedElements[sortedElements.length - 1][0];
  // 攪珠天時旺氣（當令五行及其所生五行）
  const auspiciousElements = [dominantElement, WUXING_GENERATES[dominantElement]];

  // 選出最旺財位
  const bestWealthPalace = [...palaces].sort((a, b) => b.score - a.score)[0];
  const wealthDir = WEALTH_DIR_BY_STEM[pillars.day.stem.name];
  const joyDir = JOY_DIR_BY_STEM[pillars.day.stem.name];

  // 當期開運波色（按旺五行對應波色傾向）
  const elementToWave = {
    火: 'red',
    土: 'red',
    水: 'blue',
    金: 'blue',
    木: 'green',
  };
  const primaryWave = elementToWave[dominantElement];
  const secondaryWave = elementToWave[WUXING_GENERATES[dominantElement]];

  // 三合/六合當日吉肖（按日支三合局）
  const dayBIdx = pillars.day.branchIdx;
  const sanHe = [
    EARTHLY_BRANCHES[dayBIdx].zodiac,
    EARTHLY_BRANCHES[(dayBIdx + 4) % 12].zodiac,
    EARTHLY_BRANCHES[(dayBIdx + 8) % 12].zodiac,
  ];
  const liuHeIdx = (13 - dayBIdx) % 12; // 子丑合(0+1=1), 寅亥合(2+11=13)...
  const liuHe = EARTHLY_BRANCHES[liuHeIdx].zodiac;
  const luckyZodiacs = Array.from(new Set([...sanHe, liuHe]));

  // 當日飛星吉數（對應流日一白、六白、八白、九紫與當令五行）
  const goodStarNums = new Set([1, 6, 8, 9, dailyCenter]);
  const ballScores = {};
  for (let n = 1; n <= 49; n++) {
    let s = 48;
    const el = getBallElement(n);
    const wave = getBallColor(n);
    const zodiac = getBallZodiac(n, pillars.lunarYear);
    const fStar = getBallFlyingStar(n);

    if (el === dominantElement) s += 20;
    else if (el === WUXING_GENERATES[dominantElement]) s += 16;
    else if (el === secondaryElement) s += 10;
    else if (el === WUXING_CONTROLS[dominantElement]) s -= 8;

    if (wave === primaryWave) s += 8;
    else if (wave === secondaryWave) s += 5;

    if (luckyZodiacs.includes(zodiac)) s += 12;
    if (goodStarNums.has(fStar.num)) s += 10;
    if (fStar.num === 5) s -= 12;

    ballScores[n] = Math.max(15, Math.min(99, Math.round(s)));
  }

  return {
    drawDateStr,
    pillars,
    annualCenter,
    dailyCenter,
    isYangDun,
    palaces,
    bestWealthPalace,
    wealthDir,
    joyDir,
    wuXingPower,
    dominantElement,
    secondaryElement,
    deficientElement,
    auspiciousElements,
    primaryWave,
    secondaryWave,
    luckyZodiacs,
    ballScores,
    hourBranchIdx: safeHour,
    displayTime,
    summary: `起盤時空為 ${pillars.year.text}年 ${pillars.month.text}月 ${pillars.day.text}日 ${pillars.hour.text}時（${displayTime}）。流年「${FLYING_STARS[annualCenter].name}」入中，流日「${FLYING_STARS[dailyCenter].name}」主事；全盤五行以「${dominantElement}」氣最旺，順生「${WUXING_GENERATES[dominantElement]}」氣。最旺飛星財位落於【${bestWealthPalace.dir}（${bestWealthPalace.trigram}宮）】，財神位【${wealthDir}】，喜神位【${joyDir}】。`,
  };
}

// 計算個人八字喜用神與紫微斗數十二宮命盤
export function analyzePersonalDestiny({
  birthDate = '1990-06-15',
  birthHourBranch = 6, // 午時
  gender = 'male',
  drawFengShui,
}) {
  const pillars = calculateFourPillars(birthDate, birthHourBranch);
  const dayMaster = pillars.day.stem.element;

  // 統計個人八字五行力量
  const wuXing = { 金: 0, 木: 0, 水: 0, 火: 0, 土: 0 };
  const addW = (el, v) => { wuXing[el] += v; };
  addW(pillars.year.stem.element, 12);
  addW(pillars.year.branch.element, 14);
  addW(pillars.month.stem.element, 14);
  addW(pillars.month.branch.element, 30); // 月令得令與否
  addW(pillars.day.stem.element, 16);
  addW(pillars.day.branch.element, 18);
  addW(pillars.hour.stem.element, 12);
  addW(pillars.hour.branch.element, 14);

  // 同類（比劫 + 印星）vs 異類（食傷 + 財星 + 官殺）
  const resourceEl = WUXING_GENERATED_BY[dayMaster]; // 印星（生我）
  const outputEl = WUXING_GENERATES[dayMaster];      // 食傷（我生）
  const wealthEl = WUXING_CONTROLS[dayMaster];       // 財星（我剋）
  const officerEl = WUXING_CONTROLLED_BY[dayMaster]; // 官殺（剋我）

  const selfPower = wuXing[dayMaster] + wuXing[resourceEl];
  const otherPower = wuXing[outputEl] + wuXing[wealthEl] + wuXing[officerEl];
  const isStrong = selfPower >= otherPower;

  // 扶抑取用神：身強喜財星與食傷（洩秀生財）；身弱喜印星與比劫（扶身任財）
  const favorablePrimary = isStrong ? wealthEl : resourceEl;
  const favorableSecondary = isStrong ? outputEl : dayMaster;
  const unfavorable = isStrong ? resourceEl : officerEl;

  // --- 紫微斗數十二宮安星排盤（採用精準中國天文農曆月日） ---
  const exactLunar = getExactLunarDate(birthDate);
  const approxLunarMonth = exactLunar.ziweiMonth;
  const approxLunarDay = exactLunar.lunarDay;

  // 命宮地支：寅宮(2)起正月順數生月，逆數生時
  const mingBranchIdx = ((2 + (approxLunarMonth - 1) - birthHourBranch) % 12 + 12) % 12;

  // 五行局（2水、3木、4金、5土、6火）依命宮干支推算
  const bureauList = [
    { num: 2, name: '水二局', element: '水' },
    { num: 3, name: '木三局', element: '木' },
    { num: 4, name: '金四局', element: '金' },
    { num: 5, name: '土五局', element: '土' },
    { num: 6, name: '火六局', element: '火' },
  ];
  const bureau = bureauList[(pillars.year.stemIdx + mingBranchIdx) % 5];

  // 安紫微星位置（正統局數除日數法）
  const q = Math.ceil(approxLunarDay / bureau.num);
  const diff = q * bureau.num - approxLunarDay;
  let ziweiBranchIdx = (2 + q - 1) % 12;
  if (diff % 2 === 1) {
    ziweiBranchIdx = ((ziweiBranchIdx - diff) % 12 + 12) % 12;
  } else {
    ziweiBranchIdx = (ziweiBranchIdx + diff) % 12;
  }

  // 天府星與紫微星對稱於寅申軸線：(4 - ziweiBranchIdx + 12) % 12
  const tianfuBranchIdx = ((4 - ziweiBranchIdx) % 12 + 12) % 12;

  // 放置十四主星
  const branchStars = Array.from({ length: 12 }, () => []);
  const place = (idx, star) => branchStars[((idx % 12) + 12) % 12].push(star);

  // 紫微星系（逆行）
  place(ziweiBranchIdx, '紫微');
  place(ziweiBranchIdx - 1, '天機');
  place(ziweiBranchIdx - 3, '太陽');
  place(ziweiBranchIdx - 4, '武曲');
  place(ziweiBranchIdx - 5, '天同');
  place(ziweiBranchIdx - 8, '廉貞');

  // 天府星系（順行）
  place(tianfuBranchIdx, '天府');
  place(tianfuBranchIdx + 1, '太陰');
  place(tianfuBranchIdx + 2, '貪狼');
  place(tianfuBranchIdx + 3, '巨門');
  place(tianfuBranchIdx + 4, '天相');
  place(tianfuBranchIdx + 5, '天梁');
  place(tianfuBranchIdx + 6, '七殺');
  place(tianfuBranchIdx + 10, '破軍');

  // 本命四化 & 攪珠流日四化
  const natalSihua = SIHUA_TABLE[pillars.year.stem.name];
  const drawDaySihua = drawFengShui ? SIHUA_TABLE[drawFengShui.pillars.day.stem.name] : natalSihua;

  // 建立十二宮完整結構（索引 0..11 對應地支 子..亥）
  const palacesByBranch = Array.from({ length: 12 }, (_, bIdx) => {
    // 命宮起逆時針排十二宮
    const palaceOffset = ((mingBranchIdx - bIdx) % 12 + 12) % 12;
    const palaceName = ZIWEI_PALACES[palaceOffset];
    // 宮干（五虎遁法依生年天干定寅宮天干）
    const yinStem = ((pillars.year.stemIdx % 5) * 2 + 2) % 10;
    const stemIdx = (yinStem + ((bIdx - 2 + 12) % 12)) % 10;

    const stars = branchStars[bIdx].map((sName) => {
      const badges = [];
      for (const [k, v] of Object.entries(natalSihua)) {
        if (v === sName) badges.push(`生年${k}`);
      }
      for (const [k, v] of Object.entries(drawDaySihua)) {
        if (v === sName) badges.push(`日${k}`);
      }
      return {
        name: sName,
        info: ZIWEI_STAR_INFO[sName],
        badges,
      };
    });

    return {
      branchIdx: bIdx,
      branchName: EARTHLY_BRANCHES[bIdx].name,
      stemName: HEAVENLY_STEMS[stemIdx].name,
      palaceName,
      stars,
      isKeyWealthPalace: ['命宮', '財帛', '福德', '遷移'].includes(palaceName),
    };
  });

  const mingPalace = palacesByBranch.find((p) => p.palaceName === '命宮');
  const wealthPalace = palacesByBranch.find((p) => p.palaceName === '財帛');
  const fortunePalace = palacesByBranch.find((p) => p.palaceName === '福德');

  // 計算當期紫微偏財指數 (0-100)
  const keyStars = [...mingPalace.stars, ...wealthPalace.stars, ...fortunePalace.stars];
  let wealthLuckIndex = 65;
  if (keyStars.length > 0) {
    const avgStarWealth = keyStars.reduce((acc, s) => acc + s.info.wealth, 0) / keyStars.length;
    wealthLuckIndex = Math.round(avgStarWealth * 0.72 + 18);
  }
  // 檢查化祿/化權/化忌加持
  for (const s of keyStars) {
    if (s.badges.some((b) => b.includes('祿'))) wealthLuckIndex += 7;
    if (s.badges.some((b) => b.includes('權'))) wealthLuckIndex += 4;
    if (s.badges.some((b) => b.includes('忌'))) wealthLuckIndex -= 6;
  }
  // 檢查流日五行是否與個人喜用神契合
  if (drawFengShui && drawFengShui.auspiciousElements.includes(favorablePrimary)) {
    wealthLuckIndex += 8;
  }
  wealthLuckIndex = Math.max(38, Math.min(98, wealthLuckIndex));

  // 個人開運生肖（年支三合 + 六合）
  const yBIdx = pillars.year.branchIdx;
  const personalZodiacs = Array.from(
    new Set([
      EARTHLY_BRANCHES[yBIdx].zodiac,
      EARTHLY_BRANCHES[(yBIdx + 4) % 12].zodiac,
      EARTHLY_BRANCHES[(yBIdx + 8) % 12].zodiac,
      EARTHLY_BRANCHES[(13 - yBIdx) % 12].zodiac,
    ])
  );

  // 個人開運尾數（依喜用五行之河圖數）
  const elementTails = { 水: [1, 6], 火: [2, 7], 木: [3, 8], 金: [4, 9], 土: [5, 0] };
  const luckyTails = [...elementTails[favorablePrimary], ...elementTails[favorableSecondary]];

  // 個人開運波色
  const elToWave = { 火: 'red', 土: 'red', 水: 'blue', 金: 'blue', 木: 'green' };
  const luckyWave = elToWave[favorablePrimary];

  // 為 1-49 號計算「人合（個人八字 + 紫微）契合度評分」
  const drawYear = drawFengShui ? drawFengShui.pillars.lunarYear : 2026;
  const mainWealthStar = wealthPalace.stars[0]?.name || mingPalace.stars[0]?.name || '天府';
  const ballScores = {};

  for (let n = 1; n <= 49; n++) {
    let s = 46;
    const el = getBallElement(n);
    const wave = getBallColor(n);
    const zodiac = getBallZodiac(n, drawYear);

    if (el === favorablePrimary) s += 24;
    else if (el === favorableSecondary) s += 16;
    else if (el === unfavorable) s -= 12;

    if (luckyTails.includes(n % 10)) s += 8;
    if (wave === luckyWave) s += 8;
    if (personalZodiacs.includes(zodiac)) s += 11;

    // 紫微主星個性微調（太陽喜單數、太陰喜雙數、武曲/貪狼喜高區段大數等）
    if (mainWealthStar === '太陽' && n % 2 === 1) s += 5;
    if (mainWealthStar === '太陰' && n % 2 === 0) s += 5;
    if ((mainWealthStar === '武曲' || mainWealthStar === '紫微') && n >= 25) s += 4;
    if (mainWealthStar === '天機' && n <= 24) s += 4;

    ballScores[n] = Math.max(15, Math.min(99, Math.round(s)));
  }

  const wealthStarNames = wealthPalace.stars.map((s) => s.name).join('、') || '空宮（借對宮福德星曜）';
  const mingStarNames = mingPalace.stars.map((s) => s.name).join('、') || '空宮（借對宮遷移星曜）';
  const topTrait = wealthPalace.stars[0]?.info.trait || mingPalace.stars[0]?.info.trait || '以柔克剛，宜採均衡分散策略';

  return {
    birthDate,
    birthHourBranch,
    gender,
    exactLunar,
    pillars,
    dayMaster,
    isStrong,
    wuXing,
    favorablePrimary,
    favorableSecondary,
    unfavorable,
    bureau,
    mingPalace,
    wealthPalace,
    fortunePalace,
    palacesByBranch,
    natalSihua,
    drawDaySihua,
    wealthLuckIndex,
    personalZodiacs,
    luckyTails,
    luckyWave,
    ballScores,
    commentary: `閣下日主屬「${dayMaster}」（${isStrong ? '身強能任財' : '身弱喜印比扶身'}），八字喜用神首推【${favorablePrimary}】、次喜【${favorableSecondary}】，宜避【${unfavorable}】。紫微斗數為「${bureau.name}」，命宮坐【${mingStarNames}】，財帛宮見【${wealthStarNames}】——${topTrait}。本攪珠日流日「${drawDaySihua.祿}化祿」引動偏財氣場，建議結合尾數 ${luckyTails.join('、')} 與貴人肖（${personalZodiacs.join('、')}）佈局。`,
  };
}
