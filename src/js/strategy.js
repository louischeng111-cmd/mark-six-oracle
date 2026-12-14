// 精算投注組合策略師、旋轉覆蓋矩陣與「第五項全維極簡自訂投注引擎」

import { getBallColor, getBallElement } from './constants.js';
import { comb } from './stats.js';

// 單注組合健康體檢器
export function auditTicket(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const odd = sorted.filter((n) => n % 2 === 1).length;
  const big = sorted.filter((n) => n >= 25).length;
  const colors = { red: 0, blue: 0, green: 0 };
  const elements = new Set();
  let consecPairs = 0;

  for (let i = 0; i < sorted.length; i++) {
    colors[getBallColor(sorted[i])]++;
    elements.add(getBallElement(sorted[i]));
    if (i > 0 && sorted[i] === sorted[i - 1] + 1) consecPairs++;
  }

  const colorDiversity = [colors.red, colors.blue, colors.green].filter((c) => c > 0).length;
  const sumOk = sum >= 110 && sum <= 190;
  const oddOk = odd >= 2 && odd <= 4;
  const bigOk = big >= 2 && big <= 4;
  const colorOk = colorDiversity >= 2;
  const consecOk = consecPairs <= 1;

  let healthScore = 100;
  if (!sumOk) healthScore -= 22;
  if (!oddOk) healthScore -= 18;
  if (!bigOk) healthScore -= 18;
  if (!colorOk) healthScore -= 16;
  if (!consecOk) healthScore -= 14;
  if (elements.size >= 4) healthScore = Math.min(100, healthScore + 4);

  return {
    numbers: sorted,
    sum,
    oddEven: `${odd}:${6 - odd}`,
    bigSmall: `${big}:${6 - big}`,
    colors,
    colorDiversity,
    elementsCount: elements.size,
    consecPairs,
    sumOk,
    oddOk,
    bigOk,
    colorOk,
    consecOk,
    healthScore: Math.max(20, healthScore),
  };
}

// 1. 單式精選分散組合（支援 1 注至 10 注，1 注時嚴選最高分且結構均衡組合）
export function generateSmartSingles(predictions, { count = 5, unitCost = 10 } = {}) {
  const safeCount = Math.max(1, Math.min(12, count));
  const pool = predictions.ranked.slice(0, Math.max(14, safeCount + 10));
  const tickets = [];

  // 若只出 1 注或第一注，從前 12 名內枚舉最佳結構均衡之 6 號終極心水
  const top12 = predictions.ranked.slice(0, 12);
  let bestFirst = null;
  let bestFirstScore = -1;
  const idxBuf = [];
  const searchBest6 = (start) => {
    if (idxBuf.length === 6) {
      const nums = idxBuf.map((i) => top12[i].number);
      const audit = auditTicket(nums);
      const avgComp = nums.reduce((acc, n) => acc + predictions.byNumber[n].composite, 0) / 6;
      const totalMetric = avgComp * 0.72 + audit.healthScore * 0.28;
      if (totalMetric > bestFirstScore) {
        bestFirstScore = totalMetric;
        bestFirst = {
          key: nums.sort((a, b) => a - b).join('-'),
          numbers: nums,
          audit,
          avgComposite: Math.round(avgComp * 10) / 10,
        };
      }
      return;
    }
    for (let i = start; i <= top12.length - (6 - idxBuf.length); i++) {
      idxBuf.push(i);
      searchBest6(i + 1);
      idxBuf.pop();
    }
  };
  searchBest6(0);

  const usedCount = new Map();
  if (bestFirst) {
    tickets.push(bestFirst);
    for (const n of bestFirst.numbers) usedCount.set(n, 1);
  }

  let attempts = 0;
  while (tickets.length < safeCount && attempts < 2500) {
    attempts++;
    const rankedCopy = pool.map((p, idx) => ({
      ...p,
      sortKey: p.composite - (usedCount.get(p.number) || 0) * 14 + Math.sin(attempts * 13.7 + idx * 7.3) * 11,
    }));
    rankedCopy.sort((a, b) => b.sortKey - a.sortKey);
    const candidate = rankedCopy.slice(0, 6).map((x) => x.number).sort((a, b) => a - b);

    const key = candidate.join('-');
    if (tickets.some((t) => t.key === key)) continue;

    const maxAllowedOverlap = tickets.length < 6 ? 2 : 3;
    const tooSimilar = tickets.some((t) => t.numbers.filter((n) => candidate.includes(n)).length > maxAllowedOverlap);
    if (tooSimilar && attempts < 1800) continue;

    const audit = auditTicket(candidate);
    if (audit.healthScore < 82 && attempts < 1600) continue;

    const avgComposite =
      Math.round((candidate.reduce((acc, n) => acc + predictions.byNumber[n].composite, 0) / 6) * 10) / 10;

    tickets.push({ key, numbers: candidate, audit, avgComposite });
    for (const n of candidate) usedCount.set(n, (usedCount.get(n) || 0) + 1);
  }

  return {
    mode: 'singles',
    title: safeCount === 1 ? '全維極簡 1 注終極單式' : `單式精選 ${tickets.length} 注策略`,
    tickets,
    totalUnits: tickets.length,
    unitCost,
    totalCost: tickets.length * unitCost,
    summary: `從六維總分中精選 ${tickets.length} 組結構均衡（和值 110–190、單雙大小協調）之單式組合，共 ${tickets.length} 注，總投入 HK$${(tickets.length * unitCost).toLocaleString()}。`,
  };
}

