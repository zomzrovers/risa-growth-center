/* Persistent app state: dataset + tasks + changelog + settings.
 * Saved to IndexedDB (falls back to localStorage, then memory). Every mutation is logged. */
(function () {
  'use strict';
  const KEY = 'risa-growth-center-v1';
  const SEED_BUDGETS = { C01: 45000, C02: 95000, C03: 60000, C04: 35000, C05: 20000, C06: 20000, C07: 25000 }; // SIMULATED plan split of the ₹3,00,000 revised budget
  const SEED_TASKS = [
    { title: 'Cap Paid Social to retargeting only', description: 'CTR fell from ~2.7% to ~1.3% and weekly registrations from ~110 to ~35 at similar spend in March. Move prospecting money to College Partnerships.', owner: 'Arjun Verma', due_date: '2025-03-14', status: 'done', priority: 'P1', campaign_id: 'C02' },
    { title: 'Onboard 10 more college clubs with group-pass kit', description: 'College Partnerships convert at ~86% registration→visit. Supply (number of active clubs), not money, limits it.', owner: 'Meera Iyer', due_date: '2025-03-21', status: 'in_progress', priority: 'P1', campaign_id: 'C04' },
    { title: 'Referral squad perk: "bring 3, skip the line"', description: 'Student Referrals are the cheapest registrations. Add a squad unlock to raise the referral rate.', owner: 'Dev Malhotra', due_date: '2025-03-18', status: 'done', priority: 'P2', campaign_id: 'C05' },
    { title: 'Switch creator deals to pay-per-verified-attendee', description: 'Creator Partners: highest cancellation rate; flat fees pay for reach, not attendance.', owner: 'Nisha Rao', due_date: '2025-03-28', status: 'blocked', priority: 'P2', campaign_id: 'C03' },
    { title: 'Cap community nurture at 2 emails per person', description: 'Opt-outs rising in community nurture; protect the list.', owner: 'Nisha Rao', due_date: '2025-03-25', status: 'todo', priority: 'P3', campaign_id: 'C07' },
    { title: 'Launch WhatsApp reminder sequence (T-7 / T-1 / T-0) with QR pass', description: 'Registered → attended is the biggest controllable leak. Hold out 10% as a control group.', owner: 'Dev Malhotra', due_date: '2025-04-05', status: 'todo', priority: 'P1', campaign_id: null },
    { title: 'Clear the waitlist before event day', description: 'Waitlisted registrations are seats we already won. Release or confirm them by 8 April.', owner: 'Meera Iyer', due_date: '2025-04-08', status: 'todo', priority: 'P1', campaign_id: null },
    { title: 'Reconcile vendor credits in the marketing ledger', description: 'Credits posted after the event (Creator Partners, Student Referrals) change final spend.', owner: 'Arjun Verma', due_date: '2025-04-25', status: 'todo', priority: 'P3', campaign_id: null }
  ];
  const SEED_BETS = [
    { bet_id: 'B1', bet: 'Club Captains', metric: 'Registrations per active club per week', better: 'higher', scale_at: 5, stop_at: 2.5, owner: 'Meera Iyer', review: '2027-01-19', readings: [] },
    { bet_id: 'B2', bet: 'Squad Referrals', metric: 'Referred registrations per registrant (k)', better: 'higher', scale_at: 0.25, stop_at: 0.15, owner: 'Dev Malhotra', review: '2027-01-19', readings: [] },
    { bet_id: 'B3', bet: 'Ambassadors 2.0', metric: 'Registrations per ambassador per week', better: 'higher', scale_at: 3, stop_at: 1.5, owner: 'Meera Iyer', review: '2027-01-19', readings: [] },
    { bet_id: 'B4', bet: 'Show-up Engine', metric: 'Show-up lift vs 10% holdout (pts)', better: 'higher', scale_at: 5, stop_at: 0, owner: 'Dev Malhotra', review: '2027-02-08', readings: [] },
    { bet_id: 'B5', bet: 'Pay-per-attendee creators', metric: 'Cost per registration (₹)', better: 'lower', scale_at: 120, stop_at: 180, owner: 'Nisha Rao', review: '2027-01-19', readings: [] }
  ];
  const DEFAULT_SETTINGS = { assumed_show_rate: 0.72, assumed_walkin_share: 0.05, runrate_days: 14, diminishing_returns: 0.5, ai_mode: 'auto', gemini_key: '', gemini_model: 'gemini-3.8-flash' };

  const S = { state: null, ix: null, listeners: [], storage: 'memory', saving: null };
  window.Store = S;

  // ---------- storage backends ----------
  function idb() {
    return new Promise((res, rej) => {
      try { const r = indexedDB.open('risa-growth-center', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }
      catch (e) { rej(e); }
    });
  }
  async function load() {
    try { const db = await idb(); const v = await new Promise((res, rej) => { const t = db.transaction('kv').objectStore('kv').get(KEY); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); }); S.storage = 'IndexedDB'; return v || null; }
    catch (e) { try { const v = localStorage.getItem(KEY); S.storage = 'localStorage'; return v ? JSON.parse(v) : null; } catch (e2) { S.storage = 'memory'; return null; } }
  }
  async function persist() {
    const snap = JSON.parse(JSON.stringify(S.state));
    if (S.storage === 'IndexedDB') { try { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(snap, KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); return; } catch (e) { S.storage = 'localStorage'; } }
    if (S.storage === 'localStorage') { try { localStorage.setItem(KEY, JSON.stringify(snap)); return; } catch (e) { S.storage = 'memory'; } }
  }
  function scheduleSave() { clearTimeout(S.saving); S.saving = setTimeout(() => { persist().then(() => S.emit('saved')); }, 250); }

  // ---------- init ----------
  function freshState() {
    const ds = Engine.decodeSource(window.SOURCE_DATA);
    for (const c of ds.campaigns) { c.status = 'active'; c.planned_budget_inr = SEED_BUDGETS[c.campaign_id] ?? null; c.notes = ''; }
    const tasks = SEED_TASKS.map((t, i) => Object.assign({ task_id: 'T' + String(i + 1).padStart(3, '0'), source: 'seed', created_at: '2025-03-10T10:00:00', updated_at: '2025-03-10T10:00:00' }, t));
    return { schema: 1, dataset: ds, dataset_label: 'CampusFest 2025 – original source data', dataset_modified: false, tasks, changelog: [], settings: Object.assign({}, DEFAULT_SETTINGS), rules: Object.assign({}, Engine.DEFAULT_RULES), as_of: (ds.event[0] && ds.event[0].history_end) || '2025-04-20', next_task: tasks.length + 1, plan_overrides: {}, bets: JSON.parse(JSON.stringify(SEED_BETS)) };
  }
  S.init = async function () {
    const saved = await load();
    S.state = saved && saved.schema === 1 ? saved : freshState();
    S.state.settings = Object.assign({}, DEFAULT_SETTINGS, S.state.settings || {});
    S.state.rules = Object.assign({}, Engine.DEFAULT_RULES, S.state.rules || {});
    if (!S.state.bets) S.state.bets = JSON.parse(JSON.stringify(SEED_BETS));
    S.reindex(); if (!saved) scheduleSave();
  };
  S.reindex = function () { S.ix = Engine.buildIndex(S.state.dataset); };
  S.on = fn => S.listeners.push(fn);
  S.emit = (what, detail) => S.listeners.forEach(fn => fn(what, detail));
  const nowTs = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); };
  function log(actor, action, entity, id, before, after) { S.state.changelog.unshift({ at: nowTs(), actor, action, entity, id, before, after }); if (S.state.changelog.length > 500) S.state.changelog.length = 500; }
  function commit(kind, dataChanged) { if (dataChanged) { S.state.dataset_modified = true; S.reindex(); } scheduleSave(); S.emit('change', kind); }

  // ---------- mutations ----------
  S.setAsOf = d => { S.state.as_of = d; scheduleSave(); S.emit('change', 'as_of'); };
  S.updateSettings = (patch, actor = 'user') => { log(actor, 'update', 'settings', null, pick(S.state.settings, Object.keys(patch)), patch); Object.assign(S.state.settings, patch); commit('settings'); };
  S.updateRules = (patch, actor = 'user') => { log(actor, 'update', 'rules', null, pick(S.state.rules, Object.keys(patch)), patch); Object.assign(S.state.rules, patch); commit('rules'); };
  S.setPlanOverrides = (o) => { S.state.plan_overrides = o; commit('plan'); };
  function pick(o, ks) { const r = {}; for (const k of ks) r[k] = o[k]; return r; }

  S.updateCampaign = function (id, patch, actor = 'user') {
    const c = S.state.dataset.campaigns.find(x => x.campaign_id === id); if (!c) throw new Error('Unknown campaign ' + id);
    const before = pick(c, Object.keys(patch));
    if ('owner_name' in patch) { const t = (S.state.dataset.team || []).find(x => x.owner_name === patch.owner_name); if (t) patch.owner_id = t.owner_id; }
    if ('planned_budget_inr' in patch) patch.planned_budget_inr = patch.planned_budget_inr === '' || patch.planned_budget_inr == null ? null : Number(patch.planned_budget_inr);
    Object.assign(c, patch); log(actor, 'update', 'campaign', id, before, patch); commit('campaign', true); return c;
  };
  S.addCampaign = function (c, actor = 'user') {
    const ids = S.state.dataset.campaigns.map(x => +String(x.campaign_id).replace(/\D/g, '') || 0);
    const id = 'C' + String(Math.max(0, ...ids) + 1).padStart(2, '0');
    const team = (S.state.dataset.team || []).find(x => x.owner_name === c.owner_name);
    const row = { campaign_name: c.campaign_name, channel: c.channel || 'other', target_audience: c.target_audience || '', objective: c.objective || '', owner_name: c.owner_name || '', owner_id: team ? team.owner_id : null, created_at: nowTs(), planned_start_at: Engine.normTs(c.planned_start_at) || null, planned_end_at: Engine.normTs(c.planned_end_at) || null, campaign_id: id, status: c.status || 'active', planned_budget_inr: c.planned_budget_inr ? Number(c.planned_budget_inr) : null, notes: c.notes || '' };
    S.state.dataset.campaigns.push(row); log(actor, 'create', 'campaign', id, null, row); commit('campaign', true); return row;
  };
  S.upsertDaily = function (row, actor = 'user') {
    const T = S.state.dataset.daily_marketing; const r = Object.assign({}, row);
    for (const f of ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr']) r[f] = Number(r[f] || 0);
    r.activity_date = Engine.normTs(r.activity_date, true);
    if (!r.activity_id) r.activity_id = 'AD-' + r.campaign_id + '-' + r.activity_date.slice(5).replace('-', '') + '-U' + Date.now().toString(36).slice(-4);
    const c = S.state.dataset.campaigns.find(x => x.campaign_id === r.campaign_id); if (!c) throw new Error('Unknown campaign ' + r.campaign_id);
    r.owner_id = r.owner_id || c.owner_id; r.platform = r.platform || 'manual entry';
    const i = T.findIndex(x => x.activity_id === r.activity_id);
    if (i >= 0) { const before = Object.assign({}, T[i]); T.forEach((x, j) => { if (x.activity_id === r.activity_id) T[j] = Object.assign({}, x, r); }); log(actor, 'update', 'daily_marketing', r.activity_id, before, r); }
    else { T.push(r); log(actor, 'create', 'daily_marketing', r.activity_id, null, r); }
    commit('daily', true); return r;
  };
  S.updateRecord = function (table, id, patch, actor = 'user') {
    const key = Engine.ID_FIELD[table]; const T = S.state.dataset[table]; let n = 0; let before = null;
    T.forEach((x, j) => { if (String(x[key]) === String(id)) { before = before || Object.assign({}, x); T[j] = Object.assign({}, x, patch); n++; } });
    if (!n) throw new Error('No ' + table + ' row with ' + key + '=' + id);
    Engine.normaliseDataset(S.state.dataset); log(actor, 'update', table, id, before, patch); commit('record', true); return n;
  };
  S.deleteRecord = function (table, id, actor = 'user') {
    const key = Engine.ID_FIELD[table]; const T = S.state.dataset[table]; const before = T.find(x => String(x[key]) === String(id));
    S.state.dataset[table] = T.filter(x => String(x[key]) !== String(id)); log(actor, 'delete', table, id, before, null); commit('record', true);
  };
  S.addRecord = function (table, row, actor = 'user') { S.state.dataset[table].push(row); Engine.normaliseDataset(S.state.dataset); log(actor, 'create', table, row[Engine.ID_FIELD[table]], null, row); commit('record', true); };

  S.addTask = function (t, actor = 'user') {
    const task = { task_id: 'T' + String(S.state.next_task++).padStart(3, '0'), title: t.title, description: t.description || '', owner: t.owner || '', due_date: t.due_date ? String(t.due_date).slice(0, 10) : null, status: t.status || 'todo', priority: t.priority || 'P2', campaign_id: t.campaign_id || null, source: actor === 'copilot' ? 'copilot' : 'manual', linked_insight: t.linked_insight || '', created_at: nowTs(), updated_at: nowTs() };
    S.state.tasks.push(task); log(actor, 'create', 'task', task.task_id, null, task); commit('task'); return task;
  };
  S.updateTask = function (id, patch, actor = 'user') {
    const t = S.state.tasks.find(x => x.task_id === id); if (!t) throw new Error('Unknown task ' + id);
    const before = pick(t, Object.keys(patch)); Object.assign(t, patch, { updated_at: nowTs() }); log(actor, 'update', 'task', id, before, patch); commit('task'); return t;
  };
  S.deleteTask = function (id, actor = 'user') { const t = S.state.tasks.find(x => x.task_id === id); S.state.tasks = S.state.tasks.filter(x => x.task_id !== id); log(actor, 'delete', 'task', id, t, null); commit('task'); };

  S.replaceDataset = function (ds, label) {
    Engine.normaliseDataset(ds);
    const old = new Map(S.state.dataset.campaigns.map(c => [c.campaign_id, c]));
    for (const c of ds.campaigns) { const o = old.get(c.campaign_id) || {}; if (c.status == null) c.status = o.status || 'active'; if (c.planned_budget_inr == null) c.planned_budget_inr = o.planned_budget_inr ?? null; if (c.notes == null) c.notes = o.notes || ''; }
    if (!ds.team || !ds.team.length) ds.team = S.state.dataset.team;
    if (!ds.event || !ds.event.length) ds.event = S.state.dataset.event;
    S.state.dataset = ds; S.state.dataset_label = label; S.state.dataset_modified = true;
    log('user', 'import', 'dataset', null, null, { label, rows: Object.fromEntries(Object.entries(ds).map(([k, v]) => [k, v.length])) });
    S.reindex(); scheduleSave(); S.emit('change', 'dataset');
  };
  S.resetAll = async function () { S.state = freshState(); S.reindex(); await persist(); S.emit('change', 'reset'); };
  S.exportJSON = () => JSON.stringify(S.state);
  S.importState = function (json) { const st = JSON.parse(json); if (!st.dataset || !st.tasks) throw new Error('Not a Growth Center export'); S.state = st; S.reindex(); scheduleSave(); S.emit('change', 'import'); };

  S.betStatus = function (b) {
    const r = b.readings[b.readings.length - 1]; if (!r) return { status: 'NO DATA', latest: null };
    const v = +r.value, hi = b.better === 'higher';
    const st = hi ? (v >= b.scale_at ? 'SCALE' : v < b.stop_at ? 'STOP' : 'CHANGE') : (v <= b.scale_at ? 'SCALE' : v >= b.stop_at ? 'STOP' : 'CHANGE');
    return { status: st, latest: r };
  };
  S.addBetReading = function (betId, reading, actor = 'user') { const b = S.state.bets.find(x => x.bet_id === betId); if (!b) throw new Error('Unknown bet ' + betId); const r = { date: String(reading.date).slice(0, 10), value: Number(reading.value), note: reading.note || '' }; b.readings.push(r); b.readings.sort((a, c) => (a.date < c.date ? -1 : 1)); log(actor, 'create', 'bet_reading', betId, null, r); commit('bet'); return r; };
  S.updateBet = function (betId, patch, actor = 'user') { const b = S.state.bets.find(x => x.bet_id === betId); const before = pick(b, Object.keys(patch)); for (const k of ['scale_at', 'stop_at']) if (k in patch) patch[k] = Number(patch[k]); Object.assign(b, patch); log(actor, 'update', 'bet', betId, before, patch); commit('bet'); };
  S.clearBetReadings = function (betId) { const b = S.state.bets.find(x => x.bet_id === betId); b.readings = []; log('user', 'delete', 'bet_reading', betId, null, null); commit('bet'); };
  // ---------- derived (cached per render) ----------
  S.snap = (asOf) => Engine.snapshot(S.ix, asOf || S.state.as_of, S.state.settings);
  S.taskView = function (asOf) {
    const d = (asOf || S.state.as_of).slice(0, 10);
    return S.state.tasks.map(t => Object.assign({}, t, { campaign_name: t.campaign_id ? Engine.campaignName(S.ix, t.campaign_id) : 'All / cross-campaign', overdue: t.status !== 'done' && t.due_date && t.due_date < d, days_to_due: t.due_date ? Engine.daysBetween(d, t.due_date) : null }));
  };
})();
