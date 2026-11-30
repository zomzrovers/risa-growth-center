# CampusFest Growth Center: attendee growth strategy + command center

- **Candidate:** Aryavart | aryavart23@iitk.ac.in
- **Challenge chosen:** A, Attendee Growth (maximise people who actually attend)
- **City:** Delhi
- **Live app:** https://risa-growth-center-khaki-ten.vercel.app
- **Code:** https://github.com/zomzrovers/risa-growth-center
- **Deliverables:** `RISA_Growth_APM_Aryavart.pdf` (3 slides), the Growth Center web app above (dashboard, campaign and task manager, embedded AI copilot), this README

---

## 1. Summary

| | Base (realistic) | Stretch (ambitious) | CampusFest 2025 (actual) |
|---|---|---|---|
| Unique verified attendees | **5,262** | **9,782** | 2,050 |
| Registrations | 6,170 | 10,146 | 2,800 |
| Blended show-up (registered → attended) | 80.1% | 87.9% | 68.8% |
| Marketing spend | ₹5.5 L (+₹0.5 L reserve) | ₹6.0 L | ₹2.74 L |
| ₹ per verified attendee | ₹105 | ₹61 | ₹134 |
| What limits it | partner supply (clubs) | venue capacity (uses 98% of the 10,000 unique cap with day passes) | — |

The 2025 data has one main lesson. **The cheapest channels (clubs, referrals) are limited by supply, not money. Paid media saturates. Show-up, not sign-up, is the leak.** So the plan buys supply (clubs, squads, ambassadors), protects show-up, and starves paid prospecting.

---

## 2. Why Challenge A, and why Delhi

**Challenge A over B.** The attendee dataset has spend, budgets, targets and a full people funnel down to verified check-in. That supports real acquisition-cost and conversion analysis. The sponsor dataset explicitly states that partnership values are "not proof of bank receipt", so the Challenge B goal (cash collected) cannot be observed in its data at all.

**Delhi.** Sourced facts are marked [S], derived figures [A].

* Densest student pool. Delhi University admitted 72,230 UG students in 2025-26 across 69 colleges and 79 programmes [S: Careers360, DU University Court report]. Multiplied by about 3.5 years of UG study (mix of 3- and 4-year programmes), that is roughly 2.5 lakh enrolled UG students at DU alone [A]. Add IPU, JNU, Jamia, IIT-D, DTU, NSUT and others and we estimate ~5 lakh addressable students within about 60 minutes by Metro [A].
* Low travel friction, which matters because not showing up is the biggest leak after sign-up. The Delhi Metro covers 416 km and 303 stations and averaged 64.6 lakh trips a day in 2025 [S: DMRC via PTI/ANI].
* Demonstrated appetite for fests. IIT Delhi's Rendezvous reports 1,60,000+ footfall from 1,200+ colleges [S: rdv-iitd.org]. Footfall is not unique people, so we use this only as evidence of demand.
* Trade-offs: the Feb–Mar fest season is crowded and winter air quality is poor. We schedule Sat–Sun 20–21 Feb 2027 at a venue on a Metro interchange.

---

## 3. Data: sources, cleaning rules and definitions

Source: `Attendee_Dataset.xlsx` (CampusFest 2025, fictional, 15 Jan – 20 Apr 2025). The app embeds the **raw** rows, duplicates included, and cleans them at runtime. That way an edited or re-uploaded dataset goes through the same rules.

