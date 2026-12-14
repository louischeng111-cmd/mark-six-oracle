// 供 GitHub Actions 定時執行的單次同步腳本：向香港賽馬會拉取最新開獎並維護最新 1,000 期

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHKJCSyncService } from '../hkjc-sync.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'data');

const svc = createHKJCSyncService(dataDir);
const before = svc.getDraws().length;

const res = before < 950 ? await svc.backfillHistory(1000) : await svc.syncLatest();
if (!res.ok) {
  console.error('[HKJC 排程同步失敗]', res.error);
  process.exit(1);
}

console.log(
  `[HKJC 排程同步成功] 最新期數：${res.latestDraw?.id || '-'} (${res.latestDraw?.date || '-'})｜新增 ${res.addedCount || 0} 期｜總計 ${res.totalDraws} 期`
);
