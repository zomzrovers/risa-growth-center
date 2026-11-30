/* Growth Center UI. Views: Overview | Campaigns | Diagnose & Decide | Tasks | Plan 2027 | Data & Settings | Copilot drawer */
(function () {
  'use strict';
  const S = window.Store, E = window.Engine, C = window.Charts, A = window.Copilot;
  const esc = C.esc, fmt = C.fmt;
  const inr = v => (v == null || !isFinite(v) ? '–' : (v < 0 ? '−₹' : '₹') + Math.abs(Math.round(v)).toLocaleString('en-IN'));
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '–' : (+v).toFixed(d) + '%');
  const $ = s => document.querySelector(s);
  const ui = { view: (location.hash || '#overview').slice(1), sel: null, sortKey: 'spend', sortDir: -1, dataTable: 'daily_marketing', dataSearch: '', dataPage: 0, editDaily: null, taskFilter: { owner: '', campaign: '', overdue: false }, sim: { from: 'C02', to: 'C04', amount: 20000, as_of: null }, chatOpen: false };
  const STATUS_PILL = { active: 'info', scaled: 'good', paused: 'warn', stopped: 'bad' };
  const ACTION_PILL = a => (a.startsWith('SCALE') ? 'good' : a === 'FIX' ? 'warn' : a.startsWith('STOP') ? 'bad' : '');
  const ACTION_CLS = a => (a.startsWith('SCALE') ? 'SCALE' : a === 'FIX' ? 'FIX' : a.startsWith('STOP') ? 'STOP' : 'HOLD');
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); }

  // ---------------- shell ----------------
  function shell() {
    const ev = S.ix.event;
    document.body.innerHTML = `
    <header class="top">
      <div class="brand"><div class="logo">◆</div><div>Growth Center<small>CampusFest | attendee growth</small></div></div>
      <nav class="tabs">${[['overview', 'Overview'], ['campaigns', 'Campaigns'], ['decide', 'Diagnose & Decide'], ['tasks', 'Tasks'], ['plan', 'Plan 2027 (Delhi)'], ['data', 'Data & Settings']].map(([k, l]) => `<button data-act="nav" data-v="${k}" class="${ui.view === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
      <div class="spacer"></div>
      <div class="asof"><label for="asof">As of</label><input id="asof" type="date" min="${ev.history_start}" max="${ev.history_end}" value="${S.state.as_of}">
        <span class="presets">${[['2025-02-15', 'Early'], ['2025-03-15', 'Mid'], ['2025-04-11', 'Eve of fest'], [ev.history_end, 'Final']].map(([d, l]) => `<button data-act="asof" data-v="${d}" title="${d}">${l}</button>`).join(' ')}</span>
        <span class="saved" id="saved"></span></div>
      <button class="btn primary sm" data-act="chat" id="chatbtn">✦ Copilot</button>
    </header>
    <main id="main"></main>
    <aside id="chat" aria-label="AI copilot"></aside>
    <button class="btn primary fab" data-act="chat">✦ Ask the Copilot</button>
    <div id="toast" class="toast"></div><div id="modal"></div>`;
    $('#asof').addEventListener('change', e => { if (e.target.value) S.setAsOf(e.target.value); });
    if (ui.chatOpen) document.body.classList.add('chat-open');
  }
  function render() {
    document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === ui.view));
    $('#asof').value = S.state.as_of;
    const v = { overview: vOverview, campaigns: vCampaigns, decide: vDecide, tasks: vTasks, plan: vPlan, data: vData }[ui.view] || vOverview;
    $('#main').innerHTML = v();
    afterRender();
  }

  // ---------------- overview ----------------
  function pace(snap) {
    const starts = S.state.dataset.campaigns.map(c => c.planned_start_at).filter(Boolean).sort();
    const s0 = (starts[0] || snap.event.history_start).slice(0, 10), e0 = snap.event.event_starts_at.slice(0, 10);
    const tot = E.daysBetween(s0, e0), el = E.daysBetween(s0, snap.as_of) + 1;
    return Math.max(0, Math.min(100, 100 * el / tot));
  }
  function kpi(label, actual, goal, unit, o = {}) {
    const p = goal ? 100 * actual / goal : null;
    return `<div class="card kpi"><div class="label"><span>${label}</span>${o.badge || ''}</div><div class="value">${unit === '₹' ? inr(actual) : fmt(actual)}</div>
      ${goal != null ? C.meter(p, { pace: o.pace }) + `<div class="goal">${pct(p)} of ${o.goalLabel || 'goal'} ${unit === '₹' ? inr(goal) : fmt(goal)}${o.extra ? ' | ' + o.extra : ''}</div>` : `<div class="goal">${o.extra || ''}</div>`}</div>`;
  }
  function insights(snap) {
    const out = []; const t = snap.totals; const post = snap.phase === 'post_event';
    const vt = snap.vs_target;
    if (vt) {
      if (post) out.push(`<b>${vt.unique_external_visitors.pct >= 100 ? 'Hit' : 'Missed'} the visitor goal:</b> ${fmt(t.verified_unique_visitors)} verified unique visitors vs ${fmt(vt.unique_external_visitors.goal)} (${pct(vt.unique_external_visitors.pct)}), with ${inr(vt.marketing_spend.remaining)} of budget unspent.`);
      else if (snap.projection) out.push(`<b>Projection:</b> at the last ${snap.projection.runrate_window_days}-day run-rate we reach ~${fmt(snap.projection.registrations_at_event)} registrations (goal ${fmt(vt.registrations.goal)}) and ~${fmt(snap.projection.unique_visitors)} visitors (goal ${fmt(vt.unique_external_visitors.goal)}). Needed: ${fmt(snap.projection.required_regs_per_day_for_goal)} regs/day vs ${fmt(snap.projection.registrations_per_day_recent)} now. <span class="muted">(show-up ${snap.projection.assumptions.assumed_show_rate * 100}% is an assumption)</span>`);
    }
    const d = E.diagnose(S.ix, snap); const leak = d.portfolio_leaks[0];
    if (leak && leak.people) out.push(`<b>Biggest leak:</b> ${esc(leak.stage)} — ${fmt(leak.people)} people.`);
    const live = snap.campaigns.filter(c => c.registered >= 20);
    const key = post ? 'cost_per_visitor' : 'cost_per_reg';
    const srt = live.filter(c => c[key] != null).sort((a, b) => a[key] - b[key]);
    if (srt.length >= 2) out.push(`<b>Efficiency spread:</b> ${esc(srt[0].campaign_name)} ${inr(srt[0][key])} vs ${esc(srt[srt.length - 1].campaign_name)} ${inr(srt[srt.length - 1][key])} per ${post ? 'verified visitor' : 'registration'} — a ${(srt[srt.length - 1][key] / srt[0][key]).toFixed(1)}× gap.`);
    if (post) { const mis = live.slice().sort((a, b) => (b.spend_share_pct - b.visitor_share_pct) - (a.spend_share_pct - a.visitor_share_pct))[0]; if (mis) out.push(`<b>Misallocation:</b> ${esc(mis.campaign_name)} took ${pct(mis.spend_share_pct)} of spend but delivered ${pct(mis.visitor_share_pct)} of visitors.`); }
    const fat = snap.campaigns.filter(c => !post && c.ctr_trend_pct != null && c.ctr_trend_pct <= -S.state.rules.fatigue_ctr_drop_pct && c.regs_trend_pct != null && c.regs_trend_pct <= -25 && c.prev14.registrations >= 20);
    if (fat.length) out.push(`<b>Fatigue signal:</b> ${fat.map(c => esc(c.campaign_name) + ': CTR ' + c.prev14.ctr_pct + '% → ' + c.last14.ctr_pct + '%, registrations ' + c.prev14.registrations + ' → ' + c.last14.registrations + ' (last 14d vs prior)').join('; ')}.`);
    const od = S.taskView().filter(x => x.overdue); if (od.length) out.push(`<b>${od.length} overdue task${od.length > 1 ? 's' : ''}</b> as of ${snap.as_of}: ${od.slice(0, 3).map(x => esc(x.title)).join('; ')}.`);
    out.push(`<span class="muted">Data hygiene: ${S.ix.quality.checkins.duplicate_ids_removed + S.ix.quality.registration_history.duplicate_ids_removed + S.ix.quality.daily_marketing.duplicate_ids_removed} duplicate import rows removed; ${t.non_external_admissions_excluded} internal/staff/test and ${t.denied_or_pending_excluded} denied/pending check-ins excluded.</span>`);
    return out;
  }
  function vOverview() {
    const snap = S.snap(); const t = snap.totals, vt = snap.vs_target; const post = snap.phase === 'post_event'; const pc = post ? null : pace(snap);
    const phasePill = { pre_event: '<span class="pill info">Pre-event</span>', during_event: '<span class="pill warn">Event live</span>', post_event: '<span class="pill good">Post-event | actuals</span>' }[snap.phase] || '';
    let banner = '';
    if (snap.phase === 'pre_event' && snap.projection) { const p = snap.projection; const g = p.gap_to_goal; banner = `<div class="banner ${g && g.unique_visitors < 0 ? 'warn' : 'good'}"><div>🎯</div><div><b>Projected at event (${E.daysBetween(snap.as_of, snap.event.event_starts_at)} days to go):</b> ~${fmt(p.unique_visitors)} verified visitors ${g ? `(${g.unique_visitors >= 0 ? '+' : ''}${fmt(g.unique_visitors)} vs goal)` : ''}, ~${fmt(p.registrations_at_event)} registrations, spend ~${inr(p.spend_at_event)}. <span class="muted">Run-rate of last ${p.runrate_window_days} days; show-up ${Math.round(p.assumptions.assumed_show_rate * 100)}% and walk-in ${Math.round(p.assumptions.assumed_walkin_share * 100)}% are editable assumptions (Data & Settings).</span></div></div>`; }
    else if (post) banner = `<div class="banner info"><div>✅</div><div><b>Event finished.</b> All attendance figures are observed verified check-ins (admitted + verified, external people only, de-duplicated). ${t.both_days_visitors ? fmt(t.both_days_visitors) + ' visitors came on both days.' : ''}</div></div>`;
    else if (snap.phase === 'during_event') banner = `<div class="banner warn"><div>⏱️</div><div><b>Event in progress</b> — attendance so far is partial.</div></div>`;
    const anon = [['Impressions', t.impressions], ['Clicks', t.clicks, 'CTR ' + pct(t.ctr_pct, 2)], ['Landing sessions', t.sessions], ['Form starts', t.reg_starts_anon]];
    const funnel = [
      { label: 'Identified people', value: t.identified_external_people, note: 'distinct external' }, { label: 'Registered', value: t.registered_people, note: 'distinct people' },
      { label: 'Not cancelled', value: t.registered_people - t.cancelled, note: 'latest status ≤ date' }, { label: 'Verified visitors', value: t.verified_unique_visitors, note: post ? 'admitted + verified' : 'event not started' }
    ];
    const cum = E.series(S.ix, { metric: 'registrations', granularity: 'week', cumulative: true, as_of: snap.as_of });
    const cumI = E.series(S.ix, { metric: 'identified', granularity: 'week', cumulative: true, as_of: snap.as_of });
    const ins = insights(snap);
    const shareRows = snap.campaigns.filter(c => c.spend || c.registered).map(c => ({ label: c.campaign_name, a: c.spend_share_pct, b: post ? c.visitor_share_pct : c.reg_share_pct }));
    return `<div class="row between"><div><h1>CampusFest 2025 command center</h1><div class="sub">As of end of ${snap.as_of} (IST) | ${phasePill} | targets: <b>${esc(snap.target_version || 'none yet')}</b> | ${esc(S.state.dataset_label)}${S.state.dataset_modified ? ' <span class="pill warn">edited</span>' : ''}</div></div>
      <div class="row"><button class="btn" data-act="ask" data-q="Give me a 5-bullet status briefing for ${snap.as_of}: where we stand vs goals, biggest risk, and the top 2 actions.">✦ Brief me</button></div></div>
      <div class="sec">${banner}</div>
      <div class="grid g4 sec">
        ${kpi('Verified unique visitors', t.verified_unique_visitors, vt && vt.unique_external_visitors.goal, '', { extra: post ? `${fmt(t.verified_admissions)} admissions` : (snap.projection && snap.projection.unique_visitors ? 'projected ~' + fmt(snap.projection.unique_visitors) + ' (assumption-based)' : 'attendance starts ' + snap.event.event_starts_at.slice(0, 10)), badge: '<span class="tag">north star</span>' })}
        ${kpi('Registrations (people)', t.registered_people, vt && vt.registrations.goal, '', { pace: pc, extra: `${fmt(t.active_registrations)} active | ${fmt(t.cancelled)} cancelled` })}
        ${kpi('Identified external people', t.identified_external_people, vt && vt.identified_external_people.goal, '', { pace: pc })}
        ${kpi('Marketing spend', t.spend, vt && vt.marketing_spend.budget, '₹', { pace: pc, goalLabel: 'budget', extra: post ? inr(t.cost_per_visitor) + ' / visitor' : inr(t.cost_per_reg) + ' / registration' })}
      </div>
      ${pc != null ? `<div class="note">Black tick on the bars = expected pace if the goal were reached linearly between first campaign start and event day (${pc.toFixed(0)}% of the window elapsed).</div>` : ''}
      <div class="grid g21 sec">
        <div class="card"><h2>Growth funnel</h2><div class="row" style="gap:8px;margin-bottom:10px">${anon.map(a => `<div class="tag" style="padding:4px 9px"><span class="muted">${a[0]}</span> <b>${fmt(a[1])}</b>${a[2] ? ' <span class="muted">, ' + a[2] + '</span>' : ''}</div>`).join('<span class="muted">→</span>')}<span class="small muted">(anonymous platform counts, not people)</span></div>${C.funnel(funnel, { width: 640 })}<div class="note">Every bar counts distinct external people as of the date. Summed daily reach (${fmt(t.reported_reach_summed)}) is not unique reach, so it is not used as a funnel stage.</div></div>
        <div class="card"><h2>What the data says</h2><ul class="insights">${ins.map(x => `<li>${x}</li>`).join('')}</ul>
          <div class="row sec"><button class="btn sm" data-act="nav" data-v="decide">See recommendations →</button><button class="btn sm" data-act="ask" data-q="What is our biggest bottleneck right now, and what should we do about it?">✦ Investigate the bottleneck</button></div></div>
      </div>
      <div class="grid g2 sec">
        <div class="card"><h2>Cumulative registrations & identified people</h2>${C.line([{ name: 'Registrations', points: cum.points.map(p => ({ x: p.period, y: p.value })) }, { name: 'Identified people', points: cumI.points.map(p => ({ x: p.period, y: p.value })) }], { refLines: vt ? [{ y: vt.registrations.goal, label: 'Registration goal ' + fmt(vt.registrations.goal) }] : [], xLabel: x => 'wk ' + C.shortDate(x) })}<div class="note">Weekly, Monday-start. Goal line uses the target version active on ${snap.as_of}.</div></div>
        <div class="card"><h2>Share of spend vs share of ${post ? 'verified visitors' : 'registrations'}</h2>${C.paired(shareRows, ['Spend share', post ? 'Visitor share' : 'Registration share'], { unit: '%' })}<div class="note">A campaign whose blue bar is longer than its orange bar is buying less than its fair share of outcomes.</div></div>
      </div>`;
  }

  // ---------------- campaigns ----------------
  const COLS = [
    ['campaign_name', 'Campaign'], ['status', 'Status'], ['spend', 'Spend', 'num'], ['budget_used_pct', 'Budget used', 'num'], ['ctr_pct', 'CTR', 'num'], ['identified', 'Identified', 'num'], ['registered', 'Regs', 'num'],
    ['id_to_reg_pct', 'Id→Reg', 'num'], ['cancel_pct', 'Cancel', 'num'], ['visitors', 'Visitors', 'num'], ['reg_to_visit_pct', 'Reg→Visit', 'num'], ['cost_per_reg', '₹/reg', 'num'], ['cost_per_visitor', '₹/visitor', 'num'], ['trend', 'Weekly regs'], ['action', 'Signal']
  ];
  function vCampaigns() {
    const snap = S.snap(); const rec = new Map(E.recommend(S.ix, snap, S.state.rules).recommendations.map(r => [r.campaign_id, r]));
    const rows = snap.campaigns.slice().sort((a, b) => { const x = a[ui.sortKey], y = b[ui.sortKey]; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * ui.sortDir; });
    const weekly = id => E.series(S.ix, { metric: 'registrations', granularity: 'week', campaign_id: id, as_of: snap.as_of }).points.map(p => p.value);
    const cell = (c, k) => {
      const v = c[k];
      if (k === 'campaign_name') return `<b>${esc(v)}</b><div class="small muted">${esc(c.campaign_id)} | ${esc(c.channel || '')} | ${esc(c.owner_name)}</div>`;
      if (k === 'status') return `<span class="pill ${STATUS_PILL[v] || ''}">${esc(v)}</span>`;
      if (k === 'spend') return inr(v); if (k.startsWith('cost')) return inr(v);
      if (k === 'budget_used_pct') return v == null ? '<span class="muted">not set</span>' : `${pct(v, 0)}<div class="meter" style="margin:3px 0 0;height:5px"><div style="width:${Math.min(100, v)}%;background:${v > 100 ? 'var(--bad)' : 'var(--accent)'}"></div></div>`;
      if (k.endsWith('_pct')) return pct(v); if (k === 'trend') return C.spark(weekly(c.campaign_id));
      if (k === 'action') { const r = rec.get(c.campaign_id); return r ? `<span class="pill ${ACTION_PILL(r.action)}" title="${esc(r.reasons.join('; '))}">${esc(r.action)}</span>` : ''; }
      return fmt(v);
    };
    const t = snap.totals;
    return `<div class="row between"><div><h1>Campaigns</h1><div class="sub">Click a row to drill in, edit, or log daily activity. Every number is recomputed from records as of ${snap.as_of}.</div></div>
      <div class="row"><button class="btn" data-act="newCampaign">+ New campaign</button><button class="btn" data-act="exportCsv">Export CSV</button></div></div>
      <div class="card sec" style="padding:0"><div class="tablewrap" style="border:0"><table class="t"><thead><tr>${COLS.map(([k, l, n]) => `<th class="${n || ''} ${k !== 'trend' && k !== 'action' ? 'sort' : ''}" data-act="sort" data-v="${k}">${l}${ui.sortKey === k ? (ui.sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(c => `<tr class="click ${ui.sel === c.campaign_id ? 'sel' : ''}" data-act="selCampaign" data-v="${esc(c.campaign_id)}">${COLS.map(([k, , n]) => `<td class="${n || ''}">${cell(c, k)}</td>`).join('')}</tr>`).join('')}
      <tr><td><b>Total</b><div class="small muted">+ ${fmt(snap.unattributed.visitors)} unattributed walk-in visitors</div></td><td></td><td class="num"><b>${inr(t.spend)}</b></td><td class="num">${snap.vs_target ? pct(snap.vs_target.marketing_spend.pct, 0) + ' of budget' : ''}</td><td class="num">${pct(t.ctr_pct)}</td><td class="num"><b>${fmt(t.identified_external_people)}</b></td><td class="num"><b>${fmt(t.registered_people)}</b></td><td class="num">${pct(t.id_to_reg_pct)}</td><td class="num">${pct(100 * t.cancelled / (t.registered_people || 1))}</td><td class="num"><b>${fmt(t.verified_unique_visitors)}</b></td><td class="num">${pct(t.reg_to_visit_pct)}</td><td class="num">${inr(t.cost_per_reg)}</td><td class="num">${inr(t.cost_per_visitor)}</td><td></td><td></td></tr></tbody></table></div></div>
      <div class="note">Budget column uses <b>simulated per-campaign plan allocations</b> (editable; the source only has a total budget). Visitors are attributed by check-in campaign (= registration source); walk-ins are unattributed. Reg→Visit and ₹/visitor appear after the event.</div>
      ${ui.sel ? campaignDetail(snap, ui.sel, rec.get(ui.sel)) : ''}`;
  }
  function campaignDetail(snap, id, rec) {
    const c = snap.campaigns.find(x => x.campaign_id === id); const raw = S.state.dataset.campaigns.find(x => x.campaign_id === id); if (!c || !raw) return '';
    const wk = m => E.series(S.ix, { metric: m, granularity: 'week', campaign_id: id, as_of: snap.as_of }).points.map(p => ({ x: p.period, y: p.value }));
    const rows = S.ix.T.daily_marketing.filter(r => r.campaign_id === id && r.activity_date <= snap.as_of).sort((a, b) => (a.activity_date < b.activity_date ? 1 : -1));
    const tasks = S.taskView().filter(t => t.campaign_id === id);
    const owners = [...new Set((S.state.dataset.team || []).map(t => t.owner_name))];
    const ed = ui.editDaily;
    const dForm = r => `<div class="form">${[['activity_date', 'Date', 'date'], ['marketing_spend_inr', 'Spend ₹', 'number'], ['impressions', 'Impressions', 'number'], ['clicks', 'Clicks', 'number'], ['reported_reach', 'Reported reach', 'number'], ['landing_page_sessions', 'Landing sessions', 'number'], ['registration_starts', 'Form starts', 'number']].map(([k, l, ty]) => `<label class="field">${l}<input name="${k}" type="${ty}" value="${esc(r[k] ?? (ty === 'number' ? 0 : snap.as_of))}" ${k === 'activity_date' ? 'required' : ''}></label>`).join('')}</div>`;
    return `<div class="card sec" id="detail"><div class="row between"><div><h2 style="margin:0">${esc(c.campaign_name)} <span class="pill ${STATUS_PILL[c.status] || ''}">${esc(c.status)}</span> ${rec ? `<span class="pill ${ACTION_PILL(rec.action)}">${esc(rec.action)}</span>` : ''}</h2><div class="sub">${esc(raw.objective || '')} | Audience: ${esc(raw.target_audience || '')}</div></div>
      <div class="row"><button class="btn sm" data-act="ask" data-q="Deep-dive ${esc(c.campaign_name)} (${id}) as of ${snap.as_of}: how is it performing vs the portfolio, what is its bottleneck, and should we scale, fix or cut it?">✦ Analyse with Copilot</button><button class="btn sm ghost" data-act="selCampaign" data-v="">✕</button></div></div>
      <div class="grid g3 sec">
        <div><h3>Funnel</h3><div class="small muted">${fmt(c.impressions)} impressions → ${fmt(c.clicks)} clicks → ${fmt(c.sessions)} sessions (anonymous)</div>${C.funnel([{ label: 'Identified', value: c.identified }, { label: 'Registered', value: c.registered }, { label: 'Not cancelled', value: c.registered - c.cancelled }, { label: 'Visitors', value: c.visitors }], { width: 480 })}</div>
        <div><h3>Weekly spend (₹)</h3>${C.line([{ name: 'Spend', points: wk('spend') }], { height: 170, xLabel: x => C.shortDate(x) })}<h3>Weekly registrations</h3>${C.line([{ name: 'Registrations', points: wk('registrations'), color: C.SERIES[1] }], { height: 170, xLabel: x => C.shortDate(x) })}</div>
        <div><h3>Key numbers</h3><dl class="kv"><dt>Spend</dt><dd>${inr(c.spend)} ${c.planned_budget_inr ? 'of ' + inr(c.planned_budget_inr) + ' (sim.)' : ''}</dd><dt>₹ / registration</dt><dd>${inr(c.cost_per_reg)} <span class="muted">(last 14d ${inr(c.last14.cost_per_reg)}, prior ${inr(c.prev14.cost_per_reg)})</span></dd><dt>₹ / verified visitor</dt><dd>${inr(c.cost_per_visitor)}</dd><dt>CTR</dt><dd>${pct(c.ctr_pct, 2)}</dd><dt>Identified → reg</dt><dd>${pct(c.id_to_reg_pct)}</dd><dt>Cancelled</dt><dd>${fmt(c.cancelled)} (${pct(c.cancel_pct)})</dd><dt>Waitlisted</dt><dd>${fmt(c.waitlisted)}</dd><dt>Reg → visit</dt><dd>${pct(c.reg_to_visit_pct)}</dd><dt>Nurture opt-out</dt><dd>${pct(c.opt_out_pct)} of ${fmt(c.nurtured)} nurtured</dd></dl>
          ${rec ? `<div class="action ${ACTION_CLS(rec.action)} sec"><b>${esc(rec.action)}</b> — ${esc(rec.reasons.join('; '))}<div class="small muted">Confidence: ${esc(rec.confidence)}</div></div>` : ''}</div>
      </div>
      <div class="grid g2 sec">
        <form class="card flat" data-form="campaign" data-id="${esc(id)}"><h3>Edit campaign</h3><div class="form">
          <label class="field">Status<select name="status">${['active', 'scaled', 'paused', 'stopped'].map(s => `<option ${raw.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <label class="field">Plan budget ₹ (simulated)<input name="planned_budget_inr" type="number" value="${raw.planned_budget_inr ?? ''}"></label>
          <label class="field">Owner<select name="owner_name">${owners.map(o => `<option ${raw.owner_name === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
          <label class="field" style="grid-column:1/-1">Notes / decision rationale<textarea name="notes" rows="2">${esc(raw.notes || '')}</textarea></label></div>
          <div class="row sec"><button class="btn primary" type="submit">Save campaign</button><button class="btn" type="button" data-act="taskFor" data-v="${esc(id)}">+ Task for this campaign</button></div></form>
        <form class="card flat" data-form="daily" data-id="${esc(id)}"><h3>${ed ? 'Edit daily activity ' + esc(ed) : 'Log a day of activity'}</h3>${dForm(ed ? (S.state.dataset.daily_marketing.find(r => r.activity_id === ed) || {}) : {})}
          <div class="row sec"><button class="btn primary" type="submit">${ed ? 'Save row' : 'Add row'}</button>${ed ? '<button class="btn" type="button" data-act="editDaily" data-v="">Cancel</button>' : ''}<span class="small muted">Spend, CTR, ₹/reg and projections update instantly.</span></div></form>
      </div>
      <div class="grid g2 sec"><div><h3>Daily activity (${rows.length} rows ≤ ${snap.as_of})</h3><div class="tablewrap" style="max-height:260px"><table class="t"><thead><tr><th>Date</th><th class="num">Spend</th><th class="num">Impr.</th><th class="num">Clicks</th><th class="num">Sessions</th><th class="num">Starts</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.activity_date}</td><td class="num">${inr(r.marketing_spend_inr)}</td><td class="num">${fmt(r.impressions)}</td><td class="num">${fmt(r.clicks)}</td><td class="num">${fmt(r.landing_page_sessions)}</td><td class="num">${fmt(r.registration_starts)}</td><td><button class="btn sm ghost" data-act="editDaily" data-v="${esc(r.activity_id)}">Edit</button></td></tr>`).join('')}</tbody></table></div></div>
        <div><h3>Tasks (${tasks.length})</h3>${tasks.length ? tasks.map(taskCard).join('') : '<div class="empty">No tasks linked to this campaign.</div>'}</div></div></div>`;
  }

  // ---------------- decide ----------------
  function vDecide() {
    const snap = S.snap(); const rec = E.recommend(S.ix, snap, S.state.rules); const dg = E.diagnose(S.ix, snap);
    const camps = snap.campaigns;
    const sim = E.simulateReallocation(S.ix, ui.sim.as_of ? S.snap(ui.sim.as_of) : snap, { from_campaign_id: ui.sim.from, to_campaign_id: ui.sim.to, amount_inr: ui.sim.amount }, S.state.settings);
    const heat = v => { if (v == null) return '<span class="muted">–</span>'; const c = v >= 1.1 ? '#e3f6e6' : v >= 0.9 ? '#f1f3f5' : v >= 0.7 ? '#fff1d6' : '#fde3e3'; return `<span class="heat" style="background:${c}">${v.toFixed(2)}</span>`; };
    const R = S.state.rules;
    return `<div class="row between"><div><h1>Diagnose & decide</h1><div class="sub">Rules use your thresholds below | basis: ${esc(rec.basis)} | as of ${snap.as_of}</div></div><button class="btn" data-act="ask" data-q="Based on the recommendations and the funnel diagnosis as of ${snap.as_of}, what are the 3 decisions I should make this week? Propose tasks for them.">✦ Turn this into a plan</button></div>
    <div class="grid g2 sec">${rec.recommendations.map(r => `<div class="card action ${ACTION_CLS(r.action)}"><div class="row between"><b>${esc(r.campaign_name)}</b><span class="pill ${ACTION_PILL(r.action)}">${esc(r.action)}</span></div>
      <div class="small">${esc(r.reasons.join('; '))}</div><ul class="evidence">${r.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul><div class="row between sec"><span class="small muted">Confidence: ${esc(r.confidence)} | owner ${esc(r.owner)}</span>
      <span class="row"><button class="btn sm" data-act="applyStatus" data-v="${esc(r.campaign_id)}" data-s="${r.action.startsWith('SCALE') ? 'scaled' : r.action.startsWith('STOP') ? 'paused' : 'active'}">Mark ${r.action.startsWith('SCALE') ? 'scaled' : r.action.startsWith('STOP') ? 'paused' : 'active'}</button><button class="btn sm" data-act="taskFromRec" data-v="${esc(r.campaign_id)}">+ Task</button></span></div></div>`).join('')}</div>
    <div class="grid g21 sec">
      <div class="card"><h2>Bottleneck map <span class="sub">(stage rate ÷ portfolio median; red = weakest)</span></h2><div class="tablewrap"><table class="t"><thead><tr><th>Campaign</th>${dg.by_campaign[0] ? dg.by_campaign[0].stages.map(s => `<th class="num">${esc(s.stage)}</th>`).join('') : ''}<th>Bottleneck</th></tr></thead><tbody>
        ${dg.by_campaign.map(c => `<tr><td><b>${esc(c.campaign_name)}</b><div class="small muted">n=${c.sample_size_registrations} regs</div></td>${c.stages.map(s => `<td class="num" title="${esc(s.stage)}: ${s.rate_pct}% vs median ${s.portfolio_median_pct}%">${heat(s.index_vs_median)}<div class="small muted">${pct(s.rate_pct)}</div></td>`).join('')}<td class="small">${esc(c.bottleneck)}</td></tr>`).join('')}</tbody></table></div><div class="note">${esc(dg.method)}</div></div>
      <div class="card"><h2>Where people leak</h2>${C.hbar(dg.portfolio_leaks.map(l => ({ label: l.stage.replace(/ \(.*\)/, '').replace('Registered, ', '').replace('Confirmed but no verified check-in', 'Confirmed, no-show'), value: l.people })), { labelWidth: 200, width: 440, color: C.SERIES[1] })}<div class="note">Distinct external people at each leak point (latest status as of the date).</div></div>
    </div>
    <div class="grid g2 sec">
      <form class="card" data-form="sim"><h2>Budget reallocation simulator</h2><div class="form">
        <label class="field">Move from<select name="from">${camps.map(c => `<option value="${c.campaign_id}" ${ui.sim.from === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
        <label class="field">To<select name="to">${camps.map(c => `<option value="${c.campaign_id}" ${ui.sim.to === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
        <label class="field">Amount ₹<input name="amount" type="number" value="${ui.sim.amount}" step="1000"></label>
        <label class="field">Decision date<input name="as_of" type="date" value="${ui.sim.as_of || snap.as_of}"></label></div>
        <div class="row sec"><button class="btn primary">Simulate</button></div>
        ${sim.error ? `<div class="banner warn sec">${esc(sim.error)}</div>` : `<div class="banner ${sim.net_change_visitors > 0 ? 'good' : 'warn'} sec"><div><b>${esc(sim.verdict)}: ${sim.net_change_visitors > 0 ? '+' : ''}${fmt(sim.net_change_visitors)} visitors</b> (${sim.net_change_registrations > 0 ? '+' : ''}${fmt(sim.net_change_registrations)} registrations).<div class="small">Lose ~${fmt(sim.registrations_lost)} regs at ${inr(sim.from_marginal_cost_per_reg)}/reg in ${esc(sim.from)}; gain ~${fmt(sim.registrations_gained)} at an effective ${inr(sim.to_effective_cost_per_reg_after_scaling)}/reg in ${esc(sim.to)} (was ${inr(sim.to_marginal_cost_per_reg_before)}).</div><ul class="evidence">${sim.assumptions.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div></div>`}
      </form>
      <form class="card" data-form="rules"><h2>Decision thresholds</h2><div class="form">
        ${[['scale_max_cost_per_visitor', 'Scale if ₹/visitor ≤'], ['stop_min_cost_per_visitor', 'Stop/cap if ₹/visitor ≥'], ['scale_max_cost_per_reg', 'Pre-event: scale if ₹/reg ≤'], ['stop_min_cost_per_reg', 'Pre-event: stop if ₹/reg ≥'], ['min_show_rate_pct', 'Fix if reg→visit % <'], ['max_cancel_pct', 'Fix if cancellations % >'], ['fatigue_ctr_drop_pct', 'Fatigue if CTR falls % ≥'], ['min_sample_regs', 'Judge only after n regs'], ['min_days_running', 'Judge only after n active days']].map(([k, l]) => `<label class="field">${l}<input name="${k}" type="number" value="${R[k]}"></label>`).join('')}</div>
        <div class="row sec"><button class="btn primary">Save thresholds</button><button class="btn" type="button" data-act="resetRules">Defaults</button></div><div class="note">Thresholds are saved and used by the dashboard and the Copilot's get_recommendations tool.</div></form>
    </div>`;
  }

  // ---------------- tasks ----------------
  function taskCard(t) {
    return `<div class="task ${t.overdue ? 'overdue' : ''}" draggable="true" data-task="${esc(t.task_id)}"><div class="row between"><div class="tt">${esc(t.title)}</div><button class="btn sm ghost" data-act="editTask" data-v="${esc(t.task_id)}">Edit</button></div>
      ${t.description ? `<div class="small muted" style="margin-bottom:5px">${esc(t.description.length > 140 ? t.description.slice(0, 140) + '…' : t.description)}</div>` : ''}
      <div class="meta"><span class="pill ${t.priority === 'P1' ? 'bad' : t.priority === 'P2' ? 'warn' : ''}">${esc(t.priority)}</span><span>👤 ${esc(t.owner || '—')}</span><span>📅 ${esc(t.due_date || '—')}</span>${t.overdue ? '<span class="pill bad">overdue</span>' : ''}<span class="tag">${esc(t.campaign_name)}</span>${t.source === 'copilot' ? '<span class="pill violet">✦ copilot</span>' : ''}</div>
      <div class="row" style="margin-top:6px"><select data-act="taskStatus" data-v="${esc(t.task_id)}" class="small">${['todo', 'in_progress', 'blocked', 'done'].map(s => `<option ${t.status === s ? 'selected' : ''} value="${s}">${s.replace('_', ' ')}</option>`).join('')}</select></div></div>`;
  }
  function vTasks() {
    const f = ui.taskFilter; let ts = S.taskView();
    if (f.owner) ts = ts.filter(t => t.owner === f.owner); if (f.campaign) ts = ts.filter(t => (t.campaign_id || '') === (f.campaign === '_all' ? '' : f.campaign)); if (f.overdue) ts = ts.filter(t => t.overdue);
    const owners = [...new Set(S.state.tasks.map(t => t.owner).filter(Boolean))];
    const cols = [['todo', 'To do'], ['in_progress', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']];
    const log = S.state.changelog.slice(0, 25);
    return `<div class="row between"><div><h1>Tasks & execution</h1><div class="sub">Drag cards between columns or change status. Overdue is relative to the dashboard date (${S.state.as_of}).</div></div>
      <div class="row"><select data-act="tf" data-k="owner"><option value="">All owners</option>${owners.map(o => `<option ${f.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
      <select data-act="tf" data-k="campaign"><option value="">All campaigns</option><option value="_all" ${f.campaign === '_all' ? 'selected' : ''}>Cross-campaign</option>${S.state.dataset.campaigns.map(c => `<option value="${c.campaign_id}" ${f.campaign === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select>
      <label class="small"><input type="checkbox" data-act="tf" data-k="overdue" ${f.overdue ? 'checked' : ''}> overdue only</label><button class="btn primary" data-act="newTask">+ New task</button></div></div>
      <div class="kanban sec">${cols.map(([k, l]) => { const items = ts.filter(t => t.status === k); return `<div class="col" data-drop="${k}"><h3><span>${l}</span><span>${items.length}</span></h3>${items.map(taskCard).join('') || '<div class="empty small">—</div>'}</div>`; }).join('')}</div>
      <div class="card sec"><h2>Activity log <span class="sub">(every saved change, newest first)</span></h2>${log.length ? `<div class="tablewrap" style="max-height:300px"><table class="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Change</th></tr></thead><tbody>${log.map(l => `<tr><td class="small">${esc(l.at.replace('T', ' '))}</td><td>${l.actor === 'copilot' ? '<span class="pill violet">✦ copilot (confirmed)</span>' : esc(l.actor)}</td><td>${esc(l.action)}</td><td>${esc(l.entity)} ${esc(l.id || '')}</td><td class="small mono">${esc(JSON.stringify(l.after || {}).slice(0, 140))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No changes yet.</div>'}</div>`;
  }
  function taskModal(t, preset) {
    t = t || Object.assign({ title: '', description: '', owner: '', due_date: '', priority: 'P2', status: 'todo', campaign_id: '' }, preset || {});
    const owners = [...new Set([...(S.state.dataset.team || []).map(x => x.owner_name), ...S.state.tasks.map(x => x.owner)].filter(Boolean))];
    modal(`<form data-form="task" data-id="${esc(t.task_id || '')}"><h2>${t.task_id ? 'Edit task ' + esc(t.task_id) : 'New task'}</h2><div class="form" style="grid-template-columns:1fr 1fr">
      <label class="field" style="grid-column:1/-1">Title<input name="title" required value="${esc(t.title)}"></label>
      <label class="field" style="grid-column:1/-1">Description<textarea name="description" rows="3">${esc(t.description)}</textarea></label>
      <label class="field">Owner<input name="owner" list="owners" value="${esc(t.owner)}"><datalist id="owners">${owners.map(o => `<option value="${esc(o)}">`).join('')}</datalist></label>
      <label class="field">Due date<input name="due_date" type="date" value="${esc(t.due_date || '')}"></label>
      <label class="field">Priority<select name="priority">${['P1', 'P2', 'P3'].map(p => `<option ${t.priority === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="field">Status<select name="status">${['todo', 'in_progress', 'blocked', 'done'].map(p => `<option ${t.status === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="field" style="grid-column:1/-1">Campaign<select name="campaign_id"><option value="">Cross-campaign</option>${S.state.dataset.campaigns.map(c => `<option value="${c.campaign_id}" ${t.campaign_id === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label></div>
      <div class="row between sec"><div>${t.task_id ? `<button type="button" class="btn danger" data-act="delTask" data-v="${esc(t.task_id)}">Delete</button>` : ''}</div><div class="row"><button type="button" class="btn" data-act="closeModal">Cancel</button><button class="btn primary">Save</button></div></div></form>`);
  }

  // ---------------- plan 2027 ----------------
  const PLAN_INPUTS = [
    ['budget', 'Marketing budget ₹'], ['clubs_n', 'B1 | partner clubs signed'], ['clubs_yield', 'B1 | registrations per club'], ['clubs_spend', 'B1 | spend ₹'], ['clubs_cpr', 'B1 | cost per registration ₹'],
    ['ref_rate', 'B2 | referred regs per other reg'], ['ref_spend', 'B2 | referral rewards ₹'],
    ['amb_n', 'B3 | ambassadors'], ['amb_yield', 'B3 | regs per ambassador'], ['amb_spend', 'B3 | spend ₹'], ['noshow_recovery', 'B4 | share of no-shows recovered'], ['showup_spend', 'B4 | show-up engine spend ₹'], ['cre_spend', 'B5 | creator test ₹'], ['cre_show_fix', 'B5 | show-rate lift from pay-per-attendee'],
    ['paid_spend', 'Paid social (retargeting) ₹'], ['comm_spend', 'Community ₹'], ['org_spend', 'Organic/SEO ₹'], ['day_cap', 'Venue capacity per day'], ['both_days', 'Share of visitors on both days'], ['walkin_mult', 'Walk-in multiplier vs 2025']
  ];
  function vPlan() {
    const ov = S.state.plan_overrides || {}; const b = E.planModel('base', ov.base || {}), s = E.planModel('stretch', ov.stretch || {});
    const card = (r, title, tone) => `<div class="card"><div class="row between"><h2 style="margin:0">${title}</h2><span class="pill ${tone}">${r.capacity_binding ? 'capacity-bound' : 'demand-bound'}</span></div>
      <div class="kpi"><div class="value">${fmt(r.unique_visitors)}</div><div class="goal">verified unique visitors | ${fmt(r.registrations)} registrations | blended show ${pct(r.blended_show * 100)}</div></div>
      <dl class="kv sec"><dt>Spend</dt><dd>${inr(r.spend)} (+${inr(r.reserve)} reserve)</dd><dt>₹ / visitor</dt><dd>${inr(r.cost_per_visitor)}</dd><dt>Demand vs capacity</dt><dd>${fmt(r.demand_unique)} vs ${fmt(r.capacity_unique)} unique</dd><dt>Identified people needed</dt><dd>${fmt(r.identified_needed)}</dd><dt>Walk-ins</dt><dd>${fmt(r.walkins)}</dd></dl></div>`;
    const ch = Object.keys(b.channels);
    return `<div class="row between"><div><h1>Plan 2027 | CampusFest Delhi (forecast model)</h1><div class="sub">Same maths as slide 1. Costs and show-rates are anchored on CampusFest 2025 data; every input below is an editable assumption. This is a forecast, not data.</div></div><div class="row"><button class="btn" data-act="planReset">Reset inputs</button><button class="btn" data-act="ask" data-q="In the Delhi 2027 plan model, which single assumption moves the base case the most? Test a pessimistic value for the top 3 inputs and tell me the downside.">✦ Stress-test the plan</button></div></div>
    <div class="grid g3 sec">${card(b, 'Base case', 'info')}${card(s, 'Stretch case', 'good')}<div class="card"><h2>Channel mix (verified visitors)</h2>${C.paired(ch.map(k => ({ label: k.replace(/^B\d /, ''), a: b.channels[k].visitors, b: s.channels[k].visitors })), ['Base', 'Stretch'], { labelWidth: 175, width: 470 })}</div></div>
    <div class="card sec"><div class="row between"><h2 style="margin:0">Bet tracker | slide-3 thresholds</h2><span class="sub">Log each week's reading; status updates against the pre-agreed lines. The Copilot reads this via get_bet_tracker.</span></div>
      <div class="tablewrap sec"><table class="t"><thead><tr><th>Bet</th><th>Critical variable</th><th class="num">Scale at</th><th class="num">Stop at</th><th class="num">Latest</th><th>Status</th><th>Owner | review</th><th>Log a reading</th></tr></thead><tbody>
      ${S.state.bets.map(b => { const st = S.betStatus(b); const cls = { SCALE: 'good', CHANGE: 'warn', STOP: 'bad' }[st.status] || ''; return `<tr><td><b>${esc(b.bet_id)}</b> ${esc(b.bet)}</td><td>${esc(b.metric)} <span class="small muted">(${b.better} is better)</span></td><td class="num">${b.better === 'higher' ? '≥ ' : '≤ '}${b.scale_at}</td><td class="num">${b.better === 'higher' ? '< ' : '≥ '}${b.stop_at}</td><td class="num">${st.latest ? `${st.latest.value} <div class="small muted">${esc(st.latest.date)} | ${b.readings.length} reading${b.readings.length > 1 ? 's' : ''}</div>` : '–'}</td><td><span class="pill ${cls}">${st.status}</span></td><td class="small">${esc(b.owner)} | ${esc(b.review)}</td>
        <td><form data-form="betReading" data-id="${esc(b.bet_id)}" class="row" style="gap:4px;flex-wrap:nowrap"><input class="cell" style="width:120px" type="date" name="date" value="${b.readings.length ? b.readings[b.readings.length - 1].date : b.review}" required><input class="cell" style="width:80px" type="number" step="any" name="value" placeholder="value" required><button class="btn sm">Add</button>${b.readings.length ? `<button type="button" class="btn sm ghost" data-act="clearBet" data-v="${esc(b.bet_id)}" title="Clear readings">✕</button>` : ''}</form></td></tr>`; }).join('')}
      </tbody></table></div></div>
    <div class="grid g2 sec"><form class="card" data-form="plan"><h2>Assumptions (edit and press Recalculate)</h2><div class="tablewrap" style="max-height:520px"><table class="t"><thead><tr><th>Input</th><th class="num">Base</th><th class="num">Stretch</th></tr></thead><tbody>
      ${PLAN_INPUTS.map(([k, l]) => `<tr><td>${l}</td><td class="num"><input class="cell" name="base.${k}" type="number" step="any" value="${+(+b.inputs[k]).toFixed(3)}"></td><td class="num"><input class="cell" name="stretch.${k}" type="number" step="any" value="${+(+s.inputs[k]).toFixed(3)}"></td></tr>`).join('')}</tbody></table></div>
      <div class="row sec"><button class="btn primary">Recalculate & save</button></div></form>
      <div class="card"><h2>Per-channel detail</h2><div class="tablewrap"><table class="t"><thead><tr><th>Channel</th><th class="num">Spend</th><th class="num">Regs (base/stretch)</th><th class="num">Show</th><th class="num">Visitors</th><th>Binding</th></tr></thead><tbody>
      ${ch.map(k => `<tr><td>${esc(k)}</td><td class="num">${inr(b.channels[k].spend)}</td><td class="num">${fmt(b.channels[k].regs)} / ${fmt(s.channels[k].regs)}</td><td class="num">${pct(b.channels[k].show * 100, 0)} / ${pct(s.channels[k].show * 100, 0)}</td><td class="num">${fmt(b.channels[k].visitors)} / ${fmt(s.channels[k].visitors)}</td><td class="small">${esc(b.channels[k].binding)} / ${esc(s.channels[k].binding)}</td></tr>`).join('')}
      <tr><td>Walk-ins</td><td></td><td></td><td></td><td class="num">${fmt(b.walkins)} / ${fmt(s.walkins)}</td><td></td></tr><tr><td><b>Total (after capacity)</b></td><td class="num">${inr(b.spend)}</td><td class="num">${fmt(b.registrations)} / ${fmt(s.registrations)}</td><td></td><td class="num"><b>${fmt(b.unique_visitors)} / ${fmt(s.unique_visitors)}</b></td><td></td></tr></tbody></table></div>
      <div class="note">"Binding" shows whether money or supply (clubs × yield, ambassadors × yield) caps a channel. Capacity: unique visitors ≤ 2 × daily cap ÷ (1 + share attending both days).</div></div></div>`;
  }

  // ---------------- data & settings ----------------
  const TABLES = ['daily_marketing', 'campaigns', 'people', 'registrations', 'registration_history', 'checkins', 'interactions', 'targets'];
  function vData() {
    const q = S.ix.quality; const snap = S.snap(); const st = S.state.settings;
    const tbl = ui.dataTable; const key = E.ID_FIELD[tbl];
    let rows = S.state.dataset[tbl] || []; const s = ui.dataSearch.trim().toLowerCase();
    if (s) rows = rows.filter(r => Object.values(r).some(v => String(v ?? '').toLowerCase().includes(s)));
    const per = 50; const pages = Math.max(1, Math.ceil(rows.length / per)); ui.dataPage = Math.min(ui.dataPage, pages - 1);
    const shown = rows.slice(ui.dataPage * per, ui.dataPage * per + per); const cols = rows[0] ? Object.keys(rows[0]) : (S.state.dataset[tbl][0] ? Object.keys(S.state.dataset[tbl][0]) : []);
    return `<div class="row between"><div><h1>Data & settings</h1><div class="sub">Dataset: <b>${esc(S.state.dataset_label)}</b>${S.state.dataset_modified ? ' <span class="pill warn">edited in app</span>' : ' <span class="pill good">original</span>'} | saved in your browser (${esc(S.storage)})</div></div>
      <div class="row"><label class="btn">⬆ Import .xlsx / .csv / .json<input type="file" id="importFile" accept=".xlsx,.xls,.csv,.json" hidden></label><button class="btn" data-act="exportJson">⬇ Export workspace (.json)</button><button class="btn danger" data-act="resetAll">Reset to original data</button></div></div>
      <div class="grid g2 sec"><div class="card"><h2>Data quality & cleaning (applied automatically)</h2><table class="t"><thead><tr><th>Table</th><th class="num">Raw rows</th><th class="num">Kept</th><th class="num">Duplicate IDs removed</th></tr></thead><tbody>${Object.entries(q).filter(([, v]) => typeof v === 'object').map(([k, v]) => `<tr><td>${k}</td><td class="num">${fmt(v.raw)}</td><td class="num">${fmt(v.kept)}</td><td class="num">${fmt(v.duplicate_ids_removed)}${v.conflicting_duplicates ? ` <span class="pill bad">${v.conflicting_duplicates} conflicting</span>` : ''}</td></tr>`).join('')}</tbody></table>
        <ul class="evidence sec"><li>${fmt(snap.totals.non_external_admissions_excluded)} internal/staff/test admissions and ${fmt(snap.totals.denied_or_pending_excluded)} denied/pending/unverified check-ins are excluded from visitors.</li><li>${fmt(snap.totals.verified_admissions)} verified admission events collapse to ${fmt(snap.totals.verified_unique_visitors)} unique visitors (re-entries and two-day visits count once).</li><li>Registration status = latest full-state version ≤ the selected date; no later outcome leaks into earlier snapshots.</li><li>Reported reach is never summed into "people"; impressions/clicks/sessions are anonymous counts.</li></ul></div>
        <div class="card"><h2>Assumptions & AI settings</h2><form data-form="settings"><div class="form">
          <label class="field">Pre-event show-up assumption<input name="assumed_show_rate" type="number" step="0.01" min="0" max="1" value="${st.assumed_show_rate}"></label>
          <label class="field">Walk-in share assumption<input name="assumed_walkin_share" type="number" step="0.01" min="0" max="0.5" value="${st.assumed_walkin_share}"></label>
          <label class="field">Run-rate window (days)<input name="runrate_days" type="number" min="3" max="42" value="${st.runrate_days}"></label>
          <label class="field">Diminishing-returns factor<input name="diminishing_returns" type="number" step="0.1" min="0" max="3" value="${st.diminishing_returns}"></label>
          <label class="field">AI provider<select name="ai_mode">${[['auto', 'Auto-detect'], ['claude', 'Claude (artifact)'], ['proxy', 'Gemini via server proxy'], ['direct', 'Gemini with my key'], ['off', 'Off']].map(([v, l]) => `<option value="${v}" ${st.ai_mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field">Gemini model<input name="gemini_model" value="${esc(st.gemini_model)}"></label>
          <label class="field" style="grid-column:1/-1">Gemini API key (only stored in this browser; free at aistudio.google.com)<input name="gemini_key" type="password" value="${esc(st.gemini_key)}" placeholder="AIza…"></label></div>
          <div class="row sec"><button class="btn primary">Save settings</button><span class="small muted">Provider now: ${esc(A.provider ? A.provider.label : 'not connected')}</span></div>
          <div class="note">Show-up 0.72 = median free-event no-show of ~28% (PheedLoop, 1,070 events); walk-in 0.05 = assumption. Both only affect pre-event projections.</div></form></div></div>
      <div class="card sec"><div class="row between"><h2 style="margin:0">Record editor</h2><div class="row"><select data-act="dataTable">${TABLES.map(t => `<option ${t === tbl ? 'selected' : ''}>${t}</option>`).join('')}</select><input id="dataSearch" placeholder="Search…" value="${esc(ui.dataSearch)}" style="border:1px solid var(--line);border-radius:7px;padding:5px 8px"><button class="btn sm" data-act="addRecord">+ Add row</button></div></div>
        <div class="small muted" style="margin:6px 0">${fmt(rows.length)} rows${s ? ' matching' : ''} | page ${ui.dataPage + 1}/${pages} | double-click a cell to edit (key: ${key}). Edits update every chart, table and Copilot answer.</div>
        <div class="tablewrap"><table class="t"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr></thead><tbody>${shown.map(r => `<tr>${cols.map(c => `<td data-edit="${esc(c)}" data-id="${esc(r[key])}" class="small">${esc(r[c] ?? '')}</td>`).join('')}<td><button class="btn sm ghost danger" data-act="delRecord" data-v="${esc(r[key])}">✕</button></td></tr>`).join('')}</tbody></table></div>
        <div class="row sec"><button class="btn sm" data-act="page" data-v="-1" ${ui.dataPage ? '' : 'disabled'}>← Prev</button><button class="btn sm" data-act="page" data-v="1" ${ui.dataPage < pages - 1 ? '' : 'disabled'}>Next →</button></div></div>`;
  }

  // ---------------- modal ----------------
  function modal(html) { $('#modal').innerHTML = `<div class="modal-bg" data-act="closeModalBg"><div class="modal">${html}</div></div>`; }
  function closeModal() { $('#modal').innerHTML = ''; }

  // ---------------- copilot drawer ----------------
  function md(src) {
    const e = esc(src || '');
    const lines = e.split('\n'); let out = '', list = null, table = [];
    const inline = s => s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
    const flushT = () => { if (!table.length) return; const rows = table.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)); out += '<table>' + rows.map((r, i) => '<tr>' + r.replace(/^\s*\||\|\s*$/g, '').split('|').map(c => (i ? '<td>' : '<th>') + inline(c.trim()) + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>'; table = []; };
    const flushL = () => { if (list) { out += `</${list}>`; list = null; } };
    for (const l of lines) {
      if (/^\s*\|.*\|\s*$/.test(l)) { flushL(); table.push(l); continue; } flushT();
      const ul = l.match(/^\s*[-*•]\s+(.*)/), ol = l.match(/^\s*\d+[.)]\s+(.*)/), h = l.match(/^#{1,4}\s+(.*)/);
      if (ul || ol) { const k = ul ? 'ul' : 'ol'; if (list !== k) { flushL(); out += `<${k}>`; list = k; } out += '<li>' + inline((ul || ol)[1]) + '</li>'; continue; }
      flushL(); if (h) { out += '<h4>' + inline(h[1]) + '</h4>'; continue; } if (l.trim()) out += '<p>' + inline(l) + '</p>';
    }
    flushT(); flushL(); return out;
  }
  const SUGGEST = ['Which campaign should we cut, and where should that money go?', 'Why did Paid Social slow down in March?', 'How many people attended on both days?', 'What was our show-up rate by campaign?', 'What is the gender split of attendees?', 'Create a task for Meera to clear the waitlist before the fest'];
  function renderChat() {
    const el = $('#chat'); if (!el) return;
    const p = A.provider;
    const msgs = A.messages.map(m => {
      if (m.role === 'user') return `<div class="msg user">${esc(m.text)}</div>`;
      if (m.role === 'assistant') return `<div class="msg assistant">${md(m.text)}${m.tools && m.tools.length ? `<div class="tools" title="Tools the copilot called to ground this answer">${m.tools.map(t => `<span>${esc(t.name)}(${esc(Object.entries(t.args || {}).map(([k, v]) => k + '=' + (typeof v === 'object' ? JSON.stringify(v) : v)).join(', ').slice(0, 70))})</span>`).join('')}</div>` : ''}</div>`;
      if (m.role === 'error') return m.text === 'NO_PROVIDER' ? `<div class="msg error"><b>The AI model isn't connected yet.</b><br>Pick one: (1) deploy on Vercel with <code>GEMINI_API_KEY</code> set (automatic for every visitor); (2) paste a free Gemini key in <a href="#data" data-act="nav" data-v="data">Data & Settings</a> (stays in this browser); or (3) open the app as a Claude artifact. The dashboard, tools and tasks all work without it.</div>` : `<div class="msg error">${esc(m.text)}</div>`;
      if (m.role === 'proposal') { const pr = A.proposals[m.id]; if (!pr) return ''; const a = pr.args; const title = { create_task: 'Create task', update_task: 'Update task ' + (a.task_id || ''), update_campaign: 'Update campaign ' + (a.campaign_id || '') }[pr.kind];
        const fields = Object.entries(a).filter(([k, v]) => v != null && v !== '' && k !== 'task_id' && k !== 'campaign_id' || (pr.kind === 'create_task' && k === 'campaign_id' && v));
        return `<div class="proposal"><div class="k">✦ Proposed action — ${esc(title)}</div><dl>${fields.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(k === 'campaign_id' ? E.campaignName(S.ix, v) : v)}</dd>`).join('')}</dl>${pr.warnings.length ? `<div class="small" style="color:var(--warn-ink)">⚠ ${pr.warnings.map(esc).join(' ')}</div>` : ''}
          ${pr.status === 'pending' ? `<div class="row sec"><button class="btn primary sm" data-act="confirmP" data-v="${pr.id}">Confirm & save</button><button class="btn sm" data-act="rejectP" data-v="${pr.id}">Reject</button></div>` : `<div class="small sec"><span class="pill ${pr.status === 'confirmed' ? 'good' : 'bad'}">${esc(pr.status)}</span> ${pr.result && pr.result.task_id ? 'Saved as ' + esc(pr.result.task_id) + ' — see Tasks.' : ''}${pr.error ? esc(pr.error) : ''}</div>`}</div>`; }
      return '';
    }).join('');
    el.innerHTML = `<header><div><div class="ttl">✦ AI Growth Analyst</div><div class="prov">${p ? 'Model: ' + esc(p.label) : 'Model: not connected'} | data as of ${S.state.as_of}</div></div><div class="spacer"></div><button class="btn sm" data-act="newChat" title="Start a new conversation">New</button><button class="btn sm ghost" data-act="chat">✕</button></header>
      <div id="msgs">${msgs || `<div class="msg assistant"><p>I answer from the live data in this app (as of <b>${S.state.as_of}</b>) using the same engine as the dashboard, show which tools I used, separate evidence from assumptions, and say so when the data can't answer.</p><p>I can also <b>propose</b> tasks and campaign changes — nothing is saved until you click Confirm.</p></div>`}</div>
      ${A.busy ? `<div class="typing">Analysing… ${A.trace.length ? 'called ' + A.trace.map(t => t.name).join(', ') : ''}</div>` : ''}
      <div class="suggest" style="${A.messages.length ? 'flex-wrap:nowrap;overflow-x:auto' : ''}">${SUGGEST.map(s => `<button data-act="ask" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <form data-form="chat"><textarea name="q" placeholder="Ask about performance, bottlenecks, budgets, tasks…" ${A.busy ? 'disabled' : ''}></textarea><button class="btn primary" ${A.busy ? 'disabled' : ''}>Send</button></form>`;
    const m = $('#msgs'); m.scrollTop = m.scrollHeight;
    const ta = el.querySelector('textarea'); if (ta) ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.form.requestSubmit(); } });
  }
  function ask(q) { if (!ui.chatOpen) toggleChat(true); A.ask(q, () => {}); renderChat(); }
  function toggleChat(force) { ui.chatOpen = force != null ? force : !ui.chatOpen; document.body.classList.toggle('chat-open', ui.chatOpen); renderChat(); }

  // ---------------- events ----------------
  const ACT = {
    nav: el => { ui.view = el.dataset.v; location.hash = ui.view; render(); window.scrollTo(0, 0); },
    asof: el => S.setAsOf(el.dataset.v),
    chat: () => toggleChat(), ask: el => ask(el.dataset.q), newChat: () => { A.reset(); renderChat(); },
    sort: el => { const k = el.dataset.v; if (k === 'trend' || k === 'action') return; if (ui.sortKey === k) ui.sortDir *= -1; else { ui.sortKey = k; ui.sortDir = -1; } render(); },
    selCampaign: el => { ui.sel = el.dataset.v || null; ui.editDaily = null; render(); if (ui.sel) setTimeout(() => { const d = $('#detail'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); },
    editDaily: el => { ui.editDaily = el.dataset.v || null; render(); const d = document.querySelector('[data-form="daily"]'); if (d) d.scrollIntoView({ block: 'center' }); },
    newCampaign: () => modal(`<form data-form="newCampaign"><h2>New campaign</h2><div class="form" style="grid-template-columns:1fr 1fr"><label class="field" style="grid-column:1/-1">Name<input name="campaign_name" required></label><label class="field">Channel<input name="channel" placeholder="e.g. college_partners"></label><label class="field">Owner<select name="owner_name">${(S.state.dataset.team || []).map(t => `<option>${esc(t.owner_name)}</option>`).join('')}</select></label><label class="field">Planned start<input type="date" name="planned_start_at"></label><label class="field">Planned end<input type="date" name="planned_end_at"></label><label class="field">Plan budget ₹<input type="number" name="planned_budget_inr"></label><label class="field">Status<select name="status"><option>active</option><option>paused</option></select></label><label class="field" style="grid-column:1/-1">Target audience<input name="target_audience"></label><label class="field" style="grid-column:1/-1">Objective<input name="objective"></label></div><div class="row sec"><button type="button" class="btn" data-act="closeModal">Cancel</button><button class="btn primary">Create</button></div></form>`),
    taskFor: el => taskModal(null, { campaign_id: el.dataset.v, owner: (S.state.dataset.campaigns.find(c => c.campaign_id === el.dataset.v) || {}).owner_name }),
    taskFromRec: el => { const r = E.recommend(S.ix, S.snap(), S.state.rules).recommendations.find(x => x.campaign_id === el.dataset.v); taskModal(null, { campaign_id: el.dataset.v, owner: r.owner, title: `${r.action}: ${r.campaign_name}`, description: r.reasons.join('; ') + '\nEvidence: ' + r.evidence.join('; '), priority: r.action.startsWith('STOP') || r.action === 'FIX' ? 'P1' : 'P2', due_date: E.addDays(S.state.as_of, 3) }); },
    applyStatus: el => { S.updateCampaign(el.dataset.v, { status: el.dataset.s }); toast('Campaign marked ' + el.dataset.s); },
    newTask: () => taskModal(), editTask: el => taskModal(S.state.tasks.find(t => t.task_id === el.dataset.v)),
    delTask: el => { S.deleteTask(el.dataset.v); closeModal(); toast('Task deleted'); },
    closeModal: () => closeModal(), closeModalBg: (el, ev) => { if (ev.target === el) closeModal(); },
    resetRules: () => { S.updateRules(Object.assign({}, E.DEFAULT_RULES)); toast('Thresholds reset'); },
    planReset: () => { S.setPlanOverrides({}); toast('Plan inputs reset'); },
    confirmP: el => { const p = A.resolveProposal(el.dataset.v, true); toast(p && p.status === 'confirmed' ? 'Saved' : 'Failed: ' + (p && p.error)); renderChat(); },
    clearBet: el => { S.clearBetReadings(el.dataset.v); toast('Readings cleared'); },
    rejectP: el => { A.resolveProposal(el.dataset.v, false); renderChat(); },
    exportJson: () => download('growth-center-workspace.json', S.exportJSON(), 'application/json'),
    exportCsv: () => { const s = S.snap(); const ks = ['campaign_id', 'campaign_name', 'status', 'owner_name', 'planned_budget_inr', 'spend', 'impressions', 'clicks', 'ctr_pct', 'sessions', 'identified', 'registered', 'confirmed', 'cancelled', 'waitlisted', 'visitors', 'id_to_reg_pct', 'cancel_pct', 'reg_to_visit_pct', 'cost_per_reg', 'cost_per_visitor']; download('campaigns_' + s.as_of + '.csv', [ks.join(','), ...s.campaigns.map(c => ks.map(k => JSON.stringify(c[k] ?? '')).join(','))].join('\n'), 'text/csv'); },
    resetAll: () => modal(`<h2>Reset to the original dataset?</h2><p>This discards all edits, imported data, tasks and thresholds saved in this browser.</p><div class="row"><button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" data-act="resetConfirm">Reset</button></div>`),
    resetConfirm: async () => { await S.resetAll(); A.reset(); closeModal(); toast('Reset to original data'); },
    dataTable: () => { }, page: el => { ui.dataPage += +el.dataset.v; render(); },
    delRecord: el => { S.deleteRecord(ui.dataTable, el.dataset.v); toast('Row deleted'); },
    addRecord: () => { const cols = Object.keys(S.state.dataset[ui.dataTable][0] || {}); modal(`<form data-form="addRecord"><h2>Add row to ${esc(ui.dataTable)}</h2><div class="form" style="grid-template-columns:1fr 1fr">${cols.map(c => `<label class="field">${esc(c)}<input name="${esc(c)}"></label>`).join('')}</div><div class="row sec"><button type="button" class="btn" data-act="closeModal">Cancel</button><button class="btn primary">Add</button></div></form>`); }
  };
  function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  const formData = f => Object.fromEntries(new FormData(f).entries());
  const FORMS = {
    campaign: f => { const d = formData(f); S.updateCampaign(f.dataset.id, d); toast('Campaign saved'); },
    daily: f => { const d = formData(f); d.campaign_id = f.dataset.id; if (ui.editDaily) d.activity_id = ui.editDaily; S.upsertDaily(d); ui.editDaily = null; toast('Daily activity saved — analytics updated'); },
    newCampaign: f => { const c = S.addCampaign(formData(f)); closeModal(); ui.sel = c.campaign_id; toast('Campaign ' + c.campaign_id + ' created'); },
    task: f => { const d = formData(f); if (f.dataset.id) S.updateTask(f.dataset.id, d); else S.addTask(d); closeModal(); toast('Task saved'); },
    sim: f => { const d = formData(f); ui.sim = { from: d.from, to: d.to, amount: +d.amount, as_of: d.as_of }; render(); },
    rules: f => { const d = formData(f); for (const k in d) d[k] = +d[k]; S.updateRules(d); toast('Thresholds saved'); },
    settings: f => { const d = formData(f); for (const k of ['assumed_show_rate', 'assumed_walkin_share', 'runrate_days', 'diminishing_returns']) d[k] = +d[k]; S.updateSettings(d); A.detect().then(() => { renderChat(); render(); }); toast('Settings saved'); },
    plan: f => { const d = formData(f); const o = { base: {}, stretch: {} }; for (const [k, v] of Object.entries(d)) { const [sc, key] = k.split('.'); if (+v !== +E.PLAN_DEFAULTS[sc][key]) o[sc][key] = +v; } S.setPlanOverrides(o); toast('Plan recalculated'); },
    chat: f => { const q = (f.q.value || '').trim(); if (q) ask(q); },
    betReading: f => { const d = formData(f); S.addBetReading(f.dataset.id, d); toast('Reading logged'); },
    addRecord: f => { const d = formData(f); for (const k in d) if (d[k] === '') d[k] = null; else if (/^-?\d+(\.\d+)?$/.test(d[k]) && !/_id$|^person_id$/.test(k)) d[k] = +d[k]; S.addRecord(ui.dataTable, d); closeModal(); toast('Row added'); }
  };
  document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'checkbox')) return; const f = ACT[el.dataset.act]; if (f) { if (el.tagName === 'A') e.preventDefault(); f(el, e); } });
  document.addEventListener('submit', e => { const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); try { FORMS[f.dataset.form](f); } catch (err) { toast('Error: ' + err.message); } });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.act === 'taskStatus') { S.updateTask(el.dataset.v, { status: el.value }); toast('Status updated'); }
    if (el.dataset.act === 'tf') { ui.taskFilter[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; render(); }
    if (el.dataset.act === 'dataTable') { ui.dataTable = el.value; ui.dataPage = 0; ui.dataSearch = ''; render(); }
    if (el.id === 'importFile' && el.files[0]) importFile(el.files[0]);
  });
  document.addEventListener('input', e => { if (e.target.id === 'dataSearch') { clearTimeout(ui.st); ui.st = setTimeout(() => { ui.dataSearch = e.target.value; ui.dataPage = 0; render(); const i = $('#dataSearch'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); } });
  document.addEventListener('dblclick', e => {
    const td = e.target.closest('td[data-edit]'); if (!td) return; const field = td.dataset.edit, id = td.dataset.id; const old = td.textContent;
    td.innerHTML = `<input class="cell" value="${esc(old)}">`; const inp = td.querySelector('input'); inp.focus(); inp.select();
    const done = save => { if (save && inp.value !== old) { let v = inp.value; if (v === '') v = null; else if (/^-?\d+(\.\d+)?$/.test(v) && !/_id$/.test(field) && field !== 'person_id') v = +v; try { S.updateRecord(ui.dataTable, id, { [field]: v }); toast('Saved — analytics updated'); } catch (err) { toast(err.message); render(); } } else render(); };
    inp.addEventListener('keydown', k => { if (k.key === 'Enter') done(true); if (k.key === 'Escape') done(false); }); inp.addEventListener('blur', () => done(true));
  });
  // drag & drop tasks
  document.addEventListener('dragstart', e => { const t = e.target.closest('[data-task]'); if (t) e.dataTransfer.setData('text/plain', t.dataset.task); });
  document.addEventListener('dragover', e => { const c = e.target.closest('[data-drop]'); if (c) { e.preventDefault(); c.classList.add('drag'); } });
  document.addEventListener('dragleave', e => { const c = e.target.closest('[data-drop]'); if (c) c.classList.remove('drag'); });
  document.addEventListener('drop', e => { const c = e.target.closest('[data-drop]'); if (!c) return; e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) { S.updateTask(id, { status: c.dataset.drop }); toast('Moved to ' + c.dataset.drop.replace('_', ' ')); } });
  window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && v !== ui.view) { ui.view = v; render(); } });

  // ---------------- import ----------------
  const SHEETS = { 'Event': 'event', 'Targets': 'targets', 'Campaigns': 'campaigns', 'Daily Marketing': 'daily_marketing', 'People': 'people', 'Interest and Engagement': 'interactions', 'Registrations': 'registrations', 'Registration History': 'registration_history', 'Check-ins': 'checkins' };
  function parseCSV(text) { const rows = []; let r = [], f = '', q = false; for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; r.push(f); rows.push(r); r = []; f = ''; } else f += ch; } if (f || r.length) { r.push(f); rows.push(r); } const h = rows.shift().map(x => x.trim()); return rows.filter(x => x.length > 1 || x[0]).map(x => Object.fromEntries(h.map((k, i) => [k, x[i] === '' ? null : (/^-?\d+(\.\d+)?$/.test(x[i]) && !/_id$/.test(k) ? +x[i] : x[i])]))); }
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
  async function importFile(file) {
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith('.json')) { S.importState(await file.text()); toast('Workspace imported'); return; }
      if (name.endsWith('.csv')) {
        const rows = parseCSV(await file.text()); const guess = Object.values(SHEETS).find(t => name.includes(t.replace('_', ''))) || ui.dataTable;
        modal(`<h2>Import ${esc(file.name)}</h2><p>${rows.length} rows. Replace which table?</p><select id="csvTable">${Object.values(SHEETS).map(t => `<option ${t === guess ? 'selected' : ''}>${t}</option>`).join('')}</select><div class="row sec"><button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" id="csvGo">Replace table</button></div>`);
        $('#csvGo').onclick = () => { const t = $('#csvTable').value; const ds = JSON.parse(JSON.stringify(S.state.dataset)); ds[t] = rows; S.replaceDataset(ds, S.state.dataset_label.replace(/ \(.*$/, '') + ' (+ ' + file.name + ')'); closeModal(); toast(t + ' replaced'); };
        return;
      }
      toast('Reading workbook…');
      if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const ds = JSON.parse(JSON.stringify(S.state.dataset)); const found = [];
      for (const sh of wb.SheetNames) { const t = SHEETS[sh.trim()]; if (!t) continue; ds[t] = XLSX.utils.sheet_to_json(wb.Sheets[sh], { defval: null, raw: true }); found.push(sh); }
      if (!found.length) throw new Error('No recognised sheets (expected e.g. "Daily Marketing", "Registrations", "Check-ins").');
      S.replaceDataset(ds, file.name); toast('Imported ' + found.length + ' sheets: ' + found.join(', '));
    } catch (e) { toast('Import failed: ' + e.message); }
    finally { const i = $('#importFile'); if (i) i.value = ''; }
  }

  function afterRender() { }
  // ---------------- boot ----------------
  S.on((what) => { if (what === 'saved') { const el = $('#saved'); if (el) { el.textContent = '✓ saved'; setTimeout(() => { el.textContent = ''; }, 1500); } return; } render(); if (ui.chatOpen) renderChat(); });
  A.on(() => renderChat());
  (async function boot() {
    document.body.innerHTML = '<div class="empty">Loading Growth Center…</div>';
    await S.init(); shell(); render(); renderChat();
    A.detect().then(() => renderChat());
    window.__ready = true;
  })();
})();
