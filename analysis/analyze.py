import pandas as pd, numpy as np, json, sys
import sys; f=sys.argv[1] if len(sys.argv)>1 else 'Attendee_Dataset.xlsx'
S=lambda s: pd.read_excel(f,sheet_name=s)
camp=S('Campaigns'); dm=S('Daily Marketing').drop_duplicates('activity_id'); ppl=S('People')
li=S('Interest and Engagement').drop_duplicates('interaction_id'); reg=S('Registrations')
rh=S('Registration History').drop_duplicates('history_id'); ck=S('Check-ins').drop_duplicates('event_id'); tg=S('Targets')
ptype=ppl.set_index('person_id').person_type
for t in [li,reg,rh,ck]: t['ptype']=t.person_id.map(ptype)
print('reg ptype',reg.ptype.value_counts().to_dict()); print('ck ptype',ck.ptype.value_counts().to_dict())
print('li ptype',li.ptype.value_counts().to_dict())
ext=ppl[ppl.person_type=='external']
print('identified external',len(ext), 'by source',ext.first_touch_source.value_counts().to_dict())
regx=reg[reg.ptype=='external']; print('ext registrations',regx.person_id.nunique())
latest=rh.sort_values(['registration_id','effective_at','history_id']).groupby('registration_id').tail(1)
latest=latest[latest.ptype=='external']; print('latest status',latest.status.value_counts().to_dict())
v=ck[(ck.ptype=='external')&(ck.result=='admitted')&(ck.verification=='verified')]
print('verified ext visitors',v.person_id.nunique(), 'admission events', len(v))
print('visitors w/o registration', v[v.registration_id.isna()].person_id.nunique())
# all ck combos
print(ck.groupby(['ptype','result','verification']).size())
vis=set(v.person_id)
# by registration source
regx2=regx.copy(); regx2['visited']=regx2.person_id.isin(vis)
st=latest.set_index('registration_id').status; regx2['status']=regx2.registration_id.map(st)
print(regx2.groupby('status').visited.agg(['sum','count','mean']))
# campaign table
spend=dm.groupby('campaign_id').marketing_spend_inr.sum()
g=dm.groupby('campaign_id')[['impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr']].sum()
idp=ext.groupby('first_campaign_id').person_id.nunique().rename('identified')
rg=regx.groupby('campaign_id').person_id.nunique().rename('registered')
vr=regx2[regx2.visited].groupby('campaign_id').person_id.nunique().rename('visitors_by_reg_source')
vc=v.groupby('campaign_id').person_id.nunique().rename('visitors_by_checkin_campaign')
# first touch attribution for visitors
ft=ppl.set_index('person_id').first_campaign_id
vf=pd.Series(list(vis)).map(ft).value_counts(dropna=False).rename('visitors_first_touch')
out=g.join([idp,rg,vr,vc]).join(vf)
out['cost_per_reg']=out.marketing_spend_inr/out.registered; out['cost_per_visitor']=out.marketing_spend_inr/out.visitors_by_reg_source
out['reg_to_visit']=out.visitors_by_reg_source/out.registered; out['id_to_reg']=out.registered/out.identified
print(out.round(3).to_string()); print('total spend',dm.marketing_spend_inr.sum())
print(vf)
# check-in campaign vs registration campaign consistency
m=v.dropna(subset=['registration_id']).merge(reg[['registration_id','campaign_id']],on='registration_id',suffixes=('','_reg'))
print('ck campaign == reg campaign', (m.campaign_id==m.campaign_id_reg).mean())
# visitors with both days
v['day']=v.occurred_at.dt.date; print(v.groupby('day').person_id.nunique(), v.groupby('person_id').day.nunique().value_counts())
print(v.source.value_counts(), v.groupby('person_id').size().value_counts())
