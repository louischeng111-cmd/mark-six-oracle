import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHKJCSyncService } from './hkjc-sync.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const list = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        // 優先排 Wi-Fi / 乙太網私人網段 (192.168 / 10. / 172.16-31)
        const isPrivate =
          entry.address.startsWith('192.168.') ||
          entry.address.startsWith('10.') ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(entry.address);
        list.push({
          name,
          address: entry.address,
          url: `http://${entry.address}:${PORT}`,
          isPrivate,
        });
      }
    }
  }
  list.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate));
  return list;
}

const syncService = createHKJCSyncService(path.join(__dirname, 'data'));
syncService.startScheduler();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJSON(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(payload));
}

function readBodyJSON(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const urlPath = parsedUrl.pathname;

  // --- 本機自動同步 API ---
  if (urlPath === '/api/draws' && req.method === 'GET') {
    sendJSON(res, 200, {
      ok: true,
      draws: syncService.getDraws(),
      status: syncService.getStatus(),
    });
    return;
  }

  if (urlPath === '/api/sync/status' && req.method === 'GET') {
    sendJSON(res, 200, { ok: true, status: syncService.getStatus() });
    return;
  }

  if (urlPath === '/api/sync' && req.method === 'POST') {
    const mode = parsedUrl.searchParams.get('mode') || 'latest';
    const result =
      mode === 'backfill' || syncService.getDraws().length < 900
        ? await syncService.backfillHistory(1000)
        : await syncService.syncLatest();
    sendJSON(res, result.ok ? 200 : 502, {
      ...result,
      draws: syncService.getDraws(),
    });
    return;
  }

  if (urlPath === '/api/network-info' && req.method === 'GET') {
    const lan = getLanAddresses();
    sendJSON(res, 200, {
      ok: true,
      port: PORT,
      localhostUrl: `http://127.0.0.1:${PORT}`,
      lan,
      primaryMobileUrl: lan[0]?.url || `http://127.0.0.1:${PORT}`,
    });
    return;
  }

  if (urlPath === '/api/auto-sync' && req.method === 'POST') {
    const body = await readBodyJSON(req);
    const status = syncService.setAutoSyncEnabled(body.enabled);
    sendJSON(res, 200, { ok: true, status });
    return;
  }

  // --- 靜態檔案服務 ---
  const filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(__dirname) || resolved.startsWith(path.join(__dirname, 'data'))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

server.listen(PORT, HOST, () => {
  const lan = getLanAddresses();
  console.log(`天機算・六合玄數（含 HKJC 官方自動同步）已啟動：`);
  console.log(`  本機電腦：http://127.0.0.1:${PORT}`);
  if (lan.length > 0) {
    for (const item of lan) {
      console.log(`  手機連線 (${item.name})：${item.url}`);
    }
  }
});
