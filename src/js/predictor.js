// 六維全融攪珠幾率預測與蒙地卡羅模擬引擎 (Quantitative + Feng Shui + Zi Wei + Qi Men Predictor)

import { TOTAL_BALLS, COLOR_LABELS } from './constants.js';

export const PRESET_WEIGHTS = {
  balanced: {
    label: '全維雙修（數理＋三式玄學均衡）',
    bayesian: 20,
    overdue: 16,
    cooccurrence: 14,
    fengshui: 17,
    ziwei: 16,
    qimen: 17,
  },
  quant: {
    label: '精算純數派（統計優先）',
    bayesian: 38,
    overdue: 28,
    cooccurrence: 24,
    fengshui: 4,
    ziwei: 3,
    qimen: 3,
  },
  metaphysics: {
    label: '玄學天機派（風水紫微奇門優先）',
    bayesian: 7,
    overdue: 5,
    cooccurrence: 3,
    fengshui: 28,
    ziwei: 27,
    qimen: 30,
  },
};

function normalizeToRange(valuesMap, minOut = 25, maxOut = 97) {
  const vals = Object.values(valuesMap);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;
  const out = {};
  for (const [k, v] of Object.entries(valuesMap)) {
    out[k] = minOut + ((v - minV) / span) * (maxOut - minOut);
  }
  return out;
}

// 計算 1-49 號六維度評分（貝葉斯、遺漏、共現、風水九宮、紫微八字、奇門遁甲）與綜合排名
export function computePredictions({ stats, drawFengShui, personalDestiny, qimen, weights }) {
  const N = Math.max(1, stats.totalDraws);
  const priorAlpha = 8;

  // 1. 貝葉斯平滑頻率分
  const rawBayes = {};
  for (let n = 1; n <= TOTAL_BALLS; n++) {
    const b = stats.balls[n];
    const posterior = (b.mainCount + priorAlpha) / (6 * N + TOTAL_BALLS * priorAlpha);
    const recentBoost = b.recent30Count / 30;
    rawBayes[n] = posterior * 0.72 + recentBoost * 0.28;
  }
  const bayesianScores = normalizeToRange(rawBayes, 28, 96);

  // 2. 遺漏均值回歸 / 風險率指數
  const rawOverdue = {};
  for (let n = 1; n <= TOTAL_BALLS; n++) {
    const gap = stats.balls[n].currentGap;
    const avgGap = Math.max(1, stats.balls[n].avgGap);
    const ratio = gap / avgGap;
    rawOverdue[n] = Math.log1p(gap) * 0.65 + Math.min(2.5, ratio) * 0.35;
  }
  const overdueScores = normalizeToRange(rawOverdue, 22, 96);

  // 3. 共現網絡中心度
  const anchors = stats.hotBalls.slice(0, 8).map((b) => b.number);
  const rawCo = {};
  for (let n = 1; n <= TOTAL_BALLS; n++) {
    let sumCo = 0;
    for (const a of anchors) {
      if (a !== n) sumCo += stats.coMatrix[n][a];
    }
    rawCo[n] = sumCo;
  }
  const coScores = normalizeToRange(rawCo, 26, 95);

  const wB = weights.bayesian ?? 20;
  const wO = weights.overdue ?? 16;
  const wC = weights.cooccurrence ?? 14;
  const wFS = weights.fengshui ?? 17;
  const wZW = weights.ziwei ?? 16;
  const wQM = weights.qimen ?? 17;

  const wSum = Math.max(0.001, wB + wO + wC + wFS + wZW + wQM);
  const wMathSum = Math.max(0.001, wB + wO + wC);
  const wMetaSum = Math.max(0.001, wFS + wZW + wQM);

  const scored = [];
  let expSum = 0;

  for (let n = 1; n <= TOTAL_BALLS; n++) {
    const b = stats.balls[n];
    const sBayes = bayesianScores[n];
    const sOver = overdueScores[n];
    const sCo = coScores[n];
    const sFS = drawFengShui.ballScores[n];
    const sZW = personalDestiny.ballScores[n];
    const sQM = qimen ? qimen.ballScores[n] : 60;

    const mathScore = (sBayes * wB + sOver * wO + sCo * wC) / wMathSum;
    const metaScore = (sFS * wFS + sZW * wZW + sQM * wQM) / wMetaSum;
    const composite =
      (sBayes * wB + sOver * wO + sCo * wC + sFS * wFS + sZW * wZW + sQM * wQM) / wSum;

    // 數玄奇門全維共振度（幾何平均：數理、風水紫微、奇門三方皆高者作主膽）
    const synergyScore = Math.cbrt(Math.max(1, mathScore) * Math.max(1, (sFS + sZW) / 2) * Math.max(1, sQM));

    const relWeight = Math.exp((composite - 60) / 28);
    expSum += relWeight;

    const tags = [];
    if (b.zScore >= 1.0) tags.push('統計熱門');
    if (b.currentGap >= 12) tags.push(`遺漏${b.currentGap}期`);
    if (sCo >= 80) tags.push('高共現紐帶');
    if (qimen && sQM >= 80) tags.push(`奇門${qimen.ballNotes[n].split('・')[0]}`);
    if (drawFengShui.auspiciousElements.includes(b.element)) tags.push(`天時旺${b.element}`);
    if (b.element === personalDestiny.favorablePrimary) tags.push(`八字喜${b.element}`);
    if (personalDestiny.personalZodiacs.includes(b.zodiac)) tags.push(`貴人肖${b.zodiac}`);
    if ([1, 6, 8, 9].includes(b.flyingStar.num)) tags.push(b.flyingStar.name.slice(0, 2) + '吉星');

    scored.push({
      number: n,
      color: b.color,
      colorLabel: COLOR_LABELS[b.color],
      element: b.element,
      zodiac: b.zodiac,
      flyingStar: b.flyingStar,
      qimenNote: qimen ? qimen.ballNotes[n] : '',
      mainCount: b.mainCount,
      currentGap: b.currentGap,
      zScore: b.zScore,
      subScores: {
        bayesian: Math.round(sBayes),
        overdue: Math.round(sOver),
        cooccurrence: Math.round(sCo),
        fengshui: Math.round(sFS),
        ziwei: Math.round(sZW),
        qimen: Math.round(sQM),
      },
      mathScore: Math.round(mathScore * 10) / 10,
      metaScore: Math.round(metaScore * 10) / 10,
      composite: Math.round(composite * 10) / 10,
      synergyScore: Math.round(synergyScore * 10) / 10,
      relWeight,
      trueProbPct: (6 / TOTAL_BALLS) * 100,
      weightedIndexPct: 0,
      tags: tags.slice(0, 4),
    });
  }

  for (const item of scored) {
    item.weightedIndexPct = Math.round(((item.relWeight / expSum) * 6 * 100) * 100) / 100;
  }

  const ranked = [...scored].sort((a, b) => b.composite - a.composite || b.synergyScore - a.synergyScore);
  const byNumber = {};
  for (const item of scored) byNumber[item.number] = item;

  const bankerCandidates = [...scored]
    .sort((a, b) => b.synergyScore - a.synergyScore || b.composite - a.composite)
    .slice(0, 10);

  return {
    ranked,
    byNumber,
    top12: ranked.slice(0, 12),
    bankerCandidates,
  };
}

