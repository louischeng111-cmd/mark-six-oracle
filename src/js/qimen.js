// 奇門遁甲時家轉盤排盤與六合彩吉數評分引擎 (Qi Men Dun Jia Engine)

import {
  LOSHU_GRID_ORDER,
  WUXING_GENERATES,
  WUXING_CONTROLS,
  getBallElement,
} from './constants.js';
import { calculateFourPillars } from './metaphysics.js';

// 八宮轉盤順時針地支宮位順序（不含中五宮：坎1→艮8→震3→巽4→離9→坤2→兌7→乾6）
const RING_ORDER = [1, 8, 3, 4, 9, 2, 7, 6];

// 三奇六儀固定順序（陽遁順飛、陰遁逆飛）
const QI_YI_ORDER = ['戊', '己', '庚', '辛', '壬', '癸', '丁', '丙', '乙'];

// 洛書九宮原本位對應之原始九星與八門
const PALACE_BASE_INFO = {
  1: { name: '坎一宮', dir: '正北', element: '水', star: '天蓬', gate: '休門' },
  2: { name: '坤二宮', dir: '西南', element: '土', star: '天芮', gate: '死門' },
  3: { name: '震三宮', dir: '正東', element: '木', star: '天沖', gate: '傷門' },
  4: { name: '巽四宮', dir: '東南', element: '木', star: '天輔', gate: '杜門' },
  5: { name: '中五宮', dir: '中宮', element: '土', star: '天禽', gate: '中宮' },
  6: { name: '乾六宮', dir: '西北', element: '金', star: '天心', gate: '開門' },
  7: { name: '兌七宮', dir: '正西', element: '金', star: '天柱', gate: '驚門' },
  8: { name: '艮八宮', dir: '東北', element: '土', star: '天任', gate: '生門' },
  9: { name: '離九宮', dir: '正南', element: '火', star: '天英', gate: '景門' },
};

// 八門吉凶與財運屬性
export const QIMEN_GATES = {
  開門: { nature: '大吉', element: '金', score: 26, desc: '百事開通、利開局與主膽' },
  休門: { nature: '吉', element: '水', score: 22, desc: '貴人相助、利穩健單式與水數' },
  生門: { nature: '大吉', element: '土', score: 30, desc: '第一求財吉門、生財納福' },
  傷門: { nature: '平', element: '木', score: 6, desc: '利博弈爭勝，宜防過急' },
  杜門: { nature: '平', element: '木', score: -4, desc: '藏而不露、宜守不宜攻' },
  景門: { nature: '平', element: '火', score: 10, desc: '明察數理、利文思紅波' },
  死門: { nature: '凶', element: '土', score: -18, desc: '氣場凝滯、宜避其宮數' },
  驚門: { nature: '凶', element: '金', score: -12, desc: '波動驚疑、謹防假象' },
};

// 九星吉凶屬性
export const QIMEN_STARS = {
  天心: { nature: '大吉', element: '金', score: 16 },
  天輔: { nature: '大吉', element: '木', score: 14 },
  天任: { nature: '吉', element: '土', score: 15 },
  天沖: { nature: '吉', element: '木', score: 10 },
  天禽: { nature: '大吉', element: '土', score: 16 },
  天英: { nature: '平', element: '火', score: 5 },
  天柱: { nature: '凶', element: '金', score: -6 },
  天芮: { nature: '凶', element: '土', score: -10 },
  天蓬: { nature: '凶', element: '水', score: -4 },
};

// 八神順序（陽遁順排、陰遁逆排）
const DEITIES_ORDER = ['值符', '騰蛇', '太陰', '六合', '白虎', '玄武', '九地', '九天'];
export const QIMEN_DEITIES = {
  值符: { nature: '大吉', score: 16, desc: '百惡消散、主星護財' },
  太陰: { nature: '吉', score: 12, desc: '暗中得利、利亥時攪珠' },
  六合: { nature: '吉', score: 13, desc: '和合生財、利膽拖配搭' },
  九地: { nature: '吉', score: 9, desc: '穩守聚財、利冷門回補' },
  九天: { nature: '吉', score: 12, desc: '威揚高舉、利大數出奇' },
  騰蛇: { nature: '凶', score: -8, desc: '虛驚多變' },
  白虎: { nature: '凶', score: -10, desc: '剛猛破耗' },
  玄武: { nature: '凶', score: -7, desc: '迷霧難測' },
};

