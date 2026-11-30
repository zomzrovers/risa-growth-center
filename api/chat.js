// Vercel serverless function: thin proxy to the Gemini API so the key never reaches the browser.
// The browser runs the tools (they need the live app data); this endpoint only relays model calls.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional, default gemini-3.8-flash).
const ALLOWED = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];
const hits = new Map(); // naive per-instance rate limit
module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY; const defModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  if (req.method === 'GET') return res.status(200).json({ configured: !!key, model: defModel });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!key) return res.status(503).json({ error: 'Server has no GEMINI_API_KEY configured' });
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0] || 'x'; const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000); arr.push(now); hits.set(ip, arr);
  if (arr.length > 40) return res.status(429).json({ error: 'Rate limit: max 40 model calls per minute' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'Bad JSON' }); } }
  const { contents, tools, systemInstruction, generationConfig } = body || {};
  if (!Array.isArray(contents) || contents.length > 120) return res.status(400).json({ error: 'contents missing or too long' });
  const first = ALLOWED.includes(body.model) ? body.model : defModel;
  const models = [first, defModel, 'gemini-3.6-flash', 'gemini-2.5-flash'].filter((m, i, a) => a.indexOf(m) === i);
  let lastErr = 'unknown error';
  for (const m of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents, tools, systemInstruction, generationConfig })
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { j.model_used = m; return res.status(200).json(j); }
      lastErr = (j.error && j.error.message) || ('HTTP ' + r.status);
      if (r.status !== 404 && r.status !== 400 && r.status !== 429 && r.status !== 503) break;
    } catch (e) { lastErr = e.message; }
  }
  return res.status(502).json({ error: lastErr });
};
