// Vercel serverless function: thin proxy to the Gemini API so the key never reaches the browser.
// The browser runs the tools (they need the live app data); this endpoint only relays model calls.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional, default gemini-2.5-flash).
// GET /api/chat           -> { configured, model }
// GET /api/chat?ping=1    -> checks the key and model reachability with timings (no secrets returned)
const ALLOWED = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const hits = new Map(); // naive per-instance rate limit

async function timedFetch(url, opts, ms) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); const t0 = Date.now();
  try { const r = await fetch(url, Object.assign({}, opts, { signal: ctl.signal })); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, json: j, ms: Date.now() - t0 }; }
  catch (e) { return { ok: false, status: 0, json: { error: { message: e.name === 'AbortError' ? 'timed out after ' + ms + ' ms' : e.message } }, ms: Date.now() - t0 }; }
  finally { clearTimeout(t); }
}

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY; const defModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const started = Date.now();
  if (req.method === 'GET') {
    if (!(req.query && req.query.ping)) return res.status(200).json({ configured: !!key, model: defModel });
    if (!key) return res.status(200).json({ configured: false });
    const list = await timedFetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } }, 15000);
    const names = (list.json.models || []).map(m => m.name.replace('models/', '')).filter(n => n.includes('flash') || n.includes('pro'));
    const probe = await timedFetch(`${BASE}/models/${defModel}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with: ok' }] }] }) }, 20000);
    return res.status(200).json({ configured: true, model: defModel, region: process.env.VERCEL_REGION || null,
      list_models: { status: list.status, ms: list.ms, error: list.ok ? null : (list.json.error && list.json.error.message), flash_and_pro_models: names.slice(0, 40) },
      probe_default_model: { status: probe.status, ms: probe.ms, error: probe.ok ? null : (probe.json.error && probe.json.error.message) } });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!key) return res.status(503).json({ error: 'Server has no GEMINI_API_KEY configured' });
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0] || 'x'; const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000); arr.push(now); hits.set(ip, arr);
  if (arr.length > 40) return res.status(429).json({ error: 'Rate limit: max 40 model calls per minute' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'Bad JSON' }); } }
  const { contents, tools, systemInstruction, generationConfig } = body || {};
  if (!Array.isArray(contents) || contents.length > 120) return res.status(400).json({ error: 'contents missing or too long' });
  const first = ALLOWED.includes(body.model) ? body.model : defModel;
  const models = [first, defModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter((m, i, a) => a.indexOf(m) === i);
  const errors = [];
  for (const m of models) {
    const left = 55000 - (Date.now() - started); if (left < 4000) break;
    const r = await timedFetch(`${BASE}/models/${m}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents, tools, systemInstruction, generationConfig })
    }, Math.min(25000, left - 2000));
    if (r.ok) { r.json.model_used = m; return res.status(200).json(r.json); }
    errors.push(m + ': ' + ((r.json.error && r.json.error.message) || ('HTTP ' + r.status)));
  }
  return res.status(502).json({ error: 'Gemini call failed. ' + errors.join(' | ') });
};
