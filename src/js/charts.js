// 純 SVG 視覺化圖表與玄學星盤繪製模組（零外部依賴、高精確度響應式繪圖）

import { WUXING_COLORS, COLOR_LABELS } from './constants.js';

const BALL_HEX = {
  red: '#E03E3E',
  blue: '#2B7DE9',
  green: '#22A06B',
};

// 1. 49 號出現頻率柱狀圖（含期望值線與 ±1σ 區間帶）
export function renderFrequencyChartSVG(stats) {
  const width = 920;
  const height = 252;
  const padL = 38;
  const padR = 16;
  const padT = 30;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxCount = Math.max(
    ...stats.ballList.map((b) => b.mainCount),
    Math.ceil(stats.expectedMain + 2 * stats.stdMain),
    5
  );
  const yScale = (val) => padT + chartH - (val / maxCount) * chartH;
  const barStep = chartW / 49;
  const barW = Math.max(8, barStep * 0.68);

  const yExp = yScale(stats.expectedMain);
  const yPlus1 = yScale(Math.min(maxCount, stats.expectedMain + stats.stdMain));
  const yMinus1 = yScale(Math.max(0, stats.expectedMain - stats.stdMain));

  let bars = '';
  for (let i = 0; i < 49; i++) {
    const b = stats.ballList[i];
    const x = padL + i * barStep + (barStep - barW) / 2;
    const y = yScale(b.mainCount);
    const h = Math.max(1, padT + chartH - y);
    const fill = BALL_HEX[b.color];
    const showNum = b.number === 1 || b.number % 5 === 0 || b.number === 49;
    bars += `
      <g class="freq-bar-group" data-ball="${b.number}" style="cursor:pointer">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${fill}" opacity="${b.status === 'hot' ? '0.98' : b.status === 'cold' ? '0.52' : '0.8'}">
          <title>${b.number}號 (${COLOR_LABELS[b.color]}・${b.zodiac}・${b.element})：正選 ${b.mainCount} 次 / 特別號 ${b.extraCount} 次 / 遺漏 ${b.currentGap} 期 (Z=${b.zScore.toFixed(2)})</title>
        </rect>
        ${showNum ? `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#8B98B0" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif">${b.number}</text>` : ''}
      </g>
    `;
  }

  // Y 軸刻度
  const yTicks = [0, Math.round(maxCount / 2), maxCount];
  const yGrid = yTicks
    .map(
      (t) => `
      <line x1="${padL}" y1="${yScale(t).toFixed(1)}" x2="${width - padR}" y2="${yScale(t).toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
      <text x="${padL - 8}" y="${(yScale(t) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="600" fill="#8B98B0" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif">${t}</text>
    `
    )
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="svg-chart svg-chart-wide" role="img" aria-label="1至49號歷史攪出頻率分佈圖">
      ${yGrid}
      <rect x="${padL}" y="${yPlus1.toFixed(1)}" width="${chartW}" height="${Math.max(0, yMinus1 - yPlus1).toFixed(1)}" fill="rgba(244,63,94,0.09)"/>
      <line x1="${padL}" y1="${yExp.toFixed(1)}" x2="${width - padR}" y2="${yExp.toFixed(1)}" stroke="#FB7185" stroke-width="1.5" stroke-dasharray="5 4"/>
      <line x1="${width - padR - 178}" y1="12" x2="${width - padR - 156}" y2="12" stroke="#FB7185" stroke-width="1.8" stroke-dasharray="4 3"/>
      <text x="${width - padR}" y="15" text-anchor="end" font-size="11" fill="#FDA4AF">理論期望 μ=${stats.expectedMain.toFixed(1)} (±1σ 帶)</text>
      ${bars}
    </svg>
  `;
}

// 2. 和值分佈直方圖（對比理論常態鐘形中心 150）
export function renderSumDistributionSVG(sumStats) {
  const width = 460;
  const height = 208;
  const padL = 32;
  const padR = 14;
  const padT = 38;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const buckets = sumStats.buckets;
  const maxC = Math.max(...buckets.map((b) => b.count), 1);
  const step = chartW / buckets.length;
  const barW = step * 0.62;

  const bars = buckets
    .map((b, i) => {
      const x = padL + i * step + (step - barW) / 2;
      const h = (b.count / maxC) * chartH;
      const y = padT + chartH - h;
      const isGoldenZone = b.min >= 110 && b.max <= 189;
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="4" fill="${isGoldenZone ? '#F43F5E' : '#3B4D6B'}" opacity="${isGoldenZone ? '0.92' : '0.75'}"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#E2E8F0" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif">${b.count}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${height - 12}" text-anchor="middle" font-size="9.5" fill="#94A3B8">${b.label}</text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="svg-chart" role="img" aria-label="六合彩和值分佈直方圖">
      <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      ${bars}
      <text x="${width - padR}" y="14" text-anchor="end" font-size="10" fill="#FDA4AF">紅色為黃金和值帶 (110–189) · 實際均值 ${sumStats.mean.toFixed(1)}</text>
    </svg>
  `;
}

// 3. 五行旺衰雷達圖（金木水火土五邊形）
export function renderWuXingRadarSVG(wuXingPower, title = '五行能量場') {
  const size = 240;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const maxR = 76;
  const order = ['火', '土', '金', '水', '木']; // 順時針相生排列！
  const maxVal = Math.max(...Object.values(wuXingPower), 40);

  const pt = (idx, ratio) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio];
  };

  // 同心五邊形背景網格
  const rings = [0.33, 0.66, 1.0]
    .map((r) => {
      const pts = order.map((_, i) => pt(i, r).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="rgba(244,63,94,0.2)" stroke-width="1"/>`;
    })
    .join('');

  // 軸線與標籤
  const axes = order
    .map((el, i) => {
      const [x, y] = pt(i, 1);
      const [lx, ly] = pt(i, 1.24);
      const val = wuXingPower[el] || 0;
      return `
        <line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="${WUXING_COLORS[el]}">${el} <tspan font-size="10" fill="#94A3B8">${val}</tspan></text>
      `;
    })
    .join('');

  // 數據多邊形
  const dataPts = order
    .map((el, i) => {
      const ratio = Math.max(0.18, (wuXingPower[el] || 0) / maxVal);
      return pt(i, ratio).map((v) => v.toFixed(1)).join(',');
    })
    .join(' ');

  const dots = order
    .map((el, i) => {
      const ratio = Math.max(0.18, (wuXingPower[el] || 0) / maxVal);
      const [dx, dy] = pt(i, ratio);
      return `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="4" fill="${WUXING_COLORS[el]}" stroke="#0B101B" stroke-width="1.5"/>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${size} ${size}" class="svg-radar" role="img" aria-label="${title}">
      ${rings}
      ${axes}
      <polygon points="${dataPts}" fill="rgba(244,63,94,0.24)" stroke="#FB7185" stroke-width="2"/>
      ${dots}
    </svg>
  `;
}

// 4. 紫微斗數標準十二宮方盤 HTML 渲染器（傳統 4×4 佈局，中央 2×2 顯示命主總覽）
export function renderZiWeiBoardHTML(destiny) {
  // 標準紫微十二宮 4x4 格子地支索引排列（左上巳、頂行午未申、右行酉戌、底行亥子丑寅、左行卯辰）
  const layout = [
    [5, 6, 7, 8],      // 巳、午、未、申
    [4, -1, -1, 9],    // 辰、[中宮]、酉
    [3, -1, -1, 10],   // 卯、[中宮]、戌
    [2, 1, 0, 11],     // 寅、丑、子、亥
  ];

  const palaceCell = (bIdx) => {
    const p = destiny.palacesByBranch[bIdx];
    const starsHtml =
      p.stars.length > 0
        ? p.stars
            .map(
              (s) => `
          <div class="zw-star-item">
            <span class="zw-star-name">${s.name}</span>
            ${s.badges
              .map(
                (bd) =>
                  `<span class="zw-sihua ${bd.includes('祿') ? 'lu' : bd.includes('忌') ? 'ji' : 'quan'}">${bd}</span>`
              )
              .join('')}
          </div>`
            )
            .join('')
        : '<div class="zw-empty-star">空宮（借對宮）</div>';

    return `
      <div class="zw-cell ${p.isKeyWealthPalace ? 'zw-key' : ''} ${p.palaceName === '財帛' ? 'zw-wealth-highlight' : ''}">
        <div class="zw-cell-stars">${starsHtml}</div>
        <div class="zw-cell-footer">
          <span class="zw-palace-name">${p.palaceName}</span>
          <span class="zw-gz">${p.stemName}${p.branchName}</span>
        </div>
      </div>
    `;
  };

  let html = '<div class="ziwei-grid">';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const bIdx = layout[r][c];
      if (bIdx === -1) {
        if (r === 1 && c === 1) {
          html += `
            <div class="zw-center">
              <div class="zw-center-title">紫微斗數命盤</div>
              <div class="zw-center-bureau">${destiny.bureau.name} · 日主${destiny.dayMaster}（${destiny.isStrong ? '身強' : '身弱'}）</div>
              ${destiny.exactLunar ? `<div class="zw-center-lunar">${destiny.exactLunar.text}（精準天文農曆）</div>` : ''}
              <div class="zw-center-pillars">
                <span>年 ${destiny.pillars.year.text}</span>
                <span>月 ${destiny.pillars.month.text}</span>
                <span>日 ${destiny.pillars.day.text}</span>
                <span>時 ${destiny.pillars.hour.text}</span>
              </div>
              <div class="zw-center-luck">
                當期偏財運指數 <strong>${destiny.wealthLuckIndex}</strong> / 100
              </div>
              <div class="zw-center-tags">
                喜用：<b>${destiny.favorablePrimary}、${destiny.favorableSecondary}</b> · 尾數 <b>${destiny.luckyTails.join(' / ')}</b>
              </div>
            </div>
          `;
        }
        continue;
      }
      html += palaceCell(bIdx);
    }
  }
  html += '</div>';
  return html;
}

// 5. 投資基金資金淨值 / 累計賺蝕走勢折線圖 (Pure SVG Equity Curve)
export function renderEquityCurveSVG(points, { baseline = null, labelPrefix = 'HK$' } = {}) {
  const width = 880;
  const height = 220;
  const padL = 68;
  const padR = 20;
  const padT = 28;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  if (!points || points.length < 2) {
    return `
      <div style="padding:36px 16px;text-align:center;color:var(--text-muted);font-size:0.88rem">
        暫未有已結算期數走勢——將投資組合存入基金並結算至少一期後，即可即時繪製資金淨值曲線。
      </div>
    `;
  }

  // 若點數過多（例如 1,000 期回測），做均勻降採樣保留端點與波峰波谷
  let sampled = points;
  if (points.length > 120) {
    const step = (points.length - 1) / 119;
    sampled = [];
    for (let i = 0; i < 119; i++) sampled.push(points[Math.round(i * step)]);
    sampled.push(points[points.length - 1]);
  }

  const baseVal = baseline !== null ? baseline : sampled[0].balance;
  const values = sampled.map((p) => p.balance).concat([baseVal]);
  let minV = Math.min(...values);
  let maxV = Math.max(...values);
  if (maxV === minV) {
    maxV += 100;
    minV -= 100;
  } else {
    const margin = (maxV - minV) * 0.12;
    maxV += margin;
    minV -= margin;
  }

  const xScale = (idx) => padL + (idx / (sampled.length - 1)) * chartW;
  const yScale = (v) => padT + chartH - ((v - minV) / (maxV - minV)) * chartH;

  const lastVal = sampled[sampled.length - 1].balance;
  const isPositive = lastVal >= baseVal;
  const strokeColor = isPositive ? '#22C55E' : '#F87171';
  const fillGradId = isPositive ? 'eqGradPos' : 'eqGradNeg';

  const lineCoords = sampled.map((p, i) => `${xScale(i).toFixed(1)},${yScale(p.balance).toFixed(1)}`);
  const areaPath = `M ${xScale(0).toFixed(1)},${(padT + chartH).toFixed(1)} L ${lineCoords.join(' L ')} L ${xScale(sampled.length - 1).toFixed(1)},${(padT + chartH).toFixed(1)} Z`;

  const yBase = yScale(baseVal);
  const yTicks = [minV, (minV + maxV) / 2, maxV];
  const fmtMoney = (v) => {
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `${v < 0 ? '-' : ''}${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${v < 0 ? '-' : ''}${(abs / 1000).toFixed(1)}k`;
    return `${Math.round(v).toLocaleString()}`;
  };

  const gridLines = yTicks
    .map(
      (t) => `
      <line x1="${padL}" y1="${yScale(t).toFixed(1)}" x2="${width - padR}" y2="${yScale(t).toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
      <text x="${padL - 8}" y="${(yScale(t) + 4).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="600" fill="#8B98B0" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif">${fmtMoney(t)}</text>
    `
    )
    .join('');

  // X 軸標籤（最多 6 個）
  const xLabelCount = Math.min(6, sampled.length);
  let xLabels = '';
  for (let i = 0; i < xLabelCount; i++) {
    const idx = Math.round((i / Math.max(1, xLabelCount - 1)) * (sampled.length - 1));
    xLabels += `<text x="${xScale(idx).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#8B98B0" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif">${sampled[idx].label}</text>`;
  }

  // 當點數 <= 30 時畫出節點圓點
  const dots =
    sampled.length <= 30
      ? sampled
          .map(
            (p, i) => `
        <circle cx="${xScale(i).toFixed(1)}" cy="${yScale(p.balance).toFixed(1)}" r="3.5" fill="${p.netDelta > 0 ? '#22C55E' : p.netDelta < 0 ? '#F87171' : '#FB7185'}" stroke="#0B101B" stroke-width="1.5">
          <title>${p.label}：淨值 ${labelPrefix}${p.balance.toLocaleString()}（單期 ${p.netDelta >= 0 ? '+' : ''}${p.netDelta.toLocaleString()}）</title>
        </circle>`
          )
          .join('')
      : '';

  return `
    <svg viewBox="0 0 ${width} ${height}" class="svg-chart" role="img" aria-label="投資基金資金淨值走勢圖">
      <defs>
        <linearGradient id="eqGradPos" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#22C55E" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#22C55E" stop-opacity="0.01"/>
        </linearGradient>
        <linearGradient id="eqGradNeg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F87171" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="#F87171" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${gridLines}
      <line x1="${padL}" y1="${yBase.toFixed(1)}" x2="${width - padR}" y2="${yBase.toFixed(1)}" stroke="#FB7185" stroke-width="1.2" stroke-dasharray="5 4"/>
      <text x="${width - padR}" y="15" text-anchor="end" font-size="11" fill="#FDA4AF">本金基準線：${labelPrefix}${Math.round(baseVal).toLocaleString()} · 最新淨值：${labelPrefix}${Math.round(lastVal).toLocaleString()}</text>
      <path d="${areaPath}" fill="url(#${fillGradId})"/>
      <polyline fill="none" stroke="${strokeColor}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${lineCoords.join(' ')}"/>
      ${dots}
      ${xLabels}
    </svg>
  `;
}
