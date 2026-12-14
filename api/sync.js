import { getSyncedDraws } from './_hkjc.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const payload = await getSyncedDraws({ force: true });
  res.status(200).json(payload);
}
