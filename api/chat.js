// Vercel serverless function: thin proxy to the Gemini API so the key never reaches the browser.
// The browser runs the tools (they need the live app data); this endpoint only relays model calls.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional: tried first).
// GET /api/chat           -> { configured, model }
// GET /api/chat?ping=1    -> probes every candidate model in parallel with timings (no secrets returned)
const CANDIDATES = ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.7-flash', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-lite-latest'];
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const hits = new Map(); // naive per-instance rate limit
const bad = new Map();  // model -> time it last timed out / failed (skipped for 10 min on this instance)
let lastGood = null;    // model that last answered on this instance

async function timedFetch(url, opts, ms) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); const t0 = Date.now();
  try { const r = await fetch(url, Object.assign({}, opts, { signal: ctl.signal })); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, json: j, ms: Date.now() - t0 }; }
  catch (e) { return { ok: false, status: 0, json: { error: { message: e.name === 'AbortError' ? 'timed out after ' + ms + ' ms' : e.message } }, ms: Date.now() - t0 }; }
  finally { clearTimeout(t); }
}
const call = (key, m, payload, ms) => timedFetch(`${BASE}/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload) }, ms);
function order() {
  const env = process.env.GEMINI_MODEL;
  const list = [lastGood, env, ...CANDIDATES].filter((m, i, a) => m && a.indexOf(m) === i);
  const now = Date.now();
  const fresh = list.filter(m => !(bad.has(m) && now - bad.get(m) < 600000));
  return fresh.length ? fresh : list;
}

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY; const started = Date.now();
  if (req.method === 'GET') {
    if (!(req.query && req.query.ping)) return res.status(200).json({ configured: !!key, model: order()[0] });
    if (!key) return res.status(200).json({ configured: false });
    const models = [process.env.GEMINI_MODEL, ...CANDIDATES].filter((m, i, a) => m && a.indexOf(m) === i);
    const results = await Promise.all(models.map(async m => {
      const r = await call(key, m, { contents: [{ role: 'user', parts: [{ text: 'Reply with: ok' }] }] }, 15000);
      if (r.ok) { if (!lastGood) lastGood = m; } else bad.set(m, Date.now());
      return { model: m, status: r.status, ms: r.ms, error: r.ok ? null : (r.json.error && r.json.error.message || '').slice(0, 160) };
    }));
    results.sort((a, b) => (a.status === 200 ? 0 : 1) - (b.status === 200 ? 0 : 1) || a.ms - b.ms);
    return res.status(200).json({ configured: true, region: process.env.VERCEL_REGION || null, env_model: process.env.GEMINI_MODEL || null, fastest_working: (results.find(r => r.status === 200) || {}).model || null, results });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!key) return res.status(503).json({ error: 'Server has no GEMINI_API_KEY configured' });
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0] || 'x'; const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000); arr.push(now); hits.set(ip, arr);
  if (arr.length > 40) return res.status(429).json({ error: 'Rate limit: max 40 model calls per minute' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'Bad JSON' }); } }
  const { contents, tools, systemInstruction, generationConfig } = body || {};
  if (!Array.isArray(contents) || contents.length > 120) return res.status(400).json({ error: 'contents missing or too long' });
  const errors = [];
  for (const m of order()) {
    const left = 55000 - (Date.now() - started); if (left < 5000) break;
    const r = await call(key, m, { contents, tools, systemInstruction, generationConfig }, Math.min(m === lastGood ? 30000 : 18000, left - 2000));
    if (r.ok) { lastGood = m; r.json.model_used = m; return res.status(200).json(r.json); }
    if (r.status === 0 || r.status === 404 || r.status === 429 || r.status >= 500) bad.set(m, Date.now());
    errors.push(m + ': ' + ((r.json.error && r.json.error.message) || ('HTTP ' + r.status)));
    if (r.status === 400 && !/model|not found|not supported/i.test(errors[errors.length - 1])) break; // a real request error: retrying other models won't help
  }
  return res.status(502).json({ error: 'Gemini call failed. ' + errors.join(' | ') });
};
