/* RISA Growth Center – analytics engine.
 * Pure functions over the source tables. Runs in the browser (window.Engine) and in Node (tests).
 * Every metric is recomputed from records, so edits to data immediately change the analytics.
 * Definitions follow the dataset's Read-me / Field guide:
 *  - a selected date means end of that day in Asia/Kolkata; records after the cutoff are ignored
 *  - identical source IDs are import retries and count once
 *  - histories are full-state versions: use the latest version <= cutoff per entity
 *  - attendance targets apply to distinct EXTERNAL people with an admitted + verified check-in
 */
(function (root) {
  'use strict';
  const E = {};

  // ---------- helpers ----------
  const ID = {
    campaigns: 'campaign_id', daily_marketing: 'activity_id', people: 'person_id', interactions: 'interaction_id',
    registrations: 'registration_id', registration_history: 'history_id', checkins: 'event_id', targets: 'effective_at', team: 'owner_id'
  };
  const TIME = {
    daily_marketing: 'activity_date', people: 'first_seen_at', interactions: 'occurred_at', registrations: 'registered_at',
    registration_history: 'effective_at', checkins: 'occurred_at', targets: 'effective_at', campaigns: 'created_at'
  };
  E.ID_FIELD = ID; E.TIME_FIELD = TIME;
  const round = (x, d = 1) => (x == null || !isFinite(x)) ? null : Math.round(x * 10 ** d) / 10 ** d;
  const div = (a, b) => (b ? a / b : null);
  const pad = n => String(n).padStart(2, '0');
  E.round = round;
  function cutoffOf(asOf) { return String(asOf).slice(0, 10) + 'T23:59:59'; }
  E.cutoffOf = cutoffOf;
  function addDays(dateStr, n) {
    const d = new Date(dateStr.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  E.addDays = addDays;
  function daysBetween(a, b) { return Math.round((new Date(b.slice(0, 10) + 'T00:00:00Z') - new Date(a.slice(0, 10) + 'T00:00:00Z')) / 86400000); }
  E.daysBetween = daysBetween;
  function weekStart(dateStr) { // Monday-based ISO week start
    const d = new Date(dateStr.slice(0, 10) + 'T00:00:00Z'); const wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  E.weekStart = weekStart;
  function median(arr) { const a = arr.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  E.median = median;

  // Normalise any timestamp-ish value to 'YYYY-MM-DDTHH:MM:SS' (IST wall-clock, as in the source)
  function normTs(v, dateOnly) {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      const s = v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()) + 'T' + pad(v.getHours()) + ':' + pad(v.getMinutes()) + ':' + pad(v.getSeconds());
      return dateOnly ? s.slice(0, 10) : s;
    }
    if (typeof v === 'number') { // Excel serial date
      const ms = Math.round((v - 25569) * 86400000); const d = new Date(ms);
      const s = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
      return dateOnly ? s.slice(0, 10) : s;
    }
    let s = String(v).trim().replace(' ', 'T');
    s = s.replace(/([+-]\d\d:?\d\d|Z)$/, ''); // source timestamps are all +05:30: keep wall-clock
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dateOnly ? s : s + 'T00:00:00';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) s += ':00';
    s = s.slice(0, 19);
    return dateOnly ? s.slice(0, 10) : s;
  }
  E.normTs = normTs;

  // ---------- loading ----------
  E.decodeSource = function (src) {
    const out = {};
    for (const [name, t] of Object.entries(src)) {
      out[name] = t.rows.map(r => { const o = {}; t.cols.forEach((c, i) => { let v = r[i]; if (t.dicts && t.dicts[c] && v != null) v = t.dicts[c][v]; o[c] = v; }); return o; });
    }
    return E.normaliseDataset(out);
  };

  const NUMERIC = {
    daily_marketing: ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'],
    targets: ['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr'],
    campaigns: ['planned_budget_inr']
  };
  const TS_FIELDS = {
    event: ['history_start', 'history_end', 'event_starts_at', 'event_ends_at'], targets: ['effective_at'],
    campaigns: ['created_at', 'planned_start_at', 'planned_end_at'], daily_marketing: ['activity_date'], people: ['first_seen_at'],
    interactions: ['occurred_at'], registrations: ['registered_at'], registration_history: ['effective_at'], checkins: ['occurred_at']
  };
  E.normaliseDataset = function (ds) {
    for (const [t, fields] of Object.entries(TS_FIELDS)) {
      if (!ds[t]) continue;
      for (const r of ds[t]) for (const f of fields) if (f in r) r[f] = normTs(r[f], f === 'activity_date' || f === 'history_start' || f === 'history_end');
    }
    for (const [t, fields] of Object.entries(NUMERIC)) {
      if (!ds[t]) continue;
      for (const r of ds[t]) for (const f of fields) if (f in r && r[f] !== null && r[f] !== '') r[f] = Number(r[f]);
    }
    for (const t of Object.keys(ID)) if (!ds[t]) ds[t] = [];
    if (!ds.event) ds.event = [];
    return ds;
  };

  // ---------- index (cleaning + joins), cached per dataset version ----------
  function dedupe(rows, key) {
    const seen = new Map(); let dups = 0, conflicts = 0; const out = [];
    for (const r of rows) {
      const k = r[key];
      if (k == null || k === '') { out.push(r); continue; }
      if (seen.has(k)) { dups++; if (JSON.stringify(seen.get(k)) !== JSON.stringify(r)) conflicts++; continue; }
      seen.set(k, r); out.push(r);
    }
    return { rows: out, dups, conflicts };
  }
  E.buildIndex = function (ds) {
    const q = {}; const T = {};
    for (const t of ['campaigns', 'daily_marketing', 'people', 'interactions', 'registrations', 'registration_history', 'checkins']) {
      const d = dedupe(ds[t] || [], ID[t]); T[t] = d.rows; q[t] = { raw: (ds[t] || []).length, kept: d.rows.length, duplicate_ids_removed: d.dups, conflicting_duplicates: d.conflicts };
    }
    const person = new Map(T.people.map(p => [p.person_id, p]));
    const campaign = new Map(T.campaigns.map(c => [c.campaign_id, c]));
    const team = new Map((ds.team || []).map(t => [t.owner_id, t.owner_name]));
    for (const c of T.campaigns) if (c.owner_id && c.owner_name) team.set(c.owner_id, c.owner_name);
    const hist = new Map();
    for (const h of T.registration_history) { if (!hist.has(h.registration_id)) hist.set(h.registration_id, []); hist.get(h.registration_id).push(h); }
    for (const arr of hist.values()) arr.sort((a, b) => (a.effective_at < b.effective_at ? -1 : a.effective_at > b.effective_at ? 1 : (a.history_id < b.history_id ? -1 : 1)));
    const targets = (ds.targets || []).slice().sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
    const ev = (ds.event && ds.event[0]) || {};
    const ptype = id => (person.get(id) || {}).person_type || 'unknown';
    // orphan checks
    const orphanRegs = T.registrations.filter(r => !person.has(r.person_id)).length;
    const unknownCampaignRows = T.daily_marketing.filter(r => !campaign.has(r.campaign_id)).length;
    q.orphan_registrations = orphanRegs; q.daily_rows_with_unknown_campaign = unknownCampaignRows;
    return { T, person, campaign, team, hist, targets, event: ev, ptype, quality: q };
  };

  E.campaignName = (ix, id) => id == null ? 'Unattributed' : ((ix.campaign.get(id) || {}).campaign_name || id);
  E.ownerName = (ix, id) => ix.team.get(id) || id || '—';

  E.activeTargets = function (ix, asOf) {
    const cut = cutoffOf(asOf); let cur = null;
    for (const t of ix.targets) if (t.effective_at <= cut) cur = t;
    return cur; // null => no target version effective yet
  };

  function latestStatus(ix, regId, cut) {
    const arr = ix.hist.get(regId); if (!arr) return null; let s = null;
    for (const h of arr) { if (h.effective_at <= cut) s = h; else break; }
    return s ? s.status : null;
  }
  E.latestStatus = latestStatus;

  // ---------- core snapshot ----------
  E.snapshot = function (ix, asOf, settings) {
    settings = settings || {};
    const cut = cutoffOf(asOf);
    const day = String(asOf).slice(0, 10);
    const T = ix.T;
    const isExt = id => ix.ptype(id) === 'external';
    const camps = T.campaigns.slice();
    const by = new Map();
    const blank = id => ({ campaign_id: id, spend: 0, impressions: 0, clicks: 0, reported_reach_summed: 0, sessions: 0, reg_starts_anon: 0, identified: 0, registered: 0, interested: 0, confirmed: 0, cancelled: 0, waitlisted: 0, no_status: 0, visitors: 0, admissions: 0, opt_outs: 0, nurtured: 0, identified_reg_starts: 0, regs_last14: 0, regs_prev14: 0, spend_last14: 0, spend_prev14: 0, activity_days: 0, clk14: 0, imp14: 0, clkp: 0, impp: 0 });
    for (const c of camps) by.set(c.campaign_id, blank(c.campaign_id));
    const U = blank(null); // unattributed bucket
    const get = id => (id == null ? U : (by.get(id) || (by.set(id, blank(id)), by.get(id))));
    const d14 = addDays(day, -13), d28 = addDays(day, -27);

    // marketing (anonymous aggregates)
    for (const r of T.daily_marketing) {
      if (!r.activity_date || r.activity_date > day) continue;
      const b = get(r.campaign_id);
      b.spend += r.marketing_spend_inr || 0; b.impressions += r.impressions || 0; b.clicks += r.clicks || 0;
      b.reported_reach_summed += r.reported_reach || 0; b.sessions += r.landing_page_sessions || 0; b.reg_starts_anon += r.registration_starts || 0;
      if ((r.impressions || 0) + (r.clicks || 0) > 0) b.activity_days++;
      if (r.activity_date >= d14) { b.spend_last14 += r.marketing_spend_inr || 0; b.clk14 += r.clicks || 0; b.imp14 += r.impressions || 0; }
      else if (r.activity_date >= d28) { b.spend_prev14 += r.marketing_spend_inr || 0; b.clkp += r.clicks || 0; b.impp += r.impressions || 0; }
    }
    // identified external people (first-touch attribution)
    let identified = 0, walkinIdentified = 0;
    for (const p of T.people) {
      if (p.person_type !== 'external' || !p.first_seen_at || p.first_seen_at > cut) continue;
      identified++; get(p.first_campaign_id).identified++;
      if (p.first_touch_source === 'walk_in') walkinIdentified++;
    }
    // identified interactions
    const optedOut = new Set(), nurtured = new Set(), idStarts = new Set();
    for (const i of T.interactions) {
      if (!i.occurred_at || i.occurred_at > cut || !isExt(i.person_id)) continue;
      const k = i.campaign_id + '|' + i.person_id;
      if (i.event_type === 'opted_out' && !optedOut.has(k)) { optedOut.add(k); get(i.campaign_id).opt_outs++; }
      if (i.event_type === 'nurture_email_sent' && !nurtured.has(k)) { nurtured.add(k); get(i.campaign_id).nurtured++; }
      if (i.event_type === 'registration_start' && !idStarts.has(k)) { idStarts.add(k); get(i.campaign_id).identified_reg_starts++; }
    }
    // registrations (distinct external people) + latest status as of cutoff
    const regPeople = new Set(); const regCampaignOf = new Map(); const statusCounts = { interested: 0, confirmed: 0, cancelled: 0, waitlisted: 0, no_status: 0 };
    for (const r of T.registrations) {
      if (!r.registered_at || r.registered_at > cut || !isExt(r.person_id)) continue;
      const st = latestStatus(ix, r.registration_id, cut) || 'no_status';
      if (regPeople.has(r.person_id)) continue; // one person counted once (first registration seen)
      regPeople.add(r.person_id); regCampaignOf.set(r.person_id, r.campaign_id);
      const b = get(r.campaign_id); b.registered++; b[st] = (b[st] || 0) + 1; statusCounts[st] = (statusCounts[st] || 0) + 1;
      if (r.registered_at.slice(0, 10) >= d14) b.regs_last14++; else if (r.registered_at.slice(0, 10) >= d28) b.regs_prev14++;
    }
    // verified external visitors (admitted + verified), attributed by check-in campaign (empty = unattributed)
    const visitors = new Set(), vCamp = new Map(); let admissions = 0; const dayVisits = new Map(); let nonExternalAdmissions = 0, deniedOrPending = 0;
    for (const c of T.checkins) {
      if (!c.occurred_at || c.occurred_at > cut) continue;
      const ok = c.result === 'admitted' && c.verification === 'verified';
      if (!ok) { deniedOrPending++; continue; }
      if (!isExt(c.person_id)) { nonExternalAdmissions++; continue; }
      admissions++;
      const dd = c.occurred_at.slice(0, 10); if (!dayVisits.has(dd)) dayVisits.set(dd, new Set()); dayVisits.get(dd).add(c.person_id);
      if (!visitors.has(c.person_id)) { visitors.add(c.person_id); vCamp.set(c.person_id, c.campaign_id == null ? (regCampaignOf.get(c.person_id) ?? null) : c.campaign_id); }
    }
    for (const [pid, cid] of vCamp) { get(cid).visitors++; }
    for (const c of T.checkins) { if (c.occurred_at && c.occurred_at <= cut && c.result === 'admitted' && c.verification === 'verified' && isExt(c.person_id)) get(vCamp.get(c.person_id)).admissions++; }
    const visitorsWithoutReg = [...visitors].filter(p => !regPeople.has(p)).length;
    const registeredVisitors = [...visitors].filter(p => regPeople.has(p)).length;

    const totals = { spend: 0, impressions: 0, clicks: 0, reported_reach_summed: 0, sessions: 0, reg_starts_anon: 0, opt_outs: 0 };
    const rows = [];
    const all = [...by.values()];
    for (const b of all) for (const k of Object.keys(totals)) totals[k] += b[k];
    totals.spend += U.spend; // U already included? (U is not in `by`)
    for (const k of ['impressions', 'clicks', 'reported_reach_summed', 'sessions', 'reg_starts_anon', 'opt_outs']) totals[k] += U[k];
    const ev = ix.event; const evStart = ev.event_starts_at || null; const evEnd = ev.event_ends_at || null;
    const phase = !evStart ? 'unknown' : (cut < evStart ? 'pre_event' : (evEnd && cut <= evEnd ? 'during_event' : 'post_event'));
    const showKnown = phase === 'post_event';
    const totalVisitors = visitors.size;
    for (const b of all) {
      const c = ix.campaign.get(b.campaign_id) || {};
      const active = b.interested + b.confirmed + b.waitlisted;
      const cpr14 = div(b.spend_last14, b.regs_last14), cprPrev = div(b.spend_prev14, b.regs_prev14);
      rows.push({
        campaign_id: b.campaign_id, campaign_name: c.campaign_name || b.campaign_id, channel: c.channel || null,
        owner_id: c.owner_id || null, owner_name: E.ownerName(ix, c.owner_id), status: c.status || 'active',
        planned_budget_inr: c.planned_budget_inr ?? null,
        budget_used_pct: c.planned_budget_inr ? round(100 * b.spend / c.planned_budget_inr, 1) : null,
        spend: b.spend, impressions: b.impressions, clicks: b.clicks, ctr_pct: round(100 * div(b.clicks, b.impressions), 2),
        sessions: b.sessions, session_per_click: round(div(b.sessions, b.clicks), 3), reg_starts_anon: b.reg_starts_anon,
        reported_reach_summed: b.reported_reach_summed,
        identified: b.identified, registered: b.registered, interested: b.interested, confirmed: b.confirmed, cancelled: b.cancelled, waitlisted: b.waitlisted,
        active_registrations: active, visitors: b.visitors, admissions: b.admissions,
        id_to_reg_pct: round(100 * div(b.registered, b.identified), 1),
        cancel_pct: round(100 * div(b.cancelled, b.registered), 1),
        reg_to_visit_pct: showKnown ? round(100 * div(b.visitors, b.registered), 1) : null,
        cost_per_identified: round(div(b.spend, b.identified), 1), cost_per_reg: round(div(b.spend, b.registered), 1),
        cost_per_visitor: showKnown ? round(div(b.spend, b.visitors), 1) : null,
        opt_out_pct: round(100 * div(b.opt_outs, b.nurtured), 1), nurtured: b.nurtured, opt_outs: b.opt_outs,
        spend_share_pct: round(100 * div(b.spend, totals.spend), 1), reg_share_pct: round(100 * div(b.registered, regPeople.size), 1),
        visitor_share_pct: showKnown ? round(100 * div(b.visitors, totalVisitors), 1) : null,
        last14: { spend: b.spend_last14, registrations: b.regs_last14, cost_per_reg: round(cpr14, 1), ctr_pct: round(100 * div(b.clk14, b.imp14), 2) },
        prev14: { spend: b.spend_prev14, registrations: b.regs_prev14, cost_per_reg: round(cprPrev, 1), ctr_pct: round(100 * div(b.clkp, b.impp), 2) },
        ctr_trend_pct: (b.imp14 && b.impp && b.clkp) ? round(100 * ((b.clk14 / b.imp14) / (b.clkp / b.impp) - 1), 0) : null,
        active_days: b.activity_days, cpr_trend_pct: (cpr14 != null && cprPrev != null) ? round(100 * (cpr14 / cprPrev - 1), 0) : null,
        regs_trend_pct: b.regs_prev14 ? round(100 * (b.regs_last14 / b.regs_prev14 - 1), 0) : null
      });
    }
    rows.sort((a, b) => (a.campaign_id < b.campaign_id ? -1 : 1));
    const tgt = E.activeTargets(ix, asOf);
    const regTotal = regPeople.size;
    const out = {
      as_of: day, cutoff: cut + '+05:30', phase, event: ev,
      targets: tgt, target_version: tgt ? tgt.target_version : null,
      totals: Object.assign(totals, {
        identified_external_people: identified, walkin_identified: walkinIdentified,
        registered_people: regTotal, ...statusCounts, active_registrations: statusCounts.interested + statusCounts.confirmed + statusCounts.waitlisted,
        verified_unique_visitors: totalVisitors, verified_admissions: admissions, registered_visitors: registeredVisitors, visitors_without_registration: visitorsWithoutReg,
        unattributed_visitors: U.visitors, non_external_admissions_excluded: nonExternalAdmissions, denied_or_pending_excluded: deniedOrPending,
        visitors_by_day: [...dayVisits.entries()].sort().map(([d, s]) => ({ date: d, unique_visitors: s.size })),
        both_days_visitors: dayVisits.size >= 2 ? (() => { const sets = [...dayVisits.values()]; let n = 0; for (const p of visitors) { if (sets.filter(s => s.has(p)).length >= 2) n++; } return n; })() : 0,
        ctr_pct: round(100 * div(totals.clicks, totals.impressions), 2),
        id_to_reg_pct: round(100 * div(regTotal, identified), 1),
        reg_to_visit_pct: showKnown ? round(100 * div(registeredVisitors, regTotal), 1) : null,
        cost_per_reg: round(div(totals.spend, regTotal), 1),
        cost_per_visitor: showKnown ? round(div(totals.spend, totalVisitors), 1) : null
      }),
      unattributed: { identified: U.identified, visitors: U.visitors, spend: U.spend },
      campaigns: rows
    };
    if (tgt) {
      out.vs_target = {
        identified_external_people: { actual: identified, goal: tgt.identified_external_people_goal, pct: round(100 * div(identified, tgt.identified_external_people_goal), 1) },
        registrations: { actual: regTotal, goal: tgt.registration_goal, pct: round(100 * div(regTotal, tgt.registration_goal), 1) },
        unique_external_visitors: { actual: totalVisitors, goal: tgt.unique_external_visitors_goal, pct: round(100 * div(totalVisitors, tgt.unique_external_visitors_goal), 1) },
        marketing_spend: { actual: totals.spend, budget: tgt.marketing_budget_inr, pct: round(100 * div(totals.spend, tgt.marketing_budget_inr), 1), remaining: tgt.marketing_budget_inr - totals.spend }
      };
    }
    out.projection = E.project(ix, out, settings);
    return out;
  };

  // ---------- projection to event (transparent run-rate model) ----------
  E.project = function (ix, snap, settings) {
    const s = Object.assign({ assumed_show_rate: 0.72, assumed_walkin_share: 0.05, runrate_days: 14 }, settings || {});
    const ev = ix.event; if (!ev.event_starts_at) return null;
    const evDay = ev.event_starts_at.slice(0, 10);
    const day = snap.as_of;
    if (snap.phase !== 'pre_event') {
      return { method: 'actual', note: 'Event has started or finished: attendance figures are actuals, not projections.', registrations_at_event: snap.totals.registered_people, unique_visitors: snap.totals.verified_unique_visitors };
    }
    const daysLeft = Math.max(0, daysBetween(day, evDay) - 1); // full days left before event day
    const start = addDays(day, -(s.runrate_days - 1));
    let regsWindow = 0; const cut = cutoffOf(day);
    const seen = new Set();
    for (const r of ix.T.registrations) { if (r.registered_at && r.registered_at <= cut && r.registered_at.slice(0, 10) >= start && ix.ptype(r.person_id) === 'external' && !seen.has(r.person_id)) { seen.add(r.person_id); regsWindow++; } }
    let spendWindow = 0; for (const r of ix.T.daily_marketing) if (r.activity_date <= day && r.activity_date >= start) spendWindow += r.marketing_spend_inr || 0;
    const rr = regsWindow / s.runrate_days, sr = spendWindow / s.runrate_days;
    const t = snap.totals;
    const projRegs = t.registered_people + rr * daysLeft;
    const cancelShare = t.registered_people ? t.cancelled / t.registered_people : 0;
    const projActive = projRegs * (1 - cancelShare);
    const projRegVisitors = projActive * s.assumed_show_rate;
    const projVisitors = projRegVisitors / (1 - s.assumed_walkin_share);
    const projSpend = t.spend + sr * daysLeft;
    const tg = snap.targets;
    return {
      method: 'run-rate', days_left_before_event: daysLeft, runrate_window_days: s.runrate_days,
      registrations_per_day_recent: round(rr, 1), spend_per_day_recent: round(sr, 0),
      registrations_at_event: Math.round(projRegs), cancellation_share_so_far: round(cancelShare, 3),
      active_registrations_at_event: Math.round(projActive), unique_visitors: Math.round(projVisitors), spend_at_event: Math.round(projSpend),
      assumptions: { assumed_show_rate: s.assumed_show_rate, assumed_walkin_share: s.assumed_walkin_share, basis: 'Show-up and walk-in rates are ASSUMPTIONS (editable in Settings), not observed: check-ins only exist after the event starts. Run-rate assumes the last ' + s.runrate_days + ' days continue.' },
      gap_to_goal: tg ? { registrations: Math.round(projRegs - tg.registration_goal), unique_visitors: Math.round(projVisitors - tg.unique_external_visitors_goal), spend_vs_budget: Math.round(projSpend - tg.marketing_budget_inr) } : null,
      required_regs_per_day_for_goal: tg && daysLeft ? round(Math.max(0, tg.registration_goal - t.registered_people) / daysLeft, 1) : null
    };
  };

  // ---------- time series ----------
  E.METRICS = ['spend', 'impressions', 'clicks', 'sessions', 'reg_starts_anon', 'reported_reach_summed', 'registrations', 'identified', 'visitors', 'ctr_pct', 'cost_per_reg', 'cancellations'];
  E.series = function (ix, opt) {
    const o = Object.assign({ metric: 'registrations', granularity: 'week', campaign_id: null, start: null, end: null, as_of: null, cumulative: false }, opt || {});
    const day = (o.as_of || o.end || (ix.event.history_end) || '2099-12-31').slice(0, 10);
    const cut = cutoffOf(day);
    const bucket = d => (o.granularity === 'day' ? d.slice(0, 10) : weekStart(d));
    const inRange = d => (!o.start || d.slice(0, 10) >= o.start) && (!o.end || d.slice(0, 10) <= o.end) && d <= cut;
    const camp = r => (o.campaign_id == null || o.campaign_id === 'all' || r.campaign_id === o.campaign_id);
    const acc = new Map(); const add = (k, f, v) => { if (!acc.has(k)) acc.set(k, {}); const a = acc.get(k); a[f] = (a[f] || 0) + v; };
    const m = o.metric;
    const needMkt = ['spend', 'impressions', 'clicks', 'sessions', 'reg_starts_anon', 'reported_reach_summed', 'ctr_pct', 'cost_per_reg'].includes(m);
    if (needMkt) for (const r of ix.T.daily_marketing) {
      if (!r.activity_date || !inRange(r.activity_date + 'T00:00:00') || !camp(r)) continue; const k = bucket(r.activity_date);
      add(k, 'spend', r.marketing_spend_inr || 0); add(k, 'impressions', r.impressions || 0); add(k, 'clicks', r.clicks || 0);
      add(k, 'sessions', r.landing_page_sessions || 0); add(k, 'reg_starts_anon', r.registration_starts || 0); add(k, 'reported_reach_summed', r.reported_reach || 0);
    }
    if (['registrations', 'cost_per_reg'].includes(m)) { const seen = new Set(); for (const r of ix.T.registrations) { if (!r.registered_at || !inRange(r.registered_at) || !camp(r) || ix.ptype(r.person_id) !== 'external' || seen.has(r.person_id)) continue; seen.add(r.person_id); add(bucket(r.registered_at), 'registrations', 1); } }
    if (m === 'identified') for (const p of ix.T.people) { if (p.person_type !== 'external' || !p.first_seen_at || !inRange(p.first_seen_at)) continue; if (o.campaign_id && o.campaign_id !== 'all' && p.first_campaign_id !== o.campaign_id) continue; add(bucket(p.first_seen_at), 'identified', 1); }
    if (m === 'cancellations') for (const h of ix.T.registration_history) { if (h.status !== 'cancelled' || !inRange(h.effective_at) || !camp(h) || ix.ptype(h.person_id) !== 'external') continue; add(bucket(h.effective_at), 'cancellations', 1); }
    if (m === 'visitors') { const seen = new Set(); const sorted = ix.T.checkins.filter(c => c.occurred_at && inRange(c.occurred_at) && c.result === 'admitted' && c.verification === 'verified' && ix.ptype(c.person_id) === 'external').sort((a, b) => (a.occurred_at < b.occurred_at ? -1 : 1)); for (const c of sorted) { if (seen.has(c.person_id)) continue; seen.add(c.person_id); if (!camp(c)) continue; add(bucket(c.occurred_at), 'visitors', 1); } }
    let keys = [...acc.keys()].sort();
    let pts = keys.map(k => { const a = acc.get(k); let v; if (m === 'ctr_pct') v = round(100 * div(a.clicks || 0, a.impressions || 0), 2); else if (m === 'cost_per_reg') v = round(div(a.spend || 0, a.registrations || 0), 1); else v = a[m] || 0; return { period: k, value: v }; });
    if (o.cumulative) { let s = 0; pts = pts.map(p => ({ period: p.period, value: (s += (p.value || 0)) })); }
    return { metric: m, granularity: o.granularity, campaign_id: o.campaign_id || 'all', as_of: day, points: pts, note: (['impressions', 'clicks', 'sessions', 'reported_reach_summed', 'reg_starts_anon'].includes(m) ? 'Anonymous platform event counts – not distinct people.' : undefined) };
  };

  // ---------- funnel diagnosis ----------
  E.diagnose = function (ix, snap) {
    const post = snap.phase === 'post_event';
    const stages = [
      { key: 'ctr', label: 'CTR', f: r => div(r.clicks, r.impressions) },
      { key: 'start', label: 'Session→form start', f: r => div(r.reg_starts_anon, r.sessions) },
      { key: 'id_reg', label: 'Identified→reg', f: r => div(r.registered, r.identified) },
      { key: 'keep', label: 'Not cancelled', f: r => div(r.registered - r.cancelled, r.registered) },
      ...(post ? [{ key: 'show', label: 'Reg→verified visit', f: r => div(r.visitors, r.registered) }] : [])
    ];
    const live = snap.campaigns.filter(r => r.registered > 0 || r.spend > 0);
    const med = {}; for (const s of stages) med[s.key] = median(live.map(s.f));
    const out = live.map(r => {
      const st = stages.map(s => { const v = s.f(r); return { stage: s.label, rate_pct: round(100 * v, 1), portfolio_median_pct: round(100 * med[s.key], 1), index_vs_median: (v != null && med[s.key]) ? round(v / med[s.key], 2) : null }; });
      const worst = st.filter(x => x.index_vs_median != null).sort((a, b) => a.index_vs_median - b.index_vs_median)[0];
      return { campaign_id: r.campaign_id, campaign_name: r.campaign_name, sample_size_registrations: r.registered, stages: st, bottleneck: worst && worst.index_vs_median < 0.9 ? worst.stage : 'no stage below 90% of portfolio median', bottleneck_index: worst ? worst.index_vs_median : null };
    });
    // portfolio-level leak
    const t = snap.totals; const leaks = [];
    leaks.push({ stage: 'Identified but never registered', people: t.identified_external_people - t.registered_people - t.walkin_identified, note: 'excludes walk-in identities' });
    leaks.push({ stage: 'Registered, then cancelled', people: t.cancelled });
    leaks.push({ stage: 'Registered, waitlisted (latest status)', people: t.waitlisted });
    leaks.push({ stage: 'Registered, still only "interested" (never confirmed)', people: t.interested });
    if (post) leaks.push({ stage: 'Confirmed but no verified check-in (no-show)', people: Math.max(0, t.registered_people - t.cancelled - t.registered_visitors - t.waitlisted - t.interested) });
    return { as_of: snap.as_of, phase: snap.phase, by_campaign: out, portfolio_leaks: leaks.sort((a, b) => b.people - a.people), method: 'Each stage rate is compared with the median across campaigns; the lowest index (<0.9) is flagged as the bottleneck. Small samples (<50 registrations) should be treated as weak evidence.' };
  };

  // ---------- decision rules (scale / fix / cap / stop) ----------
  E.DEFAULT_RULES = { scale_max_cost_per_visitor: 90, stop_min_cost_per_visitor: 250, scale_max_cost_per_reg: 80, stop_min_cost_per_reg: 180, min_show_rate_pct: 60, max_cancel_pct: 10, fatigue_ctr_drop_pct: 30, min_sample_regs: 50, min_days_running: 21 };
  E.SUPPLY_CHANNELS = ['college_partners', 'ambassadors', 'referrals', 'community'];
  E.decisionBasis = r => (r.decision_basis || (E.SUPPLY_CHANNELS.includes(r.channel) ? 'supply' : 'spend'));
  E.recommend = function (ix, snap, rules) {
    const R = Object.assign({}, E.DEFAULT_RULES, rules || {}); const post = snap.phase === 'post_event'; const out = [];
    for (const r of snap.campaigns) {
      if (!r.registered && !r.spend) continue;
      const ev = []; let action = 'HOLD', why = [];
      const cpv = r.cost_per_visitor, cpr = r.cost_per_reg;
      const lowSample = r.registered < R.min_sample_regs;
      if (post && cpv != null) {
        ev.push(`cost per verified visitor ₹${cpv}`, `registered→visit ${r.reg_to_visit_pct}%`, `spend share ${r.spend_share_pct}% vs visitor share ${r.visitor_share_pct}%`);
        if (cpv <= R.scale_max_cost_per_visitor && r.reg_to_visit_pct >= R.min_show_rate_pct) { action = 'SCALE'; why.push(`₹/visitor ≤ ₹${R.scale_max_cost_per_visitor} and show rate ≥ ${R.min_show_rate_pct}%`); }
        else if (cpv >= R.stop_min_cost_per_visitor) { action = 'STOP / CAP'; why.push(`₹/visitor ≥ ₹${R.stop_min_cost_per_visitor}`); }
        else if (r.reg_to_visit_pct < R.min_show_rate_pct) { action = 'FIX'; why.push(`show rate below ${R.min_show_rate_pct}% – attendance, not acquisition, is the problem`); }
      } else if (post) {
        /* post-event but no visitors attributed: keep HOLD */
      } else if (lowSample || (r.active_days || 0) < R.min_days_running) {
        action = 'HOLD'; why.push(`too early to judge: ${r.registered} registrations over ${r.active_days || 0} active days (need ≥ ${R.min_sample_regs} and ≥ ${R.min_days_running} days; spend posts ahead of sign-ups)`);
      } else {
        if (cpr != null) {
          ev.push(`cost per registration ₹${cpr} (last 14 days ₹${r.last14.cost_per_reg ?? '–'})`, `identified→registered ${r.id_to_reg_pct}%`, `cancellations ${r.cancel_pct}%`);
          if (cpr <= R.scale_max_cost_per_reg && r.cancel_pct <= R.max_cancel_pct) { action = 'SCALE'; why.push(`₹/registration ≤ ₹${R.scale_max_cost_per_reg} and cancellations ≤ ${R.max_cancel_pct}%`); }
          else if (cpr >= R.stop_min_cost_per_reg) { action = 'STOP / CAP'; why.push(`₹/registration ≥ ₹${R.stop_min_cost_per_reg}`); }
        }
        if (action === 'STOP / CAP' && E.decisionBasis(r) === 'supply') { action = 'FIX'; why.push('supply-driven channel (partners/people, not media): sign-ups arrive in lumps as partners activate, so check active partners and per-partner yield before cutting'); }
        if (r.cancel_pct != null && r.cancel_pct > R.max_cancel_pct) { if (action === 'HOLD' || action === 'SCALE') action = 'FIX'; why.push(`cancellations ${r.cancel_pct}% > ${R.max_cancel_pct}% (expect weak show-up)`); }
        const fatigue = r.ctr_trend_pct != null && r.ctr_trend_pct <= -R.fatigue_ctr_drop_pct && r.regs_trend_pct != null && r.regs_trend_pct <= -25 && r.prev14.registrations >= 20;
        if (fatigue) { ev.push(`CTR ${r.prev14.ctr_pct}% → ${r.last14.ctr_pct}% and registrations ${r.prev14.registrations} → ${r.last14.registrations} (last 14 days vs prior 14)`); if (action !== 'STOP / CAP') action = action === 'SCALE' ? 'SCALE (watch fatigue)' : 'FIX'; why.push('creative/audience fatigue: CTR and registrations both falling'); }
      }
      if (post && r.cancel_pct != null && r.cancel_pct > R.max_cancel_pct) { if (action === 'HOLD' || action === 'SCALE') action = 'FIX'; why.push(`cancellations ${r.cancel_pct}% > ${R.max_cancel_pct}%`); }
      out.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, decision_basis: E.decisionBasis(r), action, reasons: why.length ? why : ['inside all thresholds – keep running and monitor'], evidence: ev, confidence: lowSample ? 'low (small sample)' : (post ? 'high (observed attendance)' : 'medium (pre-event: show-up not yet observed)'), owner: r.owner_name, status: r.status });
    }
    const order = { 'SCALE': 0, 'SCALE (watch fatigue)': 1, 'FIX': 2, 'STOP / CAP': 3, 'HOLD': 4 };
    out.sort((a, b) => order[a.action] - order[b.action]);
    return { as_of: snap.as_of, rules: R, basis: post ? 'observed verified attendance' : 'pre-event proxies (registrations, cancellations); attendance not yet observable', recommendations: out };
  };

  // ---------- budget reallocation simulator ----------
  E.simulateReallocation = function (ix, snap, opt, settings) {
    const s = Object.assign({ assumed_show_rate: 0.72, diminishing_returns: 0.5 }, settings || {});
    const A = snap.campaigns.find(c => c.campaign_id === opt.from_campaign_id), B = snap.campaigns.find(c => c.campaign_id === opt.to_campaign_id);
    if (!A || !B) return { error: 'Unknown campaign id. Valid ids: ' + snap.campaigns.map(c => c.campaign_id + ' (' + c.campaign_name + ')').join(', ') };
    const amt = Math.abs(Number(opt.amount_inr) || 0);
    if (amt > A.spend && snap.phase === 'post_event') { /* allowed as a hypothetical */ }
    const showOf = c => (c.reg_to_visit_pct != null ? c.reg_to_visit_pct / 100 : s.assumed_show_rate);
    const marg = c => (c.last14.cost_per_reg != null && c.last14.registrations >= 15 ? c.last14.cost_per_reg : c.cost_per_reg);
    const cprA = marg(A), cprB = marg(B);
    if (!cprA || !cprB) return { error: 'Not enough spend/registration history to estimate marginal cost for one of the campaigns.' };
    const weeksB = Math.max(1, (B.active_days || 28) / 7); const baseB = Math.max(B.spend / weeksB * 4, 1); // ~4 weeks of the campaign's average spend = reference scale
    const cprBEff = cprB * (1 + s.diminishing_returns * amt / baseB);
    const lostRegs = amt / cprA, gainedRegs = amt / cprBEff;
    const dV = gainedRegs * showOf(B) - lostRegs * showOf(A);
    return {
      move_inr: amt, from: A.campaign_name, to: B.campaign_name,
      from_marginal_cost_per_reg: round(cprA, 1), to_marginal_cost_per_reg_before: round(cprB, 1), to_effective_cost_per_reg_after_scaling: round(cprBEff, 1),
      registrations_lost: Math.round(lostRegs), registrations_gained: Math.round(gainedRegs),
      show_rates_used: { [A.campaign_name]: round(showOf(A), 3), [B.campaign_name]: round(showOf(B), 3) },
      net_change_registrations: Math.round(gainedRegs - lostRegs), net_change_visitors: Math.round(dV),
      verdict: dV > 0 ? 'Reallocation is expected to ADD visitors' : 'Reallocation is expected to REDUCE visitors',
      assumptions: [
        'Marginal cost per registration = last-14-day cost/registration when ≥15 recent registrations, else season average (observed).',
        `Receiving campaign gets more expensive as it scales: effective cost × (1 + ${s.diminishing_returns} × moved ₹ / ~4 weeks of its spend) – an ASSUMPTION.`,
        snap.phase === 'post_event' ? 'Show rates are observed reg→visit rates.' : `Show rate assumed ${s.assumed_show_rate} (not yet observable pre-event).`,
        'Supply limits (number of clubs, ambassadors, referrers) are not modelled here and can cap the gain.'
      ]
    };
  };

  // ---------- generic query over cleaned tables ----------
  E.queryTables = function (ix, asOf, extra) {
    const cut = cutoffOf(asOf); const T = ix.T;
    const regBy = new Map(); for (const r of T.registrations) if (r.registered_at <= cut && !regBy.has(r.person_id)) regBy.set(r.person_id, r);
    const vis = new Set(); for (const c of T.checkins) if (c.occurred_at <= cut && c.result === 'admitted' && c.verification === 'verified') vis.add(c.person_id);
    const cn = id => E.campaignName(ix, id);
    return {
      people: () => T.people.filter(p => p.first_seen_at <= cut).map(p => { const r = regBy.get(p.person_id); return { ...p, campaign_name: cn(p.first_campaign_id), owner_name: E.ownerName(ix, p.owner_id), has_registration: !!r, latest_status: r ? latestStatus(ix, r.registration_id, cut) : null, verified_visit: vis.has(p.person_id) }; }),
      registrations: () => T.registrations.filter(r => r.registered_at <= cut).map(r => ({ ...r, person_name: (ix.person.get(r.person_id) || {}).person_name, person_type: ix.ptype(r.person_id), campaign_name: cn(r.campaign_id), owner_name: E.ownerName(ix, r.owner_id), latest_status: latestStatus(ix, r.registration_id, cut), verified_visit: vis.has(r.person_id) })),
      registration_history: () => T.registration_history.filter(h => h.effective_at <= cut).map(h => ({ ...h, person_type: ix.ptype(h.person_id), campaign_name: cn(h.campaign_id) })),
      interactions: () => T.interactions.filter(i => i.occurred_at <= cut).map(i => ({ ...i, person_name: (ix.person.get(i.person_id) || {}).person_name, person_type: ix.ptype(i.person_id), campaign_name: cn(i.campaign_id), owner_name: E.ownerName(ix, i.owner_id) })),
      checkins: () => T.checkins.filter(c => c.occurred_at <= cut).map(c => ({ ...c, person_name: (ix.person.get(c.person_id) || {}).person_name, person_type: ix.ptype(c.person_id), campaign_name: cn(c.campaign_id), is_verified_admission: c.result === 'admitted' && c.verification === 'verified', check_in_date: c.occurred_at.slice(0, 10) })),
      daily_marketing: () => T.daily_marketing.filter(d => d.activity_date <= asOf.slice(0, 10)).map(d => ({ ...d, campaign_name: cn(d.campaign_id), owner_name: E.ownerName(ix, d.owner_id), week_start: weekStart(d.activity_date) })),
      campaigns: () => T.campaigns.map(c => ({ ...c, owner_name: E.ownerName(ix, c.owner_id) })),
      targets: () => ix.targets.slice(),
      ...(extra || {})
    };
  };
  const OPS = {
    eq: (a, b) => a == b || (typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()), neq: (a, b) => !(a == b), gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
    in: (a, b) => (Array.isArray(b) ? b : [b]).some(x => x == a || (typeof a === 'string' && typeof x === 'string' && a.toLowerCase() === x.toLowerCase())), contains: (a, b) => String(a ?? '').toLowerCase().includes(String(b).toLowerCase()),
    is_null: a => a == null || a === '', not_null: a => !(a == null || a === '')
  };
  E.query = function (ix, asOf, q, extraTables) {
    const tables = E.queryTables(ix, asOf, extraTables);
    if (!tables[q.table]) return { error: 'Unknown table "' + q.table + '". Available: ' + Object.keys(tables).join(', ') };
    let rows = tables[q.table]();
    const fields = rows.length ? Object.keys(rows[0]) : [];
    const coerce = v => (v === 'true' ? true : v === 'false' ? false : v === 'null' ? null : v);
    for (const f0 of q.filters || []) {
      const f = Object.assign({}, f0); f.value = Array.isArray(f.values) && f.values.length ? f.values.map(coerce) : coerce(f.value);
      if (f.op === 'in' && !Array.isArray(f.value)) f.value = String(f.value).split(',').map(x => coerce(x.trim()));
      if (!OPS[f.op]) return { error: 'Unknown op ' + f.op + '. Use one of ' + Object.keys(OPS).join(', ') };
      if (rows.length && !(f.field in rows[0])) return { error: 'Unknown field "' + f.field + '" in ' + q.table + '. Fields: ' + fields.join(', ') };
      rows = rows.filter(r => OPS[f.op](r[f.field], f.value));
    }
    const agg = q.aggregate || 'count'; const gb = (q.group_by || []).slice(0, 2);
    for (const g of gb) if (rows.length && !(g in rows[0])) return { error: 'Unknown group_by field "' + g + '". Fields: ' + fields.join(', ') };
    if ((agg !== 'count' && agg !== 'list') && !q.field) return { error: 'aggregate "' + agg + '" needs a field' };
    const reduce = rs => {
      if (agg === 'count') return rs.length;
      const vals = rs.map(r => r[q.field]);
      if (agg === 'count_distinct') return new Set(vals.filter(v => v != null)).size;
      const nums = vals.map(Number).filter(v => isFinite(v));
      if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
      if (agg === 'avg') return nums.length ? round(nums.reduce((a, b) => a + b, 0) / nums.length, 3) : null;
      if (agg === 'min') return vals.filter(v => v != null).sort()[0] ?? null;
      if (agg === 'max') return vals.filter(v => v != null).sort().slice(-1)[0] ?? null;
      return null;
    };
    const limit = Math.min(q.limit || 50, 200);
    if (agg === 'list') {
      const cols = q.columns && q.columns.length ? q.columns : fields.slice(0, 8);
      let rs = rows; if (q.sort_by) rs = rs.slice().sort((a, b) => (a[q.sort_by] < b[q.sort_by] ? 1 : -1) * (q.sort_dir === 'asc' ? -1 : 1));
      return { table: q.table, as_of: asOf, matched_rows: rows.length, rows: rs.slice(0, limit).map(r => Object.fromEntries(cols.map(c => [c, r[c]]))), truncated: rows.length > limit };
    }
    if (!gb.length) return { table: q.table, as_of: asOf, aggregate: agg, field: q.field || null, matched_rows: rows.length, value: reduce(rows) };
    const groups = new Map();
    for (const r of rows) { const k = gb.map(g => r[g]).join(' | '); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    let res = [...groups.entries()].map(([k, rs]) => ({ group: Object.fromEntries(gb.map((g, i) => [g, rs[0][g]])), value: reduce(rs), rows: rs.length }));
    res.sort((a, b) => (q.sort_dir === 'asc' ? 1 : -1) * ((a.value > b.value) - (a.value < b.value)));
    return { table: q.table, as_of: asOf, aggregate: agg, field: q.field || null, group_by: gb, matched_rows: rows.length, groups: res.slice(0, limit), truncated: res.length > limit };
  };

  // ---------- safe calculator ----------
  E.calculate = function (expr) {
    const s = String(expr);
    if (!/^[0-9+\-*/().,%\s^a-z_]*$/i.test(s)) return { error: 'Only numbers, + - * / ^ ( ) % and the functions round, min, max, abs, sqrt, pow are allowed.' };
    const allowed = { round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow };
    const words = s.match(/[a-z_]+/gi) || []; for (const w of words) if (!(w in allowed)) return { error: 'Function "' + w + '" not allowed.' };
    try { const f = new Function(...Object.keys(allowed), '"use strict"; return (' + s.replace(/\^/g, '**').replace(/(\d+(?:\.\d+)?)%/g, '($1/100)') + ');'); const v = f(...Object.values(allowed)); if (typeof v !== 'number' || !isFinite(v)) return { error: 'Result is not a finite number' }; return { expression: s, result: Math.round(v * 1e6) / 1e6 }; }
    catch (e) { return { error: 'Could not evaluate: ' + e.message }; }
  };

  // ---------- 2027 Delhi plan model (same maths as the slide/README) ----------
  E.PLAN_DEFAULTS = (function () {
    const base = { budget: 600000, k: 1.15, k_cre: 1.0, clubs_spend: 240000, clubs_cpr: 31000 / 450 * 1.15, clubs_n: 110, clubs_yield: 26, amb_spend: 100000, amb_n: 70, amb_yield: 18, amb_show_fix: 0, cre_spend: 40000, cre_show_fix: 0, paid_spend: 40000, comm_spend: 20000, comm_cap: 350, org_spend: 20000, org_mult: 1.0, ref_rate: 0.20, ref_spend: 50000, noshow_recovery: 0.15, showup_spend: 40000, walkin_mult: 1.0, day_cap: 6000, both_days: 725 / 2050, id_to_reg: 2800 / 3625, scale_haircut: 0.03 };
    const stretch = Object.assign({}, base, { clubs_spend: 290000, clubs_cpr: 15750 / 318, clubs_n: 150, clubs_yield: 32, k: 1.0, amb_n: 90, amb_yield: 22, amb_show_fix: 0.05, cre_show_fix: 0.10, ref_rate: 0.32, org_mult: 1.3, comm_cap: 450, noshow_recovery: 0.35, walkin_mult: 1.5, both_days: 0.20, scale_haircut: 0 });
    return { base, stretch };
  })();
  E.PLAN_HIST = { clubs: [31000 / 450, 385 / 450], referrals: [19000 / 350, 275 / 350], ambassadors: [42000 / 520, 390 / 520], creators: [59000 / 350, 175 / 350], paid: [93000 / 680, 340 / 680], organic: [14000 / 250, 195 / 250], community: [16000 / 200, 165 / 200] };
  E.planModel = function (scenario, overrides) {
    const s = Object.assign({}, E.PLAN_DEFAULTS[scenario || 'base'] || E.PLAN_DEFAULTS.base, overrides || {}); const H = E.PLAN_HIST; const r = s.noshow_recovery;
    const show = (b, extra = 0) => round(Math.min(b + (1 - b) * r + extra, 0.93), 3);
    const out = {};
    const ch = (name, spend, cpr, supply, extra) => { const sh = H[name][1]; const money = spend / cpr; const regs = supply == null ? money : Math.min(money, supply); const o = { spend, cost_per_reg: round(cpr, 1), budget_limit_regs: Math.round(money), supply_limit_regs: supply ?? null, regs: Math.round(regs), binding: (supply == null || money <= supply) ? 'budget' : 'supply', show: show(sh, extra || 0) }; o.visitors = Math.round(o.regs * o.show); return o; };
    out['B1 Club Captains'] = ch('clubs', s.clubs_spend, s.clubs_cpr, s.clubs_n * s.clubs_yield, -s.scale_haircut);
    out['B3 Ambassadors 2.0'] = ch('ambassadors', s.amb_spend, H.ambassadors[0] * s.k, s.amb_n * s.amb_yield, s.amb_show_fix - s.scale_haircut);
    out['B5 Pay-per-attendee creators'] = ch('creators', s.cre_spend, H.creators[0] * s.k_cre, null, s.cre_show_fix);
    out['Paid social (retargeting only)'] = ch('paid', s.paid_spend, H.paid[0], null, 0);
    out['Community groups'] = ch('community', s.comm_spend, H.community[0] * s.k, s.comm_cap, 0);
    const nonorg = Object.values(out).reduce((a, v) => a + v.regs, 0);
    const org = Math.round(nonorg * (250 / 2550) * s.org_mult); const os = show(H.organic[1]);
    out['Organic search'] = { spend: s.org_spend, regs: org, binding: 'awareness-driven', show: os, visitors: Math.round(org * os) };
    const nonref = Object.values(out).reduce((a, v) => a + v.regs, 0); const ref = Math.round(nonref * s.ref_rate); const rs = show(H.referrals[1]);
    out['B2 Squad Referrals'] = { spend: s.ref_spend, regs: ref, binding: 'referral rate ' + s.ref_rate, show: rs, cost_per_reg: round(s.ref_spend / ref, 1), visitors: Math.round(ref * rs) };
    const regs = Object.values(out).reduce((a, v) => a + v.regs, 0), vis = Object.values(out).reduce((a, v) => a + v.visitors, 0);
    const walk = Math.round(vis * (125 / 2050) / (1 - 125 / 2050) * s.walkin_mult); const demand = vis + walk;
    const dvpu = 1 + s.both_days; const capU = Math.round(2 * s.day_cap / dvpu); const fin = Math.min(demand, capU);
    const spend = Object.values(out).reduce((a, v) => a + v.spend, 0) + s.showup_spend;
    return { scenario: scenario || 'base', channels: out, registrations: regs, registered_visitors: vis, walkins: walk, demand_unique: demand, capacity_unique: capU, unique_visitors: fin, capacity_binding: demand > capU, blended_show: round(vis / regs, 3), spend, reserve: s.budget - spend, cost_per_visitor: round(spend / fin, 1), identified_needed: Math.round(regs / s.id_to_reg), inputs: s, note: 'Planning model for the proposed Delhi 2027 festival. Channel costs and show rates are anchored on CampusFest 2025 data; supply sizes, scale penalties, referral rate and no-show recovery are ASSUMPTIONS.' };
  };

  // ---------- data dictionary + known gaps (used by the copilot to refuse unsupported questions) ----------
  E.DICTIONARY = {
    tables: {
      campaigns: 'campaign_id, campaign_name, channel, target_audience, objective, owner_id/owner_name, planned_start_at, planned_end_at + app fields: status, planned_budget_inr (SIMULATED plan allocation, not in source), notes',
      daily_marketing: 'activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform – anonymous counts, NOT people',
      people: 'person_id, person_name, person_type (external/internal/staff/test), first_seen_at, first_touch_source (campaign/walk_in/internal_registration/event_access), first_campaign_id',
      interactions: 'identified actions: page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent/opened/clicked, opted_out',
      registrations: 'registration_id, person_id, campaign_id (recorded acquisition source), registered_at',
      registration_history: 'full-state status versions: interested, confirmed, cancelled, waitlisted (use latest ≤ cutoff)',
      checkins: 'event_id, person_id, registration_id, campaign_id (empty = unattributed walk-in), occurred_at, result (admitted/denied/pending), verification (verified/unverified), source (scanner/manual)',
      targets: 'versioned goals: identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr',
      tasks: 'app records: task_id, title, owner, due_date, status, priority, campaign_id',
      changelog: 'app audit log of every edit'
    },
    definitions: {
      identified_external_people: 'distinct people with person_type=external and first_seen_at ≤ cutoff (attributed to first_campaign_id)',
      registrations: 'distinct external people with a registration created ≤ cutoff (any status), attributed to the registration campaign',
      active_registrations: 'registrations whose latest status ≤ cutoff is interested, confirmed or waitlisted',
      verified_unique_visitors: 'distinct external people with ≥1 check-in that is admitted AND verified ≤ cutoff (denied/pending/unverified and internal/staff/test excluded)',
      cost_per_visitor: 'campaign spend ÷ verified visitors attributed to the campaign (only after the event)',
      reported_reach: 'platform daily reach; summing across days does NOT give unique people'
    },
    cannot_answer: [
      'Demographics (age, gender, college, city, year of study) – not in the data',
      'Unique reach / unique audience size – only daily platform reach is supplied',
      'Causal or incremental impact of a campaign (no holdout/control groups); attribution is recorded source only',
      'Revenue, ticket prices, sponsor money (attendee dataset has no revenue fields)',
      'Why a person cancelled/no-showed – no reason codes',
      'Time spent at venue / exits – only admissions are recorded',
      'Actual 2027 Delhi results – the Plan tab is a forecast model, not data'
    ]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.Engine = E;
})(typeof window !== 'undefined' ? window : globalThis);
