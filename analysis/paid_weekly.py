import pandas as pd
import sys; f=sys.argv[1] if len(sys.argv)>1 else 'Attendee_Dataset.xlsx'
dm=pd.read_excel(f,sheet_name='Daily Marketing').drop_duplicates('activity_id')
reg=pd.read_excel(f,sheet_name='Registrations'); ppl=pd.read_excel(f,sheet_name='People')
reg=reg[reg.person_id.map(ppl.set_index('person_id').person_type)=='external']
for c in ['C02','C03','C04']:
    d=dm[dm.campaign_id==c].set_index('activity_date')
    w=d.resample('W-SUN').agg({'marketing_spend_inr':'sum','impressions':'sum','clicks':'sum','landing_page_sessions':'sum','registration_starts':'sum'})
    r=reg[reg.campaign_id==c].set_index('registered_at').resample('W-SUN').size().rename('regs')
    w=w.join(r); w['cpr']=w.marketing_spend_inr/w.regs; w['ctr%']=100*w.clicks/w.impressions
    print(c); print(w.round(1).to_string())