// 蒙地卡羅模擬器（10,000 次加權無放回抽樣）
export function runMonteCarloSimulation(scoredList, trials = 10000) {
  const counts = new Uint32Array(50);
  let sumTotal = 0;
  let balancedSumCount = 0;
  let balancedOddEvenCount = 0;
  let colorCompleteCount = 0;

  const weights = scoredList.map((s) => ({ n: s.number, w: s.relWeight, color: s.color }));

  for (let t = 0; t < trials; t++) {
    const top6 = [];
    for (let i = 0; i < weights.length; i++) {
      const u = Math.random() || 1e-12;
      const key = Math.log(u) / weights[i].w;
      if (top6.length < 6) {
        top6.push({ n: weights[i].n, color: weights[i].color, key });
        if (top6.length === 6) top6.sort((a, b) => a.key - b.key);
      } else if (key > top6[0].key) {
        top6[0] = { n: weights[i].n, color: weights[i].color, key };
        top6.sort((a, b) => a.key - b.key);
      }
    }

    let s = 0;
    let odd = 0;
    let hasR = false;
    let hasB = false;
    let hasG = false;

    for (let j = 0; j < 6; j++) {
      const ball = top6[j];
      counts[ball.n]++;
      s += ball.n;
      if (ball.n % 2 === 1) odd++;
      if (ball.color === 'red') hasR = true;
      else if (ball.color === 'blue') hasB = true;
      else hasG = true;
    }

    sumTotal += s;
    if (s >= 115 && s <= 185) balancedSumCount++;
    if (odd >= 2 && odd <= 4) balancedOddEvenCount++;
    if (hasR && hasB && hasG) colorCompleteCount++;
  }

  const topSimulated = [];
  for (let n = 1; n <= 49; n++) {
    topSimulated.push({
      number: n,
      hits: counts[n],
      ratePct: Math.round((counts[n] / trials) * 10000) / 100,
    });
  }
  topSimulated.sort((a, b) => b.hits - a.hits);

  return {
    trials,
    avgSum: Math.round((sumTotal / trials) * 10) / 10,
    balancedSumPct: Math.round((balancedSumCount / trials) * 1000) / 10,
    balancedOddEvenPct: Math.round((balancedOddEvenCount / trials) * 1000) / 10,
    colorCompletePct: Math.round((colorCompleteCount / trials) * 1000) / 10,
    topSimulated: topSimulated.slice(0, 10),
  };
}
