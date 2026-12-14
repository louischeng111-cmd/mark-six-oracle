// 數學、統計與精算核心引擎 (Mathematician, Statistician & Actuary Core)

import {
  TOTAL_BALLS,
  getBallColor,
  getBallElement,
  getBallZodiac,
  getBallFlyingStar,
  HKJC_PRIZE_TIERS,
} from './constants.js';

// 精確組合數 C(n, k)
export function comb(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const m = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= m; i++) {
    res = (res * (n - m + i)) / i;
  }
  return Math.round(res);
}

export const TOTAL_COMBINATIONS = comb(49, 6); // 13,983,816

// 標準常態誤差補函數 erfc(x) (Abramowitz & Stegun 7.1.26)
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

// 卡方分佈右尾 p 值（Wilson-Hilferty 立方根近似，df=48 精度極高）
export function chiSquarePValue(chiSq, df = 48) {
  if (chiSq <= 0) return 1;
  const z = (Math.pow(chiSq / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  return Math.max(0, Math.min(1, 0.5 * erfc(z / Math.SQRT2)));
}

// 計算完整歷史統計報告
export function computeStatistics(draws, lunarYear = 2026) {
  const N = draws.length;
  const pMain = 6 / TOTAL_BALLS;
  const expectedMain = N * pMain;
  const stdMain = Math.sqrt(N * pMain * (1 - pMain));

  // 初始化 1..49 統計結構
  const balls = {};
  for (let n = 1; n <= TOTAL_BALLS; n++) {
    balls[n] = {
      number: n,
      color: getBallColor(n),
      element: getBallElement(n),
      zodiac: getBallZodiac(n, lunarYear),
      flyingStar: getBallFlyingStar(n),
      mainCount: 0,
      extraCount: 0,
      totalCount: 0,
      recent30Count: 0,
      recent10Count: 0,
      expectedMain,
      zScore: 0,
      currentGap: N, // 若從未出現則為 N
      maxGap: 0,
      avgGap: 0,
      lastSeenDate: null,
      lastSeenId: null,
      appearIndices: [],
      status: 'normal',
    };
  }

  // 共現矩陣 (1..49 x 1..49)
  const coMatrix = Array.from({ length: 50 }, () => new Uint16Array(50));

  const sums = [];
  const oddEvenDist = { '0:6': 0, '1:5': 0, '2:4': 0, '3:3': 0, '4:2': 0, '5:1': 0, '6:0': 0 };
  const bigSmallDist = { '0:6': 0, '1:5': 0, '2:4': 0, '3:3': 0, '4:2': 0, '5:1': 0, '6:0': 0 };
  const colorCounts = { red: 0, blue: 0, green: 0 };
  const tailCounts = Array(10).fill(0);
  const wuxingCounts = { 金: 0, 木: 0, 水: 0, 火: 0, 土: 0 };
  let consecutiveDraws = 0;

  // draws[0] 為最新一期
  draws.forEach((draw, idx) => {
    const nums = draw.numbers;
    let sum = 0;
    let odd = 0;
    let big = 0;
    let hasConsec = false;

    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      const b = balls[n];
      b.mainCount++;
      b.totalCount++;
      if (idx < 30) b.recent30Count++;
      if (idx < 10) b.recent10Count++;
      b.appearIndices.push(idx);
      if (b.lastSeenDate === null) {
        b.currentGap = idx;
        b.lastSeenDate = draw.date;
        b.lastSeenId = draw.id;
      }

      sum += n;
      if (n % 2 === 1) odd++;
      if (n >= 25) big++;
      colorCounts[b.color]++;
      tailCounts[n % 10]++;
      wuxingCounts[b.element]++;

      if (i > 0 && nums[i] === nums[i - 1] + 1) {
        hasConsec = true;
      }

      for (let j = i + 1; j < nums.length; j++) {
        const m = nums[j];
        coMatrix[n][m]++;
        coMatrix[m][n]++;
      }
    }

    // 特別號碼
    if (draw.extra >= 1 && draw.extra <= 49) {
      balls[draw.extra].extraCount++;
      balls[draw.extra].totalCount++;
    }

    sums.push(sum);
    oddEvenDist[`${odd}:${6 - odd}`]++;
    bigSmallDist[`${big}:${6 - big}`]++;
    if (hasConsec) consecutiveDraws++;
  });

  // 計算每球 Z-score、最大/平均遺漏及卡方值
  let chiSq = 0;
  for (let n = 1; n <= TOTAL_BALLS; n++) {
    const b = balls[n];
    b.zScore = stdMain > 0 ? (b.mainCount - expectedMain) / stdMain : 0;
    if (expectedMain > 0) {
      chiSq += Math.pow(b.mainCount - expectedMain, 2) / expectedMain;
    }

    // 計算遺漏間隔
    const idxs = b.appearIndices;
    if (idxs.length === 0) {
      b.maxGap = N;
      b.avgGap = N;
    } else {
      const gaps = [idxs[0]];
      for (let i = 1; i < idxs.length; i++) {
        gaps.push(idxs[i] - idxs[i - 1] - 1);
      }
      gaps.push(N - 1 - idxs[idxs.length - 1]);
      b.maxGap = Math.max(...gaps);
      b.avgGap = gaps.reduce((a, c) => a + c, 0) / gaps.length;
    }

    if (b.zScore >= 1.0) b.status = 'hot';
    else if (b.zScore <= -1.0 || b.currentGap >= 15) b.status = 'cold';
    else b.status = 'normal';
  }

  const pValue = chiSquarePValue(chiSq, TOTAL_BALLS - 1);

  // 和值統計與直方圖（每 20 一區間）
  const sumMean = N > 0 ? sums.reduce((a, b) => a + b, 0) / N : 150;
  const sumVariance =
    N > 1 ? sums.reduce((a, b) => a + Math.pow(b - sumMean, 2), 0) / (N - 1) : 0;
  const sumStd = Math.sqrt(sumVariance);
  const sumBuckets = [
    { label: '<90', min: 21, max: 89, count: 0 },
    { label: '90-109', min: 90, max: 109, count: 0 },
    { label: '110-129', min: 110, max: 129, count: 0 },
    { label: '130-149', min: 130, max: 149, count: 0 },
    { label: '150-169', min: 150, max: 169, count: 0 },
    { label: '170-189', min: 170, max: 189, count: 0 },
    { label: '190-209', min: 190, max: 209, count: 0 },
    { label: '210+', min: 210, max: 279, count: 0 },
  ];
  for (const s of sums) {
    const bucket = sumBuckets.find((bk) => s >= bk.min && s <= bk.max);
    if (bucket) bucket.count++;
  }

  // 共現對排行 (Pairwise Lift)
  const expectedPair = N * (6 / 49) * (5 / 48);
  const topPairs = [];
  for (let i = 1; i <= 49; i++) {
    for (let j = i + 1; j <= 49; j++) {
      const count = coMatrix[i][j];
      if (count >= 2) {
        topPairs.push({
          a: i,
          b: j,
          count,
          expected: expectedPair,
          lift: expectedPair > 0 ? count / expectedPair : 1,
        });
      }
    }
  }
  topPairs.sort((x, y) => y.count - x.count || y.lift - x.lift);

  const ballList = Object.values(balls);
  const hotBalls = [...ballList].sort((a, b) => b.mainCount - a.mainCount || a.currentGap - b.currentGap).slice(0, 8);
  const coldBalls = [...ballList].sort((a, b) => b.currentGap - a.currentGap || a.mainCount - b.mainCount).slice(0, 8);

  return {
    totalDraws: N,
    expectedMain,
    stdMain,
    chiSquare: chiSq,
    chiSquarePValue: pValue,
    isUniformConsistent: pValue >= 0.05,
    balls,
    ballList,
    hotBalls,
    coldBalls,
    coMatrix,
    topPairs: topPairs.slice(0, 12),
    sumStats: {
      mean: sumMean,
      theoreticalMean: 150,
      std: sumStd,
      theoreticalStd: 32.15,
      min: sums.length ? Math.min(...sums) : 0,
      max: sums.length ? Math.max(...sums) : 0,
      buckets: sumBuckets,
    },
    oddEvenDist,
    bigSmallDist,
    colorCounts,
    tailCounts,
    wuxingCounts,
    consecutiveRate: N > 0 ? consecutiveDraws / N : 0,
  };
}

// 香港六合彩精算期望值與七級獎項機率模型
export function computeActuarialModel({
  jackpot = 8000000,
  betUnitCost = 10,
  numTickets = 1,
  tier2Est = 1200000,
  tier3Est = 65000,
} = {}) {
  const totalComb = TOTAL_COMBINATIONS;
  const scale = betUnitCost / 10; // 半注 $5 時獎金減半

  const tierCombinations = {
    1: 1,                                              // C(6,6)
    2: comb(6, 5) * comb(1, 1),                        // 6
    3: comb(6, 5) * comb(42, 1),                       // 252
    4: comb(6, 4) * comb(1, 1) * comb(42, 1),          // 630
    5: comb(6, 4) * comb(42, 2),                       // 12,915
    6: comb(6, 3) * comb(1, 1) * comb(42, 2),          // 17,220
    7: comb(6, 3) * comb(42, 3),                       // 229,600
  };

  let totalEVPerUnit = 0;
  let totalWinComb = 0;
  let secondMoment = 0;
  let fixedTiersEV = 0;

  const tiers = HKJC_PRIZE_TIERS.map((t) => {
    const ways = tierCombinations[t.tier];
    const prob = ways / totalComb;
    let payout = 0;
    if (t.tier === 1) payout = jackpot * scale;
    else if (t.tier === 2) payout = tier2Est * scale;
    else if (t.tier === 3) payout = tier3Est * scale;
    else payout = t.fixedPayout * scale;

    const ev = prob * payout;
    totalEVPerUnit += ev;
    if (t.tier >= 2) fixedTiersEV += ev;
    totalWinComb += ways;
    secondMoment += prob * payout * payout;

    return {
      ...t,
      ways,
      prob,
      oneIn: Math.round(totalComb / ways),
      payout,
      ev,
    };
  });

  const anyPrizeProbSingle = totalWinComb / totalComb; // ~1.8638%
  const jackpotProbPortfolio = 1 - Math.pow(1 - 1 / totalComb, numTickets);
  const anyPrizeProbPortfolio = 1 - Math.pow(1 - anyPrizeProbSingle, numTickets);
  const rtpPercent = (totalEVPerUnit / betUnitCost) * 100;
  const variance = Math.max(0, secondMoment - totalEVPerUnit * totalEVPerUnit);
  const stdDev = Math.sqrt(variance);

  // 損益平衡頭獎彩池（假設獨中，不計獎金攤分）
  const breakEvenJackpot = Math.max(0, (betUnitCost - fixedTiersEV) * totalComb / scale);

  return {
    totalComb,
    jackpot,
    betUnitCost,
    numTickets,
    totalSpend: betUnitCost * numTickets,
    tiers,
    totalEVPerUnit,
    portfolioEV: totalEVPerUnit * numTickets,
    rtpPercent,
    houseEdgePercent: 100 - rtpPercent,
    anyPrizeProbSingle,
    anyPrizeProbPortfolio,
    jackpotProbPortfolio,
    stdDev,
    breakEvenJackpot,
  };
}
