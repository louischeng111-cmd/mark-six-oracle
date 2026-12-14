import { getSyncedDraws } from './_hkjc.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
  const payload = await getSyncedDraws({ force: false });
  res.status(200).json({
    ok: true,
    draws: payload.draws,
    status: payload.status,
  });
}
