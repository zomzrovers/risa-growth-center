import pandas as pd, numpy as np
import sys; f=sys.argv[1] if len(sys.argv)>1 else 'Attendee_Dataset.xlsx'
S=lambda s: pd.read_excel(f,sheet_name=s)
dm=S('Daily Marketing').drop_duplicates('activity_id'); ppl=S('People'); reg=S('Registrations'); li=S('Interest and Engagement')
ptype=ppl.set_index('person_id').person_type
reg=reg[reg.person_id.map(ptype)=='external']
dm['wk']=dm.activity_date.dt.to_period('W-SUN').dt.start_time; reg['wk']=reg.registered_at.dt.to_period('W-SUN').dt.start_time
a=dm.pivot_table(index='wk',columns='campaign_id',values='marketing_spend_inr',aggfunc='sum',fill_value=0)
b=reg.pivot_table(index='wk',columns='campaign_id',values='person_id',aggfunc='count',fill_value=0)
print('SPEND by week'); print(a.to_string()); print('REG by week'); print(b.to_string())
print(dm[dm.platform!='campaign link analytics'].groupby(['campaign_id','platform']).size())
print(dm[dm.marketing_spend_inr<0].to_string())
print(dm[dm.platform=='marketing ledger adjustment'].to_string())
# interactions event types by campaign
x=li.pivot_table(index='campaign_id',columns='event_type',values='person_id',aggfunc='nunique',fill_value=0); print(x.to_string())
# lead time registration -> event
reg['lead']=(pd.Timestamp('2025-04-12')-reg.registered_at).dt.days
ck=S('Check-ins').drop_duplicates('event_id'); vis=set(ck[(ck.result=='admitted')&(ck.verification=='verified')].person_id)
reg['vis']=reg.person_id.isin(vis); reg['leadb']=pd.cut(reg.lead,[-1,7,14,28,56,100])
print(reg.groupby('leadb').vis.agg(['mean','count']))
print(reg.groupby(['campaign_id','leadb']).vis.mean().unstack().round(2))
# nurture: opened email vs visit among registered
op=set(li[li.event_type=='nurture_email_opened'].person_id); sent=set(li[li.event_type=='nurture_email_sent'].person_id)
r2=reg[reg.person_id.isin(sent)]; r2['opened']=r2.person_id.isin(op); print('nurtured registered',len(r2)); print(r2.groupby('opened').vis.mean())
# people not registered with registration_start
rs=set(li[li.event_type=='registration_start'].person_id); nr=set(ppl.person_id)-set(reg.person_id)
print('started but not registered', len(rs&nr))
# question submitters
q=set(li[li.event_type=='event_question_submitted'].person_id); print('question submitters reg rate', len(q&set(reg.person_id))/len(q), 'visit', len(q&vis)/len(q))
print(ppl.groupby(['person_type','first_touch_source']).size())
print(ck[ck.person_id.isin(ppl[ppl.first_touch_source=='event_access'].person_id)][['result','verification']].value_counts())
