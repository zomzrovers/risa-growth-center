/* Embedded AI Growth Analyst & Copilot.
 * The model never sees raw numbers in the prompt: it must call tools that run the same Engine the dashboard uses,
 * so answers always reflect the current (possibly edited) data. Write actions are only PROPOSED; the user confirms in the UI.
 * Providers: Claude (when running as a Claude artifact) → Gemini via /api/chat proxy (Vercel) → Gemini with the user's own key. */
(function () {
  'use strict';
  const A = { messages: [], geminiContents: [], proposals: {}, nextProposal: 1, provider: null, busy: false, trace: [] };
  window.Copilot = A;
  const S = () => window.Store;
  const asOf = a => (a && /^\d{4}-\d{2}-\d{2}/.test(a) ? a.slice(0, 10) : S().state.as_of);
  const compactCampaign = c => ({
    campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: c.channel, owner: c.owner_name, status: c.status,
    planned_budget_inr_SIMULATED: c.planned_budget_inr, budget_used_pct: c.budget_used_pct, spend_inr: c.spend, impressions: c.impressions, clicks: c.clicks, ctr_pct: c.ctr_pct,
    landing_sessions: c.sessions, anon_form_starts: c.reg_starts_anon, identified_people: c.identified, registrations: c.registered,
    latest_status: { confirmed: c.confirmed, interested: c.interested, waitlisted: c.waitlisted, cancelled: c.cancelled },
    verified_visitors: c.visitors, id_to_reg_pct: c.id_to_reg_pct, cancel_pct: c.cancel_pct, reg_to_visit_pct: c.reg_to_visit_pct,
    cost_per_identified: c.cost_per_identified, cost_per_reg: c.cost_per_reg, cost_per_visitor: c.cost_per_visitor,
    spend_share_pct: c.spend_share_pct, registration_share_pct: c.reg_share_pct, visitor_share_pct: c.visitor_share_pct,
    nurture_opt_out_pct: c.opt_out_pct, last_14_days: c.last14, prior_14_days: c.prev14, cost_per_reg_change_pct: c.cpr_trend_pct, ctr_change_pct: c.ctr_trend_pct, registrations_change_pct: c.regs_trend_pct, active_days: c.active_days
  });
  const teamNames = () => [...new Set([...(S().state.dataset.team || []).map(t => t.owner_name), ...S().state.dataset.campaigns.map(c => c.owner_name)].filter(Boolean))];

  // ---------------- tools ----------------
  const str = (d, extra) => Object.assign({ type: 'string', description: d }, extra || {});
  const TOOLS = [
    { name: 'get_overview', description: 'Headline KPIs as of a date: identified external people, registrations (+latest status), verified unique visitors, spend vs approved budget, active target version and % of goal, event phase, data-quality notes, and (pre-event) a run-rate projection to event day with its assumptions.', parameters: { type: 'object', properties: { as_of: str('YYYY-MM-DD; defaults to the dashboard date') } },
      run: a => { const s = S().snap(asOf(a.as_of)); return { as_of: s.as_of, phase: s.phase, event: { starts: s.event.event_starts_at, ends: s.event.event_ends_at, history_end: s.event.history_end }, target_version: s.target_version, vs_target: s.vs_target || 'no target version effective yet', totals: s.totals, unattributed: s.unattributed, projection: s.projection, data_quality: S().ix.quality, dataset: S().state.dataset_label + (S().state.dataset_modified ? ' (MODIFIED in app)' : '') }; } },
    { name: 'get_campaign_metrics', description: 'Per-campaign funnel and efficiency as of a date: spend, impressions, CTR, sessions, identified, registrations, statuses, verified visitors, conversion rates, cost per registration / per verified visitor, share of spend vs share of visitors, last-14 vs prior-14 day trend. Cost per visitor and reg→visit only exist after the event.', parameters: { type: 'object', properties: { as_of: str('YYYY-MM-DD'), campaign_ids: { type: 'array', items: { type: 'string' }, description: 'optional filter, e.g. ["C02"]' } } },
      run: a => { const s = S().snap(asOf(a.as_of)); let rows = s.campaigns; if (a.campaign_ids && a.campaign_ids.length) rows = rows.filter(r => a.campaign_ids.includes(r.campaign_id)); return { as_of: s.as_of, phase: s.phase, campaigns: rows.map(compactCampaign), unattributed_walkins: s.unattributed, note: 'planned_budget_inr is a SIMULATED plan allocation entered in the app, not a source field.' }; } },
    { name: 'get_time_series', description: 'Daily or weekly series for one metric, optionally for one campaign. Weeks start Monday.', parameters: { type: 'object', properties: { metric: str('metric', { enum: ['spend', 'impressions', 'clicks', 'sessions', 'reg_starts_anon', 'reported_reach_summed', 'registrations', 'identified', 'visitors', 'ctr_pct', 'cost_per_reg', 'cancellations'] }), campaign_id: str('e.g. C04; omit for all'), granularity: str('day or week', { enum: ['day', 'week'] }), start: str('YYYY-MM-DD'), end: str('YYYY-MM-DD'), as_of: str('YYYY-MM-DD'), cumulative: { type: 'boolean' } }, required: ['metric'] },
      run: a => Engine.series(S().ix, Object.assign({}, a, { as_of: asOf(a.as_of) })) },
    { name: 'diagnose_funnel', description: 'Finds bottlenecks: compares every campaign\'s stage conversion rates (CTR, form starts, identified→registered, cancellations, registered→visit) with the portfolio median and lists the biggest people leaks.', parameters: { type: 'object', properties: { as_of: str('YYYY-MM-DD'), campaign_id: str('optional') } },
      run: a => { const s = S().snap(asOf(a.as_of)); const d = Engine.diagnose(S().ix, s); if (a.campaign_id) d.by_campaign = d.by_campaign.filter(c => c.campaign_id === a.campaign_id); return d; } },
    { name: 'get_recommendations', description: 'Rule-based scale / fix / cap-or-stop / hold recommendation per campaign using the team\'s editable thresholds, with evidence and confidence.', parameters: { type: 'object', properties: { as_of: str('YYYY-MM-DD') } },
      run: a => Engine.recommend(S().ix, S().snap(asOf(a.as_of)), S().state.rules) },
    { name: 'simulate_budget_shift', description: 'What-if: move ₹amount from one campaign to another; estimates registrations and verified visitors gained/lost using marginal (recent) cost per registration with diminishing returns. Returns its assumptions.', parameters: { type: 'object', properties: { from_campaign_id: str('e.g. C02'), to_campaign_id: str('e.g. C04'), amount_inr: { type: 'number' }, as_of: str('YYYY-MM-DD') }, required: ['from_campaign_id', 'to_campaign_id', 'amount_inr'] },
      run: a => Engine.simulateReallocation(S().ix, S().snap(asOf(a.as_of)), a, S().state.settings) },
    { name: 'run_plan_scenario', description: 'The forward-looking Delhi 2027 festival planning model (base or stretch) with optional overrides, e.g. clubs_n, clubs_yield, ref_rate, noshow_recovery, day_cap, both_days, clubs_spend, amb_spend, paid_spend. This is a FORECAST, not data.', parameters: { type: 'object', properties: { scenario: str('base or stretch', { enum: ['base', 'stretch'] }), overrides: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'number' } }, required: ['key', 'value'] } } } },
      run: a => { const o = {}; for (const x of a.overrides || []) { if (!(x.key in Engine.PLAN_DEFAULTS.base)) return { error: 'Unknown input ' + x.key + '. Valid: ' + Object.keys(Engine.PLAN_DEFAULTS.base).join(', ') }; o[x.key] = Number(x.value); } const r = Engine.planModel(a.scenario || 'base', o); return r; } },
    { name: 'query_records', description: 'Flexible count/sum/list over the cleaned, de-duplicated record tables (as of a date) for questions the other tools do not cover. Tables & useful fields: people(person_id, person_name, person_type, first_touch_source, first_campaign_id, campaign_name, has_registration, latest_status, verified_visit), registrations(registration_id, person_id, person_name, person_type, campaign_id, campaign_name, registered_at, latest_status, verified_visit), registration_history(status, effective_at, campaign_id), interactions(event_type, occurred_at, campaign_id, campaign_name, person_id, person_type), checkins(event_id, person_id, person_name, person_type, result, verification, source, is_verified_admission, check_in_date, campaign_id, campaign_name, occurred_at), daily_marketing(activity_date, week_start, campaign_id, campaign_name, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform), campaigns, targets, tasks. Use count_distinct on person_id for people counts. Use aggregate "list" with columns to see rows.', parameters: { type: 'object', properties: {
      table: str('table', { enum: ['people', 'registrations', 'registration_history', 'interactions', 'checkins', 'daily_marketing', 'campaigns', 'targets', 'tasks'] }),
      filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string', enum: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'is_null', 'not_null'] }, value: { type: 'string', description: 'compared as text/number; use "true"/"false" for booleans' }, values: { type: 'array', items: { type: 'string' }, description: 'for op=in' } }, required: ['field', 'op'] } },
      aggregate: str('aggregate', { enum: ['count', 'count_distinct', 'sum', 'avg', 'min', 'max', 'list'] }), field: str('field for count_distinct/sum/avg/min/max'),
      group_by: { type: 'array', items: { type: 'string' } }, columns: { type: 'array', items: { type: 'string' } }, sort_by: { type: 'string' }, sort_dir: str('asc or desc', { enum: ['asc', 'desc'] }), limit: { type: 'number' }, as_of: str('YYYY-MM-DD') }, required: ['table'] },
      run: a => Engine.query(S().ix, asOf(a.as_of), a, { tasks: () => S().taskView(asOf(a.as_of)) }) },
    { name: 'get_bet_tracker', description: 'The 2027 plan\'s five bets (B1–B5) with their critical variable, scale/stop thresholds from slide 3, logged weekly readings and the resulting status (SCALE / CHANGE / STOP / NO DATA). Readings are entered by the team; with no readings, say so.', parameters: { type: 'object', properties: {} },
      run: () => ({ bets: S().state.bets.map(b => Object.assign({}, b, S().betStatus(b))) }) },
    { name: 'calculate', description: 'Exact arithmetic. Use for any derived number (ratios, differences, growth %, per-unit costs). Supports + - * / ^ ( ) % round(x,d) min max abs sqrt pow.', parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] }, run: a => Engine.calculate(a.expression) },
    { name: 'list_tasks', description: 'Tasks in the management tool, with owner, due date, status, priority, campaign, and whether overdue relative to the dashboard date.', parameters: { type: 'object', properties: { status: str('todo, in_progress, blocked, done'), owner: { type: 'string' }, campaign_id: { type: 'string' }, overdue_only: { type: 'boolean' } } },
      run: a => { let t = S().taskView(); if (a.status) t = t.filter(x => x.status === a.status); if (a.owner) t = t.filter(x => (x.owner || '').toLowerCase().includes(a.owner.toLowerCase())); if (a.campaign_id) t = t.filter(x => x.campaign_id === a.campaign_id); if (a.overdue_only) t = t.filter(x => x.overdue); return { relative_to_date: S().state.as_of, count: t.length, tasks: t.map(x => ({ task_id: x.task_id, title: x.title, owner: x.owner, due_date: x.due_date, status: x.status, priority: x.priority, campaign: x.campaign_name, overdue: x.overdue, source: x.source })) }; } },
    { name: 'get_change_log', description: 'Recent edits made in the app (who/what/when), so you can explain why numbers changed.', parameters: { type: 'object', properties: { limit: { type: 'number' } } }, run: a => ({ dataset: S().state.dataset_label, modified: S().state.dataset_modified, changes: S().state.changelog.slice(0, Math.min(a.limit || 15, 50)) }) },
    { name: 'get_data_dictionary', description: 'Tables, metric definitions and the list of questions the data CANNOT answer. Call this when unsure whether the data supports a question.', parameters: { type: 'object', properties: {} }, run: () => Object.assign({}, Engine.DICTIONARY, { campaigns: S().state.dataset.campaigns.map(c => c.campaign_id + ' = ' + c.campaign_name), owners: teamNames() }) },
    { name: 'propose_task', description: 'PROPOSE a new task in the management tool. Nothing is saved until the user clicks Confirm. Use after giving a recommendation the user wants to act on.', parameters: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string' }, owner: str('person name, ideally one of the team'), due_date: str('YYYY-MM-DD'), priority: str('P1, P2 or P3', { enum: ['P1', 'P2', 'P3'] }), campaign_id: str('optional, e.g. C04'), linked_insight: str('the data point that motivated it') }, required: ['title'] },
      run: a => propose('create_task', a) },
    { name: 'propose_task_update', description: 'PROPOSE changing an existing task (status/owner/due date/priority/title). Requires user confirmation.', parameters: { type: 'object', properties: { task_id: { type: 'string' }, status: str('todo, in_progress, blocked, done', { enum: ['todo', 'in_progress', 'blocked', 'done'] }), owner: { type: 'string' }, due_date: { type: 'string' }, priority: { type: 'string', enum: ['P1', 'P2', 'P3'] }, title: { type: 'string' }, reason: { type: 'string' } }, required: ['task_id'] },
      run: a => propose('update_task', a) },
    { name: 'propose_campaign_update', description: 'PROPOSE changing a campaign: status (active/scaled/paused/stopped), planned_budget_inr, owner_name or notes. Requires user confirmation.', parameters: { type: 'object', properties: { campaign_id: { type: 'string' }, status: { type: 'string', enum: ['active', 'scaled', 'paused', 'stopped'] }, planned_budget_inr: { type: 'number' }, owner_name: { type: 'string' }, notes: { type: 'string' }, reason: { type: 'string' } }, required: ['campaign_id'] },
      run: a => propose('update_campaign', a) }
  ];
  A.TOOLS = TOOLS;

  function propose(kind, a) {
    const warnings = []; const st = S().state;
    if (a.campaign_id && !st.dataset.campaigns.find(c => c.campaign_id === a.campaign_id)) return { error: 'Unknown campaign_id ' + a.campaign_id + '. Valid: ' + st.dataset.campaigns.map(c => c.campaign_id).join(', ') };
    if (kind === 'update_task' && !st.tasks.find(t => t.task_id === a.task_id)) return { error: 'Unknown task_id ' + a.task_id };
    if (a.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(a.due_date)) return { error: 'due_date must be YYYY-MM-DD' };
    const owner = a.owner || a.owner_name; if (owner && !teamNames().includes(owner)) warnings.push('"' + owner + '" is not in the team list (' + teamNames().join(', ') + ').');
    if (kind === 'create_task' && !a.owner) warnings.push('No owner given.');
    if (kind === 'create_task' && !a.due_date) warnings.push('No due date given.');
    if (a.due_date && a.due_date < st.as_of) warnings.push('Due date is before the dashboard date ' + st.as_of + '.');
    const id = 'P' + (A.nextProposal++);
    A.proposals[id] = { id, kind, args: a, status: 'pending', warnings };
    A.pendingCards.push(id);
    return { status: 'awaiting_user_confirmation', proposal_id: id, warnings, message: 'Shown to the user as a confirmation card. Do NOT say it is done; ask the user to confirm.' };
  }
  A.resolveProposal = function (id, accept) {
    const p = A.proposals[id]; if (!p || p.status !== 'pending') return null;
    if (!accept) { p.status = 'rejected'; A.pendingNotes.push(`User REJECTED proposal ${id} (${p.kind}).`); A.emit('proposal', p); return p; }
    try {
      const a = p.args; let res;
      if (p.kind === 'create_task') res = S().addTask({ title: a.title, description: a.description, owner: a.owner, due_date: a.due_date, priority: a.priority, campaign_id: a.campaign_id, linked_insight: a.linked_insight }, 'copilot');
      if (p.kind === 'update_task') { const patch = {}; for (const k of ['status', 'owner', 'due_date', 'priority', 'title']) if (a[k] != null) patch[k] = a[k]; res = S().updateTask(a.task_id, patch, 'copilot'); }
      if (p.kind === 'update_campaign') { const patch = {}; for (const k of ['status', 'planned_budget_inr', 'owner_name', 'notes']) if (a[k] != null) patch[k] = a[k]; res = S().updateCampaign(a.campaign_id, patch, 'copilot'); }
      p.status = 'confirmed'; p.result = res; A.pendingNotes.push(`User CONFIRMED proposal ${id}: ${p.kind} saved${res && res.task_id ? ' as ' + res.task_id : ''}.`);
    } catch (e) { p.status = 'failed'; p.error = e.message; A.pendingNotes.push(`Proposal ${id} failed: ${e.message}`); }
    A.emit('proposal', p); return p;
  };
  A.pendingNotes = []; A.pendingCards = [];
  A.listeners = []; A.on = f => A.listeners.push(f); A.emit = (w, d) => A.listeners.forEach(f => f(w, d));

  // ---------------- prompt ----------------
  function systemPrompt() {
    const st = S().state; const s = S().snap();
    return `You are the AI Growth Analyst & Copilot inside the "Growth Center" for CampusFest (attendee growth). You help the festival team understand performance, diagnose problems and decide what to scale, change or stop.

GROUNDING RULES (strict):
1. Every number you state must come from a tool result in this conversation. Never use general knowledge or memory for campaign facts. If you have not called a tool for it, call one.
2. Use the calculate tool for any arithmetic beyond reading a value (ratios, differences, % changes, per-unit costs).
3. Metric definitions matter: "visitors" = distinct EXTERNAL people with an admitted AND verified check-in; registrations = distinct external people; impressions/clicks/sessions/reach are anonymous event counts, NOT people; summed daily reach is NOT unique reach. Attribution is the recorded source, not proven causal impact.
4. Separate EVIDENCE (observed in data) from ASSUMPTIONS (benchmarks, projections, the simulated per-campaign plan budgets, the 2027 plan model). Label assumptions explicitly.
5. If the data cannot answer (e.g. demographics, colleges, unique reach, causal uplift, reasons for no-shows, revenue), say so plainly in the first sentence, explain what is missing, and offer the closest question the data CAN answer. Call get_data_dictionary if unsure. Never guess.
6. If a sample is small (<50 registrations) or the phase is pre-event (attendance not yet observable), say how that limits confidence.
7. Write actions: you can only PROPOSE (propose_task, propose_task_update, propose_campaign_update). The user must click Confirm on the card. Never claim something was created or changed unless a later system note says the user confirmed it. When proposing, fill owner, due date, priority and the motivating data point.
8. Dates: a selected date means end of that day (IST). Default to the dashboard date unless the user names another date; for follow-ups, keep the date and campaign the user was discussing.

STYLE: Lead with the direct answer in 1–2 sentences. Then short bullets of evidence with numbers (₹ in Indian format). Then "Assumptions/caveats" only if relevant, then one recommended next step. Be concise; use a small markdown table only when comparing 3+ items. Use campaign names, not only IDs.

CURRENT CONTEXT:
- Dashboard date (as_of): ${st.as_of} · phase: ${s.phase} · active target version: ${s.target_version || 'none'}
- Event: ${s.event.event_name || 'CampusFest'} ${s.event.event_starts_at} → ${s.event.event_ends_at}; data history ${s.event.history_start} → ${s.event.history_end}
- Dataset: ${st.dataset_label}${st.dataset_modified ? ' — MODIFIED in the app since load (check get_change_log if numbers seem to have changed)' : ''}
- Campaigns: ${st.dataset.campaigns.map(c => c.campaign_id + '=' + c.campaign_name + ' [' + (c.status || 'active') + ', owner ' + (c.owner_name || '?') + ']').join('; ')}
- Team: ${teamNames().join(', ')}
- Tasks: ${st.tasks.length} (${['todo', 'in_progress', 'blocked', 'done'].map(k => k + ' ' + st.tasks.filter(t => t.status === k).length).join(', ')})
- Real-world today: ${new Date().toISOString().slice(0, 10)} (the campaign data is historical; use the dashboard date for "now" in campaign questions).`;
  }
  A.systemPrompt = systemPrompt;

  // ---------------- providers ----------------
  async function detect() {
    const st = S().state.settings;
    if (st.ai_mode === 'off') return null;
    if (st.ai_mode === 'auto' || st.ai_mode === 'claude') {
      try { if (window.claude && window.claude.use) { const sample = await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 4000))]); if (sample) return { kind: 'claude', label: 'Claude (artifact runtime)', sample }; } } catch (e) { /* ignore */ }
      if (st.ai_mode === 'claude') return null;
    }
    if (st.ai_mode === 'auto' || st.ai_mode === 'proxy') {
      try { const r = await fetch('api/chat', { method: 'GET' }); if (r.ok) { const j = await r.json(); if (j.configured) return { kind: 'gemini-proxy', label: 'Gemini (' + j.model + ', server key)', model: j.model }; } } catch (e) { /* no proxy */ }
      if (st.ai_mode === 'proxy') return null;
    }
    if (st.gemini_key) return { kind: 'gemini-direct', label: 'Gemini (' + st.gemini_model + ', your key)' };
    return null;
  }
  A.detect = async function () { A.provider = await detect(); A.emit('provider', A.provider); return A.provider; };

  const geminiDecls = () => TOOLS.map(t => (t.parameters && Object.keys(t.parameters.properties || {}).length ? { name: t.name, description: t.description, parameters: t.parameters } : { name: t.name, description: t.description }));
  async function callGemini(body) {
    const st = S().state.settings;
    if (A.provider.kind === 'gemini-proxy') {
      const r = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const raw = await r.text(); let j = null; try { j = JSON.parse(raw); } catch (e) { /* non-JSON platform error */ }
      if (!r.ok || !j) throw new Error((j && j.error) || ('server returned HTTP ' + r.status + ': ' + raw.replace(/\s+/g, ' ').slice(0, 160)));
      return j;
    }
    const models = [st.gemini_model, 'gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'].filter((m, i, a) => m && a.indexOf(m) === i);
    let last;
    for (const m of models) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': st.gemini_key }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j; last = (j.error && j.error.message) || ('HTTP ' + r.status);
      if (r.status !== 404 && r.status !== 400) break;
    }
    throw new Error(last);
  }
  function runTool(name, args) {
    const t = TOOLS.find(x => x.name === name); if (!t) return { error: 'Unknown tool ' + name };
    try { const res = t.run(args || {}); A.trace.push({ name, args }); A.emit('tool', { name, args }); return res; } catch (e) { return { error: e.message }; }
  }

  async function askGemini(userText) {
    A.geminiContents.push({ role: 'user', parts: [{ text: userText }] });
    for (let step = 0; step < 10; step++) {
      const resp = await callGemini({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents: A.geminiContents, tools: [{ functionDeclarations: geminiDecls() }] });
      const cand = resp.candidates && resp.candidates[0]; if (!cand || !cand.content) throw new Error('Empty response from Gemini' + (cand && cand.finishReason ? ' (finishReason ' + cand.finishReason + ')' : '') + (resp.promptFeedback ? ': ' + JSON.stringify(resp.promptFeedback) : '')); if (!cand.content.parts) cand.content.parts = [];
      A.geminiContents.push(cand.content);
      const calls = (cand.content.parts || []).filter(p => p.functionCall);
      if (!calls.length) { const t = (cand.content.parts || []).map(p => p.text || '').join('').trim(); if (!t) throw new Error('Model returned no text (finishReason: ' + (cand.finishReason || 'unknown') + '). Try rephrasing.'); return t; }
      const parts = calls.map(c => ({ functionResponse: { name: c.functionCall.name, response: { result: runTool(c.functionCall.name, c.functionCall.args) } } }));
      A.geminiContents.push({ role: 'user', parts });
    }
    return 'I stopped after 10 tool steps without a final answer. Please narrow the question.';
  }
  async function askClaude(userText, onText) {
    const hist = A.messages.filter(m => m.role === 'user' || m.role === 'assistant').slice(-12).map(m => ({ role: m.role, content: m.text }));
    const raw = [{ role: 'user', content: systemPrompt() + '\n\n(Conversation follows.)' }, { role: 'assistant', content: 'Understood. I will ground every number in tool results.' }, ...hist.slice(0, -1), { role: 'user', content: userText }];
    const input = []; for (const m of raw) { const l = input[input.length - 1]; if (l && l.role === m.role) l.content += '\n\n' + m.content; else input.push(Object.assign({}, m)); }
    const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.parameters, execute: async (inp) => runTool(t.name, inp) }));
    const r = await A.provider.sample(input, { tools, cache: false, modelTier: 'default', onText: onText ? (x => onText(x.text)) : undefined });
    return r.text;
  }

  A.ask = async function (text, onText) {
    if (A.busy) return; A.busy = true; A.trace = [];
    const notes = A.pendingNotes.splice(0); const full = (notes.length ? '[System note: ' + notes.join(' ') + ']\n' : '') + text;
    A.messages.push({ role: 'user', text }); A.emit('messages');
    const mark = A.geminiContents.length;
    try {
      if (!A.provider) await A.detect();
      if (!A.provider) throw Object.assign(new Error('NO_PROVIDER'), { code: 'NO_PROVIDER' });
      const answer = A.provider.kind === 'claude' ? await askClaude(full, onText) : await askGemini(full);
      A.messages.push({ role: 'assistant', text: answer || '(no answer)', tools: A.trace.slice() });
    } catch (e) {
      A.messages.push({ role: 'error', text: e.code === 'NO_PROVIDER' ? 'NO_PROVIDER' : ('The AI call failed: ' + e.message) });
      A.geminiContents.length = mark;
    } finally { for (const id of A.pendingCards.splice(0)) A.messages.push({ role: 'proposal', id }); A.busy = false; A.emit('messages'); }
  };
  A.reset = function () { A.messages = []; A.geminiContents = []; A.pendingNotes = []; A.pendingCards = []; A.emit('messages'); };
})();
