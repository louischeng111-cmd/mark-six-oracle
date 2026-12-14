export default function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const liveUrl = host ? `${proto}://${host}` : '';
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    port: 443,
    localhostUrl: liveUrl,
    lan: liveUrl ? [{ name: '雲端公開網址 (5G / Wi-Fi 通用)', address: host, url: liveUrl, isPrivate: false }] : [],
    primaryMobileUrl: liveUrl,
  });
}