// 2. 複式全包策略（開放自由選擇 7 至 15 個號碼）
export function generateMultipleStrategy(predictions, { poolSize = 8, unitCost = 10, customPool = null } = {}) {
  const m = Math.max(7, Math.min(15, poolSize));
  const selected =
    Array.isArray(customPool) && customPool.length >= 7
      ? [...customPool].sort((a, b) => a - b)
      : predictions.ranked.slice(0, m).map((p) => p.number).sort((a, b) => a - b);

  const actualM = selected.length;
  const totalUnits = comb(actualM, 6);
  const totalCost = totalUnits * unitCost;

  const hitMatrix = [3, 4, 5, 6].map((hits) => {
    const t1 = hits === 6 ? 1 : 0;
    const t3 = hits >= 5 ? comb(hits, 5) * comb(actualM - hits, 1) : 0;
    const t5 = hits >= 4 ? comb(hits, 4) * comb(actualM - hits, 2) : 0;
    const t7 = hits >= 3 ? comb(hits, 3) * comb(actualM - hits, 3) : 0;
    return {
      hits,
      tier1: t1,
      tier3: t3,
      tier5: t5,
      tier7: t7,
      minFixedCash: (t5 * 640 + t7 * 40) * (unitCost / 10),
    };
  });

  return {
    mode: 'multiple',
    title: `${actualM} 字複式全包策略`,
    pool: selected,
    totalUnits,
    unitCost,
    totalCost,
    hitMatrix,
    summary: `精選全維前 ${actualM} 個焦點號組成完整複式，共 C(${actualM},6) = ${totalUnits.toLocaleString()} 注，${unitCost === 5 ? '半注' : '全注'}總成本 HK$${totalCost.toLocaleString()}。`,
  };
}