// 24 節氣對應陰陽遁三元局數表（冬至起陽遁，夏至起陰遁）
const SOLAR_TERMS_JU = [
  { name: '冬至', m: 12, d: 21, yang: true, ju: [1, 7, 4] },
  { name: '小寒', m: 1, d: 5, yang: true, ju: [2, 8, 5] },
  { name: '大寒', m: 1, d: 20, yang: true, ju: [3, 9, 6] },
  { name: '立春', m: 2, d: 4, yang: true, ju: [8, 5, 2] },
  { name: '雨水', m: 2, d: 19, yang: true, ju: [9, 6, 3] },
  { name: '驚蟄', m: 3, d: 5, yang: true, ju: [1, 7, 4] },
  { name: '春分', m: 3, d: 20, yang: true, ju: [3, 9, 6] },
  { name: '清明', m: 4, d: 4, yang: true, ju: [4, 1, 7] },
  { name: '穀雨', m: 4, d: 20, yang: true, ju: [5, 2, 8] },
  { name: '立夏', m: 5, d: 5, yang: true, ju: [4, 1, 7] },
  { name: '小滿', m: 5, d: 21, yang: true, ju: [5, 2, 8] },
  { name: '芒種', m: 6, d: 5, yang: true, ju: [6, 3, 9] },
  { name: '夏至', m: 6, d: 21, yang: false, ju: [9, 3, 6] },
  { name: '小暑', m: 7, d: 7, yang: false, ju: [8, 2, 5] },
  { name: '大暑', m: 7, d: 22, yang: false, ju: [7, 1, 4] },
  { name: '立秋', m: 8, d: 7, yang: false, ju: [2, 5, 8] },
  { name: '處暑', m: 8, d: 23, yang: false, ju: [1, 4, 7] },
  { name: '白露', m: 9, d: 7, yang: false, ju: [9, 3, 6] },
  { name: '秋分', m: 9, d: 23, yang: false, ju: [7, 1, 4] },
  { name: '寒露', m: 10, d: 8, yang: false, ju: [6, 9, 3] },
  { name: '霜降', m: 10, d: 23, yang: false, ju: [5, 8, 2] },
  { name: '立冬', m: 11, d: 7, yang: false, ju: [6, 9, 3] },
  { name: '小雪', m: 11, d: 22, yang: false, ju: [5, 8, 2] },
  { name: '大雪', m: 12, d: 7, yang: false, ju: [4, 7, 1] },
];

function findSolarTerm(month, day) {
  const md = month * 100 + day;
  if (md >= 1221 || md < 105) return SOLAR_TERMS_JU[0];
  let matched = SOLAR_TERMS_JU[1];
  for (let i = 1; i < SOLAR_TERMS_JU.length; i++) {
    const t = SOLAR_TERMS_JU[i];
    if (md >= t.m * 100 + t.d) matched = t;
  }
  return matched;
}

// 計算時柱之六十甲子索引與旬首六儀
function getJiaziIndex(stemIdx, branchIdx) {
  for (let i = 0; i < 60; i++) {
    if (i % 10 === stemIdx && i % 12 === branchIdx) return i;
  }
  return 0;
}

const XUN_HEADS = [
  { name: '甲子戊', yi: '戊' },
  { name: '甲戌己', yi: '己' },
  { name: '甲申庚', yi: '庚' },
  { name: '甲午辛', yi: '辛' },
  { name: '甲辰壬', yi: '壬' },
  { name: '甲寅癸', yi: '癸' },
];