| Rule (from the dataset's Read-me) | Implementation (`js/engine.js`) |
|---|---|
| A selected date = end of that day, IST. No later outcome may leak into an earlier snapshot | Every query filters `timestamp ≤ YYYY-MM-DDT23:59:59`. Statuses use the latest version ≤ cutoff |
| Identical source IDs are import retries | De-dupe by `activity_id`, `history_id`, `event_id`, etc. Removed: 2 marketing, 4 status, 20 check-in rows |
| Histories are full-state versions | Latest `registration_history` version per `registration_id` ≤ cutoff (tie-break on `history_id`) |
| Targets apply to distinct external visitors | `person_type = external`. Excluded: 40 internal/staff/test admissions and 80 denied/pending/unverified scans |
| Admitted + verified establishes attendance | Visitors = distinct `person_id` with ≥1 check-in where `result=admitted` and `verification=verified` |
| Reach and impressions are not people | Anonymous counts are shown, but never used as people. Summed daily reach (6,66,297) is never called "unique reach" |
| Targets change over time | Active target version = latest `effective_at` ≤ cutoff (launch plan before 15 Mar, revised plan after) |

**Verified 2025 totals (as of 20 Apr 2025).** Identified external people 3,625 (goal 3,600), registrations 2,800 (goal 3,200), latest status: confirmed 2,500, cancelled 183, waitlisted 88, interested 29, verified unique visitors **2,050** (goal 2,200) from 3,250 verified admissions, 1,430 on day 1, 1,345 on day 2, 725 on both, 125 walk-ins without a registration, spend ₹2,74,000 of ₹3,00,000 (including ₹2,500 of post-event vendor credits).

These were computed independently in Python (`analysis/analyze.py`) and in the app engine (JavaScript), and the two match exactly.

**Per-channel results (the evidence base for every assumption):**

| Campaign | Spend | Identified | Regs | Visitors | Id→Reg | Reg→Visit | Cancel | ₹/reg | ₹/visitor |
|---|---|---|---|---|---|---|---|---|---|
| Student Referrals | 19,000 | 410 | 350 | 275 | 85.4% | 78.6% | 5.1% | 54 | **69** |
| Organic Search | 14,000 | 290 | 250 | 195 | 86.2% | 78.0% | 6.8% | 56 | **72** |
| College Partnerships | 31,000 | 500 | 450 | 385 | 90.0% | 85.6% | 4.0% | 69 | **81** |
| Community Groups | 16,000 | 250 | 200 | 165 | 80.0% | 82.5% | 5.5% | 80 | 97 |
| Campus Ambassadors | 42,000 | 600 | 520 | 390 | 86.7% | 75.0% | 4.4% | 81 | 108 |
| Paid Social | 93,000 | 960 | 680 | 340 | 70.8% | 50.0% | 8.8% | 137 | **274** |
| Creator Partners | 59,000 | 490 | 350 | 175 | 71.4% | 50.0% | 10.3% | 169 | **337** |
| **Total** | **2,74,000** | **3,625** | **2,800** | **2,050** | 77.2% | 68.8% | 6.5% | 98 | **134** |

Visitors are attributed by the check-in campaign, which equals the registration source in 100% of matched rows. The 125 walk-ins are unattributed. First-touch, registration and check-in attribution all agree in this dataset.

**Findings that drive the strategy:**

1. **Supply-limited winners.** College Partnerships had 0 registrations in the week of 3 Mar, then 64, 77, 80 and 97 a week over the next four weeks as more clubs went live, at ₹33–74 per registration. Weekly cost per registration *fell* as volume rose. Over its best four weeks the cost was ₹15,750 ÷ 318 = **₹49.5 per registration**.
2. **Paid social saturates.** From 27 Jan to 2 Mar it spent ₹52,800 for 479 registrations (₹110 each). From 3 Mar to 13 Apr it spent ₹40,200 for 201 (₹200 each). CTR fell from about 2.7% to about 1.3%. Its share of spend was 33.9% and its share of visitors 16.6%.
3. **Registration ≠ attendance.** 31% of registrants never attended: 575 confirmed no-shows, 183 cancellations, 88 still waitlisted and 29 never confirmed. Paid and creator sign-ups showed up at 50%, clubs at 86%.
4. **Email nurture showed no attendance effect.** Among 700 nurtured registrants, those who opened attended at 68.9% and those who didn't at 69.2%. This is observational, not causal, but it gives no reason to rely on email.
5. **Paid benchmarks check out.** 2025 paid CPM = 93,000 ÷ 325,693 × 1,000 = ₹286 and CPC = ₹13.5. Both sit inside public Instagram-India ranges (₹200–500 CPM) [S].

---

## 4. Slide 1 model: how the targets are calculated

The model is implemented once in `Engine.planModel()`. It powers the slide and the app's **Plan 2027** tab, and the copilot can run it with overrides.

**Per channel:**
`registrations = min( spend ÷ (cost per registration × scale penalty), supply )`
`attendees = registrations × show-up`
`show-up = min( 2025 channel show-up + (1 − that) × no-show recovery + channel fix − scale haircut, 0.93 )`

**Then:**
`referrals = (all other registrations) × referral rate`
`organic = non-referral registrations × (250/2,550) × awareness multiplier`, because 2025 organic was 250 against 2,550 non-referral registrations
`walk-ins = registered attendees × 125/1,925 × walk-in multiplier`
`unique attendees = min( demand, 2 × daily capacity ÷ (1 + share attending both days) )`

| Input | Base | Stretch | Source |
|---|---|---|---|
| Budget | ₹6,00,000 (₹50k reserve) | ₹6,00,000 | choice (~2× 2025) |
| Clubs: spend, ₹/reg, clubs × regs/club | ₹2.4 L, ₹69 × 1.15 = ₹79, 110 × 26 | ₹2.9 L, ₹49.5 (2025 best 4 weeks), 150 × 32 | [D] cost, [A] supply |
| Ambassadors: spend, ₹/reg, people × regs | ₹1.0 L, ₹81 × 1.15, 70 × 18 | ₹1.0 L, ₹81, 90 × 22 | [D] cost, [A] supply |
| Creators (pay per attendee): spend, ₹/reg, show-up fix | ₹40k, ₹169, 0 | ₹40k, ₹169, +10 pts | [D], [A] |
| Paid retargeting, community, SEO | ₹40k, ₹20k (cap 350 regs), ₹20k | same (cap 450), organic ×1.3 | [D] cost, [A] |
| Referral rate (referred regs per other reg) | 0.20 | 0.32 | 2025 = 350/2,450 = 0.143 [D] |
| No-show recovery (Show-up Engine) | 15% | 35% | [A]. Free events average ~28% no-show vs ~17% for paid (PheedLoop, 1,070 events) [S] |
| Scale haircut on club/ambassador show-up | −3 pts | 0 | [A] |
| Venue capacity per day | 6,000 | 6,000 | [A], to be confirmed with venue and police NOC |
| Share of attendees on both days | 35.4% (2025) | 20% (day-specific passes) | [D] / [A] |
| Walk-ins | 6.5% of registered attendees (= 2025) | ×1.5 | [D] / [A] |

**Channel results (base / stretch):**

| Channel | Spend | Regs | Binding constraint | Show-up | Attendees |
|---|---|---|---|---|---|
| B1 Club Captains | 2,40,000 / 2,90,000 | 2,860 / 4,800 | supply / supply | 84.7% / 90.6% | 2,422 / 4,349 |
| B2 Squad Referrals | 50,000 | 1,028 / 2,460 | referral rate | 81.8% / 86.1% | 841 / 2,118 |
| B3 Ambassadors 2.0 | 1,00,000 | 1,077 / 1,238 | budget | 75.8% / 88.8% | 816 / 1,099 |
| B5 Pay-per-attendee creators | 40,000 | 237 | budget | 57.5% / 77.5% | 136 / 184 |
| Paid social (retargeting only) | 40,000 | 292 | budget | 57.5% / 67.5% | 168 / 197 |
| Community groups | 20,000 | 217 / 250 | budget | 85.1% / 88.6% | 185 / 222 |
| Organic search | 20,000 | 459 / 869 | awareness | 81.3% / 85.7% | 373 / 745 |
| B4 Show-up Engine | 40,000 | — | — | (applied above) | — |
| **Registered attendees** | | **6,170 / 10,146** | | **80.1% / 87.9%** | **4,941 / 8,914** |
| + Walk-ins | | | | | 321 / 868 |
| **Unique verified attendees** | **5,50,000 / 6,00,000** | | capacity 8,865 / 10,000 | | **5,262 / 9,782** |

**Capacity:** with 2025's 35.4% two-day share the unique cap is 2 × 6,000 ÷ 1.354 = 8,865. With day-specific passes (20%) it is 12,000 ÷ 1.2 = 10,000. The stretch case (9,782) fits only with day passes. **Funnel back-solve:** identified people needed = registrations ÷ 77.2% (2025 identified→registered) = 7,988 / 13,135. That is 1.6% / 2.6% of ~5 lakh addressable students. Landing sessions needed ≈ ÷ 14.7% (2025 session→identified) = 54k / 89k.

**Sensitivity (base = 5,262):** clubs yield 20 instead of 26 → 4,483, only 80 clubs signed → 4,344, referral rate stays at 0.143 → 5,006, no show-up recovery → 5,055, ambassadors yield 12 → 5,005, **all four pessimistic at once → 3,857** (still 1.9× 2025). Why not higher: capacity, budget (marginal paid reach costs ₹274 per attendee) and partner-management bandwidth.

**Do-nothing-new benchmark:** spending ₹6 L at 2025 efficiency would give 6,00,000 ÷ ₹134 ≈ 4,489 attendees, even before accounting for paid saturation. The base plan beats this by mix and show-up rather than by assuming more money.

---

## 5. Slide 2: prioritisation framework

**Score = Impact × Confidence ÷ Effort**

* Impact = attendees lost if the bet is removed (model re-run without it, knock-on referral and organic effects included), averaged over base and stretch. For B2 and B4 the "removal" means going back to the 2025 level of that lever.
* Confidence: 0.8 if directly observed in 2025 data, 0.6–0.7 if partly observed, 0.4 if benchmark-only.
* Effort = ₹ lakh + 0.1 × team-weeks.

| Bet | Impact base → stretch | Avg | Conf. | ₹ L | Team-wks | Effort | Score | Call |
|---|---|---|---|---|---|---|---|---|
| B1 Club Captains | 3,369 → 6,985 | 5,177 | 0.8 | 2.4 | 40 | 6.4 | **647** | Double down |
| B2 Squad Referrals | 256 → 1,287 | 772 | 0.7 | 0.5 | 8 | 1.3 | **415** | Double down |
| B3 Ambassadors 2.0 | 1,165 → 1,778 | 1,472 | 0.7 | 1.0 | 15 | 2.5 | **412** | Scale after test |
| B4 Show-up Engine | 207 → 778 | 493 | 0.6 | 0.4 | 6 | 1.0 | **296** | No-regret build |
| B5 Pay-per-attendee creators | 211 → 311 | 261 | 0.4 | 0.4 | 5 | 0.9 | **116** | Small capped test |

**Rejected or deprioritised:** broad paid prospecting (₹274 per attendee, saturated), flat-fee or macro creators (₹337), email nurture as an attendance lever (no lift), Metro/outdoor ads (untrackable), celebrity pronite as acquisition (programming cost, and the demand can't be admitted past capacity).
**Overlap rule:** one owner per college (club *or* ambassador), with one tracking code each.

---

## 6. Slide 3: thresholds and backtest

Thresholds for each bet are on slide 3. Those that can be computed from data are encoded in the app's rules engine (Diagnose & Decide → *Decision thresholds*, editable and saved).

* Post-event: SCALE if ₹/visitor ≤ ₹90 and show-up ≥ 60%. STOP/CAP if ₹/visitor ≥ ₹250. FIX if show-up < 60% or cancellations > 10%.
* Pre-event: no verdict until there are ≥ 50 registrations and ≥ 21 active days. SCALE if ₹/reg ≤ ₹80 and cancellations ≤ 10%. STOP/CAP if ₹/reg ≥ ₹180. **Fatigue** if CTR falls ≥ 30% **and** registrations fall ≥ 25% (last 14 days vs the prior 14, with ≥ 20 prior registrations). For **supply-driven channels** (clubs, ambassadors, referrals, community) a cost-based STOP becomes FIX ("check partner yield").

**Backtest on 2025, replaying each day from 1 Feb to 11 Apr** (`analysis/backtest.js`):

* Creator Partners → STOP on 2 Mar (₹216 per registration to date). ₹34,600 was spent on it after that date.
* Paid Social → FIX (fatigue) on 16 Mar (CTR 2.71% → 1.85%, registrations 219 → 80). ₹25,800 was spent on it after that date.
* The first version of the rules (₹/reg only) would have flagged **College Partnerships STOP on 11 Mar** (₹188 per registration on 92 registrations), two weeks before it became the most efficient channel. That is why supply-driven channels are now judged on per-partner yield.
* Run-rate projection (14-day window, 72% show-up assumption): 2,036 attendees on 31 Mar vs 2,050 actual. The errors partly offset. Registrations were projected 2.7% high (2,876 vs 2,800). The 72% show-up assumption, applied to non-cancelled registrations, was 1.6 pts below the actual 73.6%, and the 5% walk-in assumption was below the actual 6.1%. On 15 Mar the same method said 1,672 because the late club surge had not happened yet. That is why the dashboard always shows the *required* registrations per day next to the projection.

---

## 7. The product: Growth Center

### What it does (mapped to the brief)

| Brief | Where in the app |
|---|---|
| **Measure:** funnel, campaign KPIs, targets vs actuals, conversion, budgets, projections | *Overview*: KPI meters vs the active target version with a pace marker, people funnel, cumulative chart vs goal, spend share vs outcome share, run-rate projection with editable assumptions. *Campaigns*: sortable table with spend vs plan budget, CTR, id→reg, cancellations, reg→visit, ₹/reg, ₹/visitor, weekly sparkline. A date picker lets you see any day of the campaign with no look-ahead |
| **Diagnose:** winners, under-performers, bottlenecks, drivers | *Diagnose & Decide*: bottleneck heat-map (each stage ÷ portfolio median), people-leak chart, auto-generated insights, fatigue detection, campaign drill-down with weekly spend and registrations |
| **Support decisions:** prioritise, allocate, scale/change/stop | Rules engine with editable thresholds, budget reallocation simulator (marginal cost + diminishing returns), *Plan 2027* scenario model with editable assumptions, and a **bet tracker** where each week's reading of B1–B5's critical variable is logged and checked against the slide-3 scale/stop lines |
| **Manage execution:** campaigns, tasks, owners, deadlines; edits update analytics | Edit campaign status, budget, owner and notes. Log or edit daily activity rows. Add campaigns. Kanban tasks (drag and drop, owners, due dates, priorities, overdue vs dashboard date). Record editor for every table. Import .xlsx/.csv/.json. Activity log. Everything persists |
| **AI copilot** | Side panel on every page. See below |

### AI Growth Analyst and Copilot: design

* **No numbers in the prompt.** The system prompt has only context (date, campaign IDs, team, task counts) and rules. Every figure must come from one of **16 tools** that call the same `Engine` the dashboard uses, so answers follow edited data immediately:
  `get_overview`, `get_campaign_metrics`, `get_time_series`, `diagnose_funnel`, `get_recommendations`, `simulate_budget_shift`, `run_plan_scenario`, `query_records` (flexible count / count-distinct / sum / avg / list / group-by over the cleaned tables), `calculate` (safe arithmetic), `get_bet_tracker` (the 2027 bets' slide-3 thresholds and logged readings), `list_tasks`, `get_change_log`, `get_data_dictionary` (definitions plus an explicit list of what the data **cannot** answer), `propose_task`, `propose_task_update`, `propose_campaign_update`.
* **Human-in-the-loop writes.** The `propose_*` tools only create a confirmation card (with validation warnings, e.g. owner not in team, due date in the past). Nothing is saved until the user clicks **Confirm & save**. The confirmation is then reported back to the model on the next turn, and the change is logged as "copilot (confirmed)".
* **Honesty rules:** evidence vs assumption labelling, sample-size and pre-event caveats, and a plain "the data can't answer this" for things like demographics, unique reach, causal uplift or no-show reasons.
* **Transparency:** each answer shows chips for the tools it called and their arguments.
* **Follow-ups:** the full multi-turn history (including tool calls) is kept, so "what about only ₹10k?" works.
* **Providers:** (1) **Gemini** via the included Vercel serverless proxy `api/chat.js` (key stays on the server; tries `GEMINI_MODEL` first (recommended `gemini-3.6-flash`), then a list of Gemini 3.x flash models, skipping any that time out; `/api/chat?ping=1` probes them all with timings), (2) Gemini with a user-pasted key (stored only in that browser), (3) **Claude** automatically when the page runs as a Claude artifact. The dashboard and task tool work fully without any AI provider.

### Suggested evaluation workflow (about 5 minutes)

1. *Overview* → click **Mid** (15 Mar). The projection shows a shortfall. Click **Final** to see actuals.
2. Open **Copilot** → "Which campaign should we cut, and where should that money go?" (expect: recommendations + metrics + simulator, with evidence vs assumptions).
3. Follow-up: "What if we only move ₹10,000, and do it as of 16 March?"
4. "What is the gender split of attendees?" → should say the data can't answer.
5. "Create a task for Arjun to cap Paid Social to retargeting by 20 March 2025" → confirmation card → **Confirm** → see it on *Tasks*.
6. Change data: *Campaigns* → Paid Social → log a day with ₹20,000 spend → ask "What is Paid Social's cost per verified visitor now, and what changed?" (the copilot can read the change log).
7. Reload the page: edits, tasks and settings persist. *Data & Settings → Reset* restores the original data.

---

## 8. Setup

The app is static HTML/CSS/JS with no build step, plus one optional serverless function.

**Run locally (no AI):** `python3 -m http.server 8000` in this folder, then open http://localhost:8000. Or open `index.html` directly.

**Deploy with the AI copilot on Vercel (recommended, free):**
1. Get a free Gemini API key at https://aistudio.google.com/apikey
2. Push this folder to a GitHub repo, then on vercel.com: *Add New → Project → Import* the repo → Framework preset **Other** → Deploy.
3. Project → *Settings → Environment Variables*: `GEMINI_API_KEY = <key>` (recommended: `GEMINI_MODEL = gemini-3.6-flash`) → *Redeploy*.
4. Open the URL. The copilot header should read "Model: Gemini (…, server key)". To check the key and model, open `/api/chat?ping=1`: it reports the model list status and a test call with timings.
   CLI alternative: `npm i -g vercel && vercel --prod`, then `vercel env add GEMINI_API_KEY`.

**Static hosting without a server key** (GitHub Pages, Netlify drop): works as is. Paste a Gemini key in *Data & Settings* to enable the copilot in that browser.

**Using new data:** *Data & Settings → Import* accepts the original workbook layout (.xlsx, same sheet names), a single table as CSV, or a workspace export (.json). The cleaning rules are applied automatically.

**Project layout:** `index.html`, `css/styles.css`, `js/engine.js` (metrics, rules, simulator, plan model; also runs in Node), `js/store.js` (persistence: IndexedDB, then localStorage, then memory; audit log), `js/ai.js` (tools, prompts, providers), `js/charts.js` (dependency-free SVG charts), `js/app.js` (UI), `data/source.js` (raw dataset), `api/chat.js` (Gemini proxy), `analysis/` (Python and Node scripts used for the numbers).

---

## 9. Testing done

* **Numbers:** Python (pandas) and the JS engine computed independently for 4 snapshot dates (28 Feb, 31 Mar, 12 Apr, 20 Apr). Totals, statuses, per-campaign funnels and costs match exactly.
* **Time-travel / no leakage:** pre-event snapshots show 0 visitors and use the target version effective on that date. Status counts change with the date.
* **Edits → analytics:** adding a ₹50,000 Paid Social day changes campaign spend, ₹/visitor, totals and projections instantly (automated test).
* **Persistence:** tasks created via the copilot survive a reload (IndexedDB). Reset restores the source.
* **Copilot, live:** on the deployed app, "Which campaign should we cut, and where should that money go?" was answered by `gemini-3.6-flash` in about 15 s using `get_recommendations`, `get_campaign_metrics`, `simulate_budget_shift` and `calculate`. It recommended cutting Creator Partners (₹337 per visitor) and moving money to Student Referrals and College Partnerships, and proposed a campaign status change that waited for Confirm.
* **Copilot plumbing:** an automated browser test with a scripted Gemini endpoint covers multi-turn tool calls (campaign metrics, a grouped `query_records`), the `propose_task` card, confirm, the task appearing with source "copilot", and the audit-log entry. Gemini schema constraints are handled (no empty object schemas, thought signatures preserved by echoing model content).
* **UI:** headless Chrome screenshots of every view, with no JS errors.

## 10. Tools used

Python 3 + pandas (analysis), Node.js (engine tests, backtest), Playwright + Chrome (UI tests, PDF rendering), vanilla HTML/CSS/JS (no frameworks; charts written from scratch), Google Gemini API (copilot via a serverless proxy), Claude (artifact runtime and drafting help). Nothing was reused from templates. The colour palette follows a colour-blind-validated categorical order. Web research sources are listed below.

## 11. Known limitations (honest list)

* Copilot answer quality depends on the model. The live deployment uses `gemini-3.6-flash` (about 1 s per call; a typical answer makes 3–6 tool calls, so it takes 10–20 s). Some Gemini models time out on some keys, so the server probes and skips them automatically.
* Persistence is **per browser** (IndexedDB). A shared team database (e.g. Supabase) is the next step. Export/import JSON is provided for hand-off.
* Per-campaign **plan budgets are simulated** (the source only has a total budget) and are labelled as such everywhere, including in copilot tool outputs.
* Pre-event projections use a simple run-rate plus an assumed show-up rate. They under-react to step-changes such as the March club surge.
* The reallocation simulator ignores supply ceilings and uses a stylised diminishing-returns factor (0.5, editable).
* Attribution is the recorded source, so nothing here is causal. A proper uplift read needs the holdouts planned in slide 3.
* The Delhi plan's supply sizes (clubs, ambassadors), venue capacity and uplift levers are assumptions, flagged [A] and editable in *Plan 2027*.
* Delhi student-population totals beyond DU are estimates.

## Sources

* DU UG admissions 2025-26 (72,230 admitted, 69 colleges): https://news.careers360.com/du-university-court-elects-seven-members-unopposed-ug-pg-admissions-exceed-72000-seats-rankings-recruitment-vc-yogesh-singh
* Delhi Metro 2025 ridership (235.8 crore trips, 64.6 lakh/day, 416 km, 303 stations): https://www.newkerala.com/news/a/delhi-metro-handled-record-2358-cr-passenger-journeys-807.htm, https://www.uniindia.com/delhi-metro-crosses-record-235-crore-passenger-journeys-in-2025/india/news/3774805.html
* Rendezvous IIT Delhi footfall: https://rdv-iitd.org
* Free vs paid event no-show (PheedLoop Event Data Lab #05): https://pheedloop.com/blog/event-data-lab-report-5
* WhatsApp Business India rates (utility ₹0.115, marketing ₹0.8631): https://telecomtalk.info/whatsappbusiness-price-reveal-telegram-arattai-may-benefit/1012403/
* Instagram ads cost in India (CPM ranges): https://www.themediaant.com/blog/?p=24054
* Gemini models and rate limits: https://ai.google.dev/gemini-api/docs/models, https://ai.google.dev/gemini-api/docs/rate-limits