// 3. 靈活膽拖策略（完整支援 1 膽至 5 膽，自由拖 2 至 44 腳，例如「5 膽拖 10 腳」）
export function generateBankerStrategy(
  predictions,
  { bankerCount = 2, legCount = 7, unitCost = 10, customBankers = null, customLegs = null } = {}
) {
  const bCount = Math.max(1, Math.min(5, bankerCount));
  const minLegs = 7 - bCount; // 確保 膽 + 腳 >= 7（5膽最少拖2腳，4膽最少拖3腳...）
  const maxLegs = 49 - bCount;
  const lCount = Math.max(minLegs, Math.min(maxLegs, legCount));

  // 自動挑選全維共振度最高作膽，剩餘綜合總分最高作拖腳（或套用用戶自訂微調）
  let bankers;
  if (Array.isArray(customBankers) && customBankers.length === bCount) {
    bankers = [...customBankers].sort((a, b) => a - b);
  } else {
    // 結合共振分與綜合總分挑膽，確保 1-5 膽都是全系統最頂尖號碼
    const bankerPool = [...predictions.ranked].sort(
      (a, b) => (b.synergyScore * 0.55 + b.composite * 0.45) - (a.synergyScore * 0.55 + a.composite * 0.45)
    );
    bankers = bankerPool.slice(0, bCount).map((p) => p.number).sort((a, b) => a - b);
  }

  let legs;
  if (Array.isArray(customLegs) && customLegs.length >= minLegs) {
    legs = customLegs.filter((n) => !bankers.includes(n)).sort((a, b) => a - b);
  } else {
    legs = predictions.ranked
      .filter((p) => !bankers.includes(p.number))
      .slice(0, lCount)
      .map((p) => p.number)
      .sort((a, b) => a - b);
  }

  const needFromLegs = 6 - bankers.length;
  const totalUnits = comb(legs.length, needFromLegs);
  const totalCost = totalUnits * unitCost;
  const equivMultipleUnits = comb(bankers.length + legs.length, 6);
  const savingsPct = equivMultipleUnits > 0 ? Math.round((1 - totalUnits / equivMultipleUnits) * 1000) / 10 : 0;

  // 若全部主膽命中，推算拖腳命中不同字數時的獎級回報
  const scenarios = [];
  const minLegHitsForPrize = Math.max(0, 3 - bankers.length);
  const maxLegHits = Math.min(needFromLegs, legs.length);
  for (let legHits = minLegHitsForPrize; legHits <= maxLegHits; legHits++) {
    const totalHits = bankers.length + legHits;
    if (totalHits < 3) continue;
    const t1 = totalHits === 6 ? 1 : 0;
    const t3 =
      totalHits >= 5 && 5 - bankers.length >= 0
        ? comb(legHits, 5 - bankers.length) * comb(legs.length - legHits, needFromLegs - (5 - bankers.length))
        : 0;
    const t5 =
      totalHits >= 4 && 4 - bankers.length >= 0
        ? comb(legHits, 4 - bankers.length) * comb(legs.length - legHits, needFromLegs - (4 - bankers.length))
        : 0;
    const t7 =
      totalHits >= 3 && 3 - bankers.length >= 0
        ? comb(legHits, 3 - bankers.length) * comb(legs.length - legHits, needFromLegs - (3 - bankers.length))
        : 0;
    scenarios.push({
      label: legHits === 0 ? `主膽全中（拖腳 0 字）` : `主膽全中 ＋ 拖腳中 ${legHits} 字`,
      tier1: t1,
      tier3: t3,
      tier5: t5,
      tier7: t7,
      minFixedCash: (t5 * 640 + t7 * 40) * (unitCost / 10),
    });
  }

  // 當總注數 <= 20 時，額外展開具體每注清單方便用戶直接抄寫核對
  const expandedTickets = [];
  if (totalUnits <= 20) {
    const cur = [];
    const dfs = (start) => {
      if (cur.length === needFromLegs) {
        expandedTickets.push([...bankers, ...cur].sort((a, b) => a - b));
        return;
      }
      for (let i = start; i <= legs.length - (needFromLegs - cur.length); i++) {
        cur.push(legs[i]);
        dfs(i + 1);
        cur.pop();
      }
    };
    dfs(0);
  }

  return {
    mode: 'banker',
    title: `${bankers.length} 膽拖 ${legs.length} 腳策略`,
    bankers,
    legs,
    totalUnits,
    unitCost,
    totalCost,
    savingsPct,
    equivMultipleUnits,
    scenarios,
    expandedTickets,
    summary: `以全維共識最強之 ${bankers.length} 個核心號作「膽」，配 ${legs.length} 個高分「拖腳」，精確計算共 C(${legs.length},${needFromLegs}) = ${totalUnits.toLocaleString()} 注，總金額 HK$${totalCost.toLocaleString()}（比同等 ${bankers.length + legs.length} 字複式節省 ${savingsPct}% 資金）。`,
  };
}