// 主排盤函數：計算指定攪珠日期與時辰（預設 21:30 亥時=11）的奇門遁甲局
export function analyzeQiMenDunJia(drawDateStr, hourBranchIdx = 11) {
  const pillars = calculateFourPillars(drawDateStr, hourBranchIdx);
  const [, month, day] = drawDateStr.split('-').map(Number);

  // 1. 定節氣、三元與陰陽遁局數
  const term = findSolarTerm(month, day);
  const dayJiazi = getJiaziIndex(pillars.day.stemIdx, pillars.day.branchIdx);
  const yuanIdx = Math.floor((dayJiazi % 15) / 5); // 0=上元, 1=中元, 2=下元
  const yuanNames = ['上元', '中元', '下元'];
  const juNum = term.ju[yuanIdx];
  const isYang = term.yang;

  // 2. 排地盤三奇六儀（1..9宮）
  const earthPlate = {};
  for (let step = 0; step < 9; step++) {
    const pNum = isYang
      ? ((juNum - 1 + step) % 9) + 1
      : ((((juNum - 1 - step) % 9) + 9) % 9) + 1;
    earthPlate[pNum] = QI_YI_ORDER[step];
  }

  // 3. 找時辰旬首，定值符星與值使門
  const hourJiazi = getJiaziIndex(pillars.hour.stemIdx, pillars.hour.branchIdx);
  const xunIdx = Math.floor(hourJiazi / 10);
  const xunOffset = hourJiazi % 10; // 旬內經過步數
  const xunHead = XUN_HEADS[xunIdx];

  // 找旬首六儀落於地盤哪一宮
  let xunPalace = 1;
  for (let p = 1; p <= 9; p++) {
    if (earthPlate[p] === xunHead.yi) {
      xunPalace = p;
      break;
    }
  }
  const effectiveXunPalace = xunPalace === 5 ? 2 : xunPalace; // 中五寄坤二
  const zhiFuStar = PALACE_BASE_INFO[xunPalace].star;
  const zhiShiGate = xunPalace === 5 ? '死門' : PALACE_BASE_INFO[xunPalace].gate;

  // 4. 值符隨時干落宮（若時干為甲則落旬首原宮）
  const hourStemChar = pillars.hour.stem.name;
  const targetStem = hourStemChar === '甲' ? xunHead.yi : hourStemChar;
  let zhiFuDestPalace = effectiveXunPalace;
  for (let p = 1; p <= 9; p++) {
    if (earthPlate[p] === targetStem) {
      zhiFuDestPalace = p === 5 ? 2 : p;
      break;
    }
  }

  // 5. 轉動天盤九星與天盤干
  const ringStarOriginIdx = RING_ORDER.indexOf(effectiveXunPalace);
  const ringStarDestIdx = RING_ORDER.indexOf(zhiFuDestPalace);
  const starShift = (ringStarDestIdx - ringStarOriginIdx + 8) % 8;

  const heavenStarPlate = {};
  const heavenStemPlate = {};
  for (let i = 0; i < 8; i++) {
    const srcPalace = RING_ORDER[i];
    const dstPalace = RING_ORDER[(i + starShift) % 8];
    heavenStarPlate[dstPalace] = PALACE_BASE_INFO[srcPalace].star;
    heavenStemPlate[dstPalace] = earthPlate[srcPalace];
  }
  heavenStarPlate[5] = '天禽';
  heavenStemPlate[5] = earthPlate[5];

  // 6. 值使門隨時宮落宮（按九宮飛布走 xunOffset 步，中五寄坤二）
  let zhiShiDestPalace = isYang
    ? ((xunPalace - 1 + xunOffset) % 9) + 1
    : ((((xunPalace - 1 - xunOffset) % 9) + 9) % 9) + 1;
  if (zhiShiDestPalace === 5) zhiShiDestPalace = 2;

  const ringGateOriginIdx = RING_ORDER.indexOf(effectiveXunPalace);
  const ringGateDestIdx = RING_ORDER.indexOf(zhiShiDestPalace);
  const gateShift = (ringGateDestIdx - ringGateOriginIdx + 8) % 8;

  const gatePlate = {};
  for (let i = 0; i < 8; i++) {
    const srcPalace = RING_ORDER[i];
    const dstPalace = RING_ORDER[(i + gateShift) % 8];
    gatePlate[dstPalace] = PALACE_BASE_INFO[srcPalace].gate;
  }
  gatePlate[5] = '中宮';

  // 7. 排八神（值符落於值符星落宮，陽順陰逆）
  const deityPlate = {};
  for (let i = 0; i < 8; i++) {
    const idx = isYang ? (ringStarDestIdx + i) % 8 : (ringStarDestIdx - i + 8) % 8;
    deityPlate[RING_ORDER[idx]] = DEITIES_ORDER[i];
  }
  deityPlate[5] = '中樞';

  // 8. 組裝 3x3 洛書九宮奇門盤並計算各宮財氣分與特殊吉格
  const formations = [];
  const palaceScoreMap = {};
  let shengMenPalace = null;
  let kaiMenPalace = null;
  let xiuMenPalace = null;

  const palaces = LOSHU_GRID_ORDER.map((cell) => {
    const pNum = cell.base;
    const hStar = heavenStarPlate[pNum];
    const hStem = heavenStemPlate[pNum];
    const eStem = earthPlate[pNum];
    const gate = gatePlate[pNum];
    const deity = deityPlate[pNum];

    if (gate === '生門') shengMenPalace = { pNum, dir: cell.dir, trigram: cell.trigram, star: hStar, deity, hStem, eStem };
    if (gate === '開門') kaiMenPalace = { pNum, dir: cell.dir, trigram: cell.trigram, star: hStar, deity, hStem, eStem };
    if (gate === '休門') xiuMenPalace = { pNum, dir: cell.dir, trigram: cell.trigram, star: hStar, deity, hStem, eStem };

    let score = 50;
    const tags = [];

    if (pNum !== 5) {
      score += QIMEN_GATES[gate]?.score || 0;
      score += QIMEN_STARS[hStar]?.score || 0;
      score += QIMEN_DEITIES[deity]?.score || 0;

      // 三奇加持（乙、丙、丁）與甲子戊財儀
      if (['乙', '丙', '丁'].includes(hStem)) {
        score += 10;
        tags.push(`${hStem}奇臨宮`);
      }
      if (hStem === '戊' || eStem === '戊') {
        score += 8;
        tags.push('甲子戊財');
      }
      // 經典奇門大吉格檢驗
      if (hStem === '戊' && eStem === '丙') {
        score += 14;
        tags.push('青龍返首');
        formations.push(`【青龍返首】落${cell.dir}（${gate}）`);
      } else if (hStem === '丙' && eStem === '戊') {
        score += 14;
        tags.push('飛鳥跌穴');
        formations.push(`【飛鳥跌穴】落${cell.dir}（${gate}）`);
      } else if (['開門', '休門', '生門'].includes(gate) && ['乙', '丙', '丁'].includes(hStem)) {
        tags.push('吉門得奇');
        formations.push(`【${gate}得${hStem}奇】落${cell.dir}`);
      }
    } else {
      score = 62; // 中五寄坤
      tags.push('天禽中樞');
    }

    const clamped = Math.max(15, Math.min(99, Math.round(score)));
    palaceScoreMap[pNum] = clamped;

    return {
      ...cell,
      palaceNum: pNum,
      element: PALACE_BASE_INFO[pNum].element,
      heavenStar: hStar,
      heavenStem: hStem,
      earthStem: eStem,
      gate,
      deity,
      score: clamped,
      tags,
      isAuspicious: ['生門', '開門', '休門'].includes(gate),
      isWealthGate: gate === '生門',
    };
  });

  // 選出最旺吉宮
  const topPalaces = [...palaces].filter((p) => p.palaceNum !== 5).sort((a, b) => b.score - a.score);
  const bestPalace = topPalaces[0];
  const shengEl = shengMenPalace ? PALACE_BASE_INFO[shengMenPalace.pNum].element : '土';

  // 9. 計算 1-49 號之奇門遁甲專屬評分 (ballScores)
  const ballScores = {};
  const ballNotes = {};
  for (let n = 1; n <= 49; n++) {
    const rawPalace = ((n - 1) % 9) + 1;
    const effPalace = rawPalace === 5 ? 2 : rawPalace;
    const pObj = palaces.find((p) => p.palaceNum === effPalace);
    const el = getBallElement(n);

    let s = pObj ? pObj.score : 55;
    // 與生門財宮五行相生或同氣加分
    if (el === shengEl) s += 8;
    else if (WUXING_GENERATES[el] === shengEl || WUXING_GENERATES[shengEl] === el) s += 6;
    else if (WUXING_CONTROLS[shengEl] === el) s -= 4;

    // 對應生門/開門/休門宮數額外提權
    if (shengMenPalace && rawPalace === shengMenPalace.pNum) s += 6;
    if (kaiMenPalace && rawPalace === kaiMenPalace.pNum) s += 4;

    ballScores[n] = Math.max(18, Math.min(99, Math.round(s)));
    ballNotes[n] = pObj ? `${pObj.gate}・${pObj.heavenStar}（${pObj.deity}）` : '天禽中宮';
  }

  const juLabel = `${term.name}${yuanNames[yuanIdx]} · ${isYang ? '陽' : '陰'}遁${['', '一', '二', '三', '四', '五', '六', '七', '八', '九'][juNum]}局`;

  return {
    drawDateStr,
    pillars,
    termName: term.name,
    yuanName: yuanNames[yuanIdx],
    isYang,
    juNum,
    juLabel,
    xunHead,
    zhiFuStar,
    zhiShiGate,
    palaces,
    shengMenPalace,
    kaiMenPalace,
    xiuMenPalace,
    bestPalace,
    formations,
    ballScores,
    ballNotes,
    summary: `本攪珠時辰起「${juLabel}」，旬首【${xunHead.name}】，值符【${zhiFuStar}】、值使【${zhiShiGate}】。第一求財「生門」落於【${shengMenPalace?.dir}（${shengMenPalace?.trigram}宮，臨${shengMenPalace?.star}・${shengMenPalace?.deity}）】，「開門」落於【${kaiMenPalace?.dir}】。全盤氣場最旺為【${bestPalace.dir}・${bestPalace.gate}（${bestPalace.score}分）】${formations.length ? `，並見吉格：${formations.slice(0, 2).join('、')}` : ''}。`,
  };
}
