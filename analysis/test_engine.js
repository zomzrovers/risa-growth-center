const fs=require('fs'); global.window=undefined;
const src=fs.readFileSync(require('path').join(__dirname,'../data/source.js'),'utf8'); const SOURCE_DATA=JSON.parse(src.slice(src.indexOf('=')+1,-1));
const E=require(require('path').join(__dirname,'../js/engine.js'));
const ds=E.decodeSource(SOURCE_DATA); const ix=E.buildIndex(ds);
console.log('quality',JSON.stringify(ix.quality));
for (const d of ['2025-02-28','2025-03-31','2025-04-12','2025-04-20']){
  const s=E.snapshot(ix,d); const t=s.totals;
  console.log(d,s.phase,s.target_version,{id:t.identified_external_people,reg:t.registered_people,conf:t.confirmed,canc:t.cancelled,wait:t.waitlisted,int:t.interested,vis:t.verified_unique_visitors,adm:t.verified_admissions,spend:t.spend,cpv:t.cost_per_visitor});
  if(d==='2025-03-31') console.log(JSON.stringify(s.projection));
}
const s=E.snapshot(ix,'2025-04-20');
console.table(s.campaigns.map(c=>({id:c.campaign_id,spend:c.spend,idf:c.identified,reg:c.registered,vis:c.visitors,cpv:c.cost_per_visitor,show:c.reg_to_visit_pct,canc:c.cancel_pct,cpr14:c.last14.cost_per_reg})));
console.log(JSON.stringify(s.totals.visitors_by_day), s.totals.both_days_visitors);
console.log(JSON.stringify(E.recommend(ix,s).recommendations.map(r=>[r.campaign_name,r.action,r.reasons.join('; ')])));
console.log(JSON.stringify(E.diagnose(ix,s).portfolio_leaks));
console.log(JSON.stringify(E.diagnose(ix,s).by_campaign.map(c=>[c.campaign_name,c.bottleneck,c.bottleneck_index])));
console.log(JSON.stringify(E.simulateReallocation(ix,E.snapshot(ix,'2025-03-20'),{from_campaign_id:'C02',to_campaign_id:'C04',amount_inr:20000})));
console.log(JSON.stringify(E.query(ix,'2025-04-20',{table:'checkins',filters:[{field:'is_verified_admission',op:'eq',value:true},{field:'person_type',op:'eq',value:'external'}],aggregate:'count_distinct',field:'person_id',group_by:['check_in_date']})));
console.log(JSON.stringify(E.query(ix,'2025-04-20',{table:'registrations',filters:[{field:'person_type',op:'eq',value:'external'}],aggregate:'count',group_by:['latest_status']})));
console.log(JSON.stringify(E.series(ix,{metric:'registrations',granularity:'week',campaign_id:'C02'}).points));
const pb=E.planModel('base'), ps=E.planModel('stretch'); console.log(pb.unique_visitors, ps.unique_visitors, pb.spend, ps.cost_per_visitor);
console.log(E.calculate('274000/2050'), E.calculate('round(12.345,1)+2^3'), E.calculate('process.exit()'));