// 4. 數學旋轉覆蓋矩陣（Greedy Set Cover）
export function generateCoveringWheel(predictions, { poolSize = 10, unitCost = 10, maxTickets = 16 } = {}) {
  const m = Math.max(8, Math.min(12, poolSize));
  const pool = predictions.ranked.slice(0, m).map((p) => p.number).sort((a, b) => a - b);

  const triples = [];
  const tripleIndex = new Map();
  for (let i = 0; i < m; i++) {
    for (let j = i + 1; j < m; j++) {
      for (let k = j + 1; k < m; k++) {
        tripleIndex.set(`${i},${j},${k}`, triples.length);
        triples.push([i, j, k]);
      }
    }
  }

  const all6 = [];
  const gen6 = (start, curr) => {
    if (curr.length === 6) {
      all6.push([...curr]);
      return;
    }
    for (let i = start; i <= m - (6 - curr.length); i++) {
      curr.push(i);
      gen6(i + 1, curr);
      curr.pop();
    }
  };
  gen6(0, []);

  const covered = new Uint8Array(triples.length);
  let coveredCount = 0;
  const chosenTickets = [];

  const getCoveredTriplesOfTicket = (idxs) => {
    const res = [];
    for (let a = 0; a < 6; a++) {
      for (let b = a + 1; b < 6; b++) {
        for (let c = b + 1; c < 6; c++) {
          res.push(tripleIndex.get(`${idxs[a]},${idxs[b]},${idxs[c]}`));
        }
      }
    }
    return res;
  };

  while (coveredCount < triples.length && chosenTickets.length < maxTickets) {
    let bestGain = -1;
    let bestScore = -1;
    let bestIdxs = null;
    let bestTriples = null;

    for (let t = 0; t < all6.length; t++) {
      const idxs = all6[t];
      const tTriples = getCoveredTriplesOfTicket(idxs);
      let gain = 0;
      for (let q = 0; q < tTriples.length; q++) {
        if (!covered[tTriples[q]]) gain++;
      }
      if (gain === 0) continue;

      if (gain > bestGain) {
        bestGain = gain;
        bestScore = auditTicket(idxs.map((i) => pool[i])).healthScore;
        bestIdxs = idxs;
        bestTriples = tTriples;
      } else if (gain === bestGain) {
        const h = auditTicket(idxs.map((i) => pool[i])).healthScore;
        if (h > bestScore) {
          bestScore = h;
          bestIdxs = idxs;
          bestTriples = tTriples;
        }
      }
    }

    if (!bestIdxs) break;
    for (const ti of bestTriples) {
      if (!covered[ti]) {
        covered[ti] = 1;
        coveredCount++;
      }
    }
    const nums = bestIdxs.map((i) => pool[i]);
    const avgComposite =
      Math.round((nums.reduce((acc, n) => acc + predictions.byNumber[n].composite, 0) / 6) * 10) / 10;
    chosenTickets.push({
      numbers: nums,
      audit: auditTicket(nums),
      avgComposite,
      newTriplesCovered: bestGain,
    });
  }

  const fullUnits = comb(m, 6);
  const coveragePct = Math.round((coveredCount / triples.length) * 1000) / 10;
  const savingsPct = Math.round((1 - chosenTickets.length / fullUnits) * 1000) / 10;

  return {
    mode: 'wheel',
    title: `${m} 字數學旋轉覆蓋矩陣（中3覆蓋保證）`,
    pool,
    tickets: chosenTickets,
    totalUnits: chosenTickets.length,
    fullMultipleUnits: fullUnits,
    unitCost,
    totalCost: chosenTickets.length * unitCost,
    triplesTotal: triples.length,
    triplesCovered: coveredCount,
    coveragePct,
    savingsPct,
    summary: `透過 Greedy Set-Cover 演算法將 ${m} 字全複式（原需 ${fullUnits} 注）壓縮至 ${chosenTickets.length} 注（節省 ${savingsPct}% 成本），覆蓋所有 C(${m},3)=${triples.length} 組三連子集嘅 ${coveragePct}%！`,
  };
}
