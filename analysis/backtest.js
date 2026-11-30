const fs=require('fs');const src=fs.readFileSync(require('path').join(__dirname,'../data/source.js'),'utf8');const E=require(require('path').join(__dirname,'../js/engine.js'));
const ix=E.buildIndex(E.decodeSource(JSON.parse(src.slice(src.indexOf('=')+1,-1))));
const first={};
for(let d='2025-02-01'; d<='2025-04-11'; d=E.addDays(d,1)){
  const s=E.snapshot(ix,d); const r=E.recommend(ix,s);
  for(const x of r.recommendations){ if(!first[x.campaign_id] && (x.action!=='HOLD' && !x.action.startsWith('SCALE'))) first[x.campaign_id]={d,a:x.action,why:x.reasons.join('; ')}; }
}
console.log(first);
const spendAfter=(c,d)=>ix.T.daily_marketing.filter(r=>r.campaign_id===c&&r.activity_date>d).reduce((a,r)=>a+r.marketing_spend_inr,0);
for(const [c,v] of Object.entries(first)) console.log(c,v.d,'spend after',spendAfter(c,v.d));
// projection accuracy over time
for (const d of ['2025-03-01','2025-03-15','2025-03-31','2025-04-07','2025-04-11']){const s=E.snapshot(ix,d);console.log(d,s.projection.registrations_at_event,s.projection.unique_visitors);}
// sensitivity of plan
const b=E.planModel('base'); console.log('base',b.unique_visitors);
for (const [k,v] of [['clubs_yield',20],['clubs_n',80],['ref_rate',0.143],['noshow_recovery',0],['amb_yield',12],['scale_haircut',0.08]]) console.log(k,v,E.planModel('base',{[k]:v}).unique_visitors);
console.log('all pess', E.planModel('base',{clubs_yield:20,ref_rate:0.143,noshow_recovery:0,amb_yield:12}).unique_visitors);
console.log('no recovery base',E.planModel('base',{noshow_recovery:0}).unique_visitors,'stretch',E.planModel('stretch',{noshow_recovery:0}).unique_visitors);
console.log('ref at 2025 rate base',E.planModel('base',{ref_rate:0.143}).unique_visitors,'stretch',E.planModel('stretch',{ref_rate:0.143}).unique_visitors);
const s=E.planModel('stretch'); for(const [k,c] of Object.entries(b.channels)) console.log(k,c.spend,c.regs,c.visitors,'|',s.channels[k].regs,s.channels[k].visitors);
console.log('walkins',b.walkins,s.walkins,'regs',b.registrations,s.registrations,'show',b.blended_show,s.blended_show,'cpv',b.cost_per_visitor,s.cost_per_visitor, 'idneed',b.identified_needed,s.identified_needed,'cap',b.capacity_unique,s.capacity_unique, E.planModel('stretch',{both_days:725/2050}).unique_visitors);
// 2025-playbook counterfactual: ₹6L at 2025 channel mix proportions & costs (no saturation)
console.log('2025 playbook linear', Math.round(600000/274000*2050));
